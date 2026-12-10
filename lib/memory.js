/**
 * 本地记忆：事实 / 规则 / 偏好 / 观察
 *
 * 与 sessions.json 的分工：
 *   sessions.json  原始记录，一次训练一条，不加工
 *   memory.json    提炼出来的结论，跨训练生效，会过期也会被推翻
 *
 * 四层分开存，是因为它们的生命周期不一样：
 *   facts  会变（伤好了、换健身房），带 since 和 state
 *   rules  是决策依据（重量锁、动作禁忌），除非被推翻否则一直生效
 *   prefs  是倾向（器械偏好、记录格式），随时可改
 *   notes  是观察（哪个动作有效、RPE 怎么变），越积越多，用来调计划
 */
const store = require('./store');

const EMPTY = () => ({ facts: [], rules: [], prefs: {}, notes: [] });
const PREFIX = { facts: 'f', rules: 'r', notes: 'n' };
const LABEL = { facts: '事实', rules: '规则', notes: '观察' };

function get() {
  const m = store.read('memory.json', null) || EMPTY();
  return {
    facts: Array.isArray(m.facts) ? m.facts : [],
    rules: Array.isArray(m.rules) ? m.rules : [],
    prefs: m.prefs && typeof m.prefs === 'object' && !Array.isArray(m.prefs) ? m.prefs : {},
    notes: Array.isArray(m.notes) ? m.notes : []
  };
}

function save(m) { return store.write('memory.json', m); }

function genId(list, prefix) {
  let n = 1;
  const used = new Set(list.map(x => x.id));
  while (used.has(prefix + n)) n++;
  return prefix + n;
}

function add(type, item) {
  const m = get();
  const list = m[type];
  if (!list) throw new Error('未知记忆类型：' + type + '（可用：facts / rules / notes）');
  const rec = Object.assign({ id: genId(list, PREFIX[type]), since: store.today() }, item);
  list.push(rec);
  save(m);
  return rec;
}

function remove(type, id) {
  const m = get();
  const list = m[type];
  if (!list) throw new Error('未知记忆类型：' + type);
  const i = list.findIndex(x => x.id === id);
  if (i < 0) return false;
  list.splice(i, 1);
  save(m);
  return true;
}

function setPref(key, value) {
  const m = get();
  if (value == null) delete m.prefs[key];
  else m.prefs[key] = value;
  save(m);
  return m.prefs;
}

function count(m) {
  const x = m || get();
  return x.facts.length + x.rules.length + Object.keys(x.prefs).length + x.notes.length;
}

function lines(m) {
  const x = m || get();
  const out = [];
  if (count(x) === 0) {
    out.push('（还没有记忆。用 fit mem add 或让 agent 在训练后自动写入）');
    return out;
  }
  if (x.facts.length) {
    out.push('事实 ' + x.facts.length);
    x.facts.forEach(f => {
      const bits = [f.id, f.what || f.text || ''];
      if (f.state) bits.push('[' + f.state + ']');
      if (f.since) bits.push('since ' + f.since);
      out.push('  ' + bits.join('  ') + (f.note ? '  — ' + f.note : ''));
    });
  }
  if (x.rules.length) {
    out.push('规则 ' + x.rules.length);
    x.rules.forEach(r => {
      out.push('  ' + r.id + '  ' + (r.text || '') + (r.reason ? '  — ' + r.reason : ''));
    });
  }
  if (Object.keys(x.prefs).length) {
    out.push('偏好 ' + Object.keys(x.prefs).length);
    Object.keys(x.prefs).forEach(k => out.push('  ' + k + ' = ' + x.prefs[k]));
  }
  if (x.notes.length) {
    out.push('观察 ' + x.notes.length);
    x.notes.forEach(n => {
      out.push('  ' + n.id + '  ' + (n.since || n.date || '') + '  ' + (n.text || ''));
    });
  }
  return out;
}

module.exports = { get, save, add, remove, setPref, count, lines, EMPTY, LABEL };
