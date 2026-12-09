/**
 * 状态推算
 * 输入训练历史 + 人工标记 -> 每块肌肉的当前状态
 *
 * 规则：
 *   人工 injured 永远保留（最高优先级）
 *   今天/昨天练过的主肌群 -> fatigued
 *   2-3 天前练过的主肌群 -> mild
 *   4-7 天前练过 -> recovered
 *   辅助肌群降一级
 *   超过 7 天不标记
 */
const { expand } = require('./muscle');
const { resolve } = require('./exercise');
const store = require('./store');

const SEVERITY = { injured: 3, fatigued: 2, mild: 1, recovered: 0 };

function daysBetween(a, b) {
  const d1 = new Date(a + 'T00:00:00');
  const d2 = new Date(b + 'T00:00:00');
  return Math.round((d2 - d1) / 86400000);
}

function downgrade(state) {
  if (state === 'fatigued') return 'mild';
  if (state === 'mild') return 'recovered';
  return state;
}

/**
 * @param {string} date 基准日期 YYYY-MM-DD
 * @param {object} opt  { sessions, manual }
 */
function compute(date, opt) {
  opt = opt || {};
  const sessions = opt.sessions || store.getSessions();
  const manual = opt.manual || store.getManual();
  const asOf = date || store.today();

  const result = {};

  // 1. 人工标记先落位
  Object.keys(manual).forEach(id => {
    const m = manual[id];
    result[id] = { state: m.state, note: m.note || '', since: m.since || '', source: 'manual' };
  });

  // 2. 按训练历史叠加
  sessions
    .filter(s => s.date <= asOf)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))   // 最近的先处理
    .forEach(s => {
      const ago = daysBetween(s.date, asOf);
      if (ago > 7) return;

      (s.exercises || []).forEach(raw => {
        const ex = resolve(raw);
        const base = ago <= 1 ? 'fatigued' : ago <= 3 ? 'mild' : 'recovered';

        ex.primary.forEach(b => expand(b).forEach(id => {
          if (result[id] && result[id].source === 'manual' && result[id].state === 'injured') return;
          apply(id, base, s);
        }));
        ex.secondary.forEach(b => expand(b).forEach(id => {
          if (result[id] && result[id].source === 'manual' && result[id].state === 'injured') return;
          apply(id, downgrade(base), s);
        }));
      });

      function apply(id, state, sess) {
        const cur = result[id];
        if (cur && cur.source === 'manual' && cur.state === 'injured') return;
        if (!cur || SEVERITY[state] > SEVERITY[cur.state]) {
          result[id] = { state, note: '', since: sess.date, source: 'auto' };
        }
      }
    });

  return result;
}

/** 重算并落盘 */
function refresh(date) {
  const muscles = compute(date);
  store.saveState({ updatedAt: new Date().toISOString(), asOf: date || store.today(), muscles });
  return muscles;
}

/** 计划撞伤检测：返回命中受伤区的动作名 */
function warnExercises(exercises, muscles) {
  const warn = [];
  exercises.forEach(raw => {
    const ex = resolve(raw);
    const hit = ex.primary.concat(ex.secondary).some(b =>
      expand(b).some(id => {
        const m = muscles[id];
        return m && m.state === 'injured';
      })
    );
    if (hit && warn.indexOf(ex.name) < 0) warn.push(ex.name);
  });
  return warn;
}

module.exports = { compute, refresh, warnExercises, SEVERITY, daysBetween };
