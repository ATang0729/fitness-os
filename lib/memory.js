/**
 * 本地记忆，四层
 *
 *   raw    原始层  sessions.json，一次训练一条，只增不改，是下面三层的地基
 *   facts  事实层  身体条件、伤情、器械。会变，带 state 和 since
 *   rules  规则层  重量锁、动作禁忌。是决策依据，除非被推翻否则一直生效
 *   notes  观察层  哪个动作有效、RPE 怎么变。越积越多，用来调计划
 *
 * 偏好（prefs）挂在事实层下：你的偏好就是关于你的事实，只是改得更频繁。
 *
 * 分层的意义在于生命周期不同：raw 只增不改，facts 会过期，rules 长期有效，
 * notes 需要累积。混成一坨，改一条就得动全部；分开之后，每条结论都能追到
 * raw 里的某一次训练（source 字段）。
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

/** 原始层摘要：训练记录只增不改，其它三层都从这里提炼 */
function raw(limit) {
  const sessions = store.getSessions().slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  let exercises = 0, sets = 0;
  sessions.forEach(s => {
    const ex = s.exercises || [];
    exercises += ex.length;
    sets += s.totalSets != null ? s.totalSets : ex.reduce((a, e) => a + (e.sets || 0), 0);
  });
  return {
    sessions: sessions.length,
    exercises: exercises,
    sets: sets,
    first: sessions.length ? sessions[sessions.length - 1].date : null,
    last: sessions.length ? sessions[0].date : null,
    recent: sessions.slice(0, limit || 5).map(s => ({
      id: s.id,
      date: s.date,
      type: s.type || '',
      exercises: (s.exercises || []).length,
      sets: s.totalSets != null ? s.totalSets : (s.exercises || []).reduce((a, e) => a + (e.sets || 0), 0),
      note: s.note || ''
    }))
  };
}

function lines(m) {
  const x = m || get();
  const out = [];

  const r = raw();
  out.push('原始层 ' + r.sessions + ' 次训练 · ' + r.exercises + ' 条动作 · ' + r.sets + ' 组' +
    (r.first ? '（' + r.first + ' → ' + r.last + '）' : ''));
  r.recent.forEach(s => {
    out.push('  ' + s.date + '  ' + (s.type || '—') + '  ' + s.exercises + ' 动作 / ' + s.sets + ' 组' +
      (s.note ? '  「' + s.note.slice(0, 24) + (s.note.length > 24 ? '…' : '') + '」' : ''));
  });

  if (count(x) === 0) {
    out.push('');
    out.push('（还没有提炼层。用 fit mem add 写入，或让 agent 在训练后自动写）');
    return out;
  }
  if (x.facts.length) {
    out.push('');
    out.push('事实 ' + x.facts.length);
    x.facts.forEach(f => {
      const bits = [f.id, f.what || f.text || ''];
      if (f.state) bits.push('[' + f.state + ']');
      if (f.since) bits.push('since ' + f.since);
      out.push('  ' + bits.join('  ') + (f.note ? '  — ' + f.note : ''));
    });
  }
  if (x.rules.length) {
    out.push('');
    out.push('规则 ' + x.rules.length);
    x.rules.forEach(r => {
      out.push('  ' + r.id + '  ' + (r.text || '') +
        (r.reason ? '  — ' + r.reason : '') +
        (r.source ? '  ← ' + r.source : ''));
    });
  }
  if (Object.keys(x.prefs).length) {
    out.push('');
    out.push('偏好 ' + Object.keys(x.prefs).length);
    Object.keys(x.prefs).forEach(k => out.push('  ' + k + ' = ' + x.prefs[k]));
  }
  if (x.notes.length) {
    out.push('');
    out.push('观察 ' + x.notes.length);
    x.notes.forEach(n => {
      out.push('  ' + n.id + '  ' + (n.since || n.date || '') + '  ' + (n.text || '') +
        (n.source ? '  ← ' + n.source : ''));
    });
  }
  return out;
}

module.exports = { get, save, add, remove, setPref, count, lines, raw, EMPTY, LABEL };
