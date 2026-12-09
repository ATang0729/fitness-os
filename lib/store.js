/**
 * 本地 JSON 存储
 * 默认数据目录：<项目根>/data，可用 FIT_DATA_DIR 覆盖
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA = process.env.FIT_DATA_DIR
  ? path.resolve(process.env.FIT_DATA_DIR)
  : path.join(ROOT, 'data');
const OUT = path.join(ROOT, 'out');

function ensure() {
  [DATA, OUT].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });
}

function file(name) { return path.join(DATA, name); }

function read(name, fallback) {
  const p = file(name);
  if (!fs.existsSync(p)) return fallback;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { throw new Error('数据文件损坏：' + p + ' — ' + e.message); }
}

function write(name, data) {
  ensure();
  const p = file(name);
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, p);
  return p;
}

// ---------- profile ----------
const getProfile = () => read('profile.json', { name: '', injuries: [], notes: '' });
const saveProfile = p => write('profile.json', p);

// ---------- sessions ----------
const getSessions = () => read('sessions.json', []);
const saveSessions = s => write('sessions.json', s);

function nextId(sessions, date, type) {
  const base = date + '-' + (type || 'session');
  let n = 1, id = base;
  while (sessions.some(s => s.id === id)) { n++; id = base + '-' + n; }
  return id;
}

function addSession(sess) {
  const all = getSessions();
  const id = sess.id || nextId(all, sess.date, sess.type);
  const rec = Object.assign({}, sess, { id, createdAt: new Date().toISOString() });
  all.push(rec);
  all.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  saveSessions(all);
  return rec;
}

function getSession(id) {
  return getSessions().find(s => s.id === id) || null;
}

function lastSession() {
  const all = getSessions();
  return all.length ? all[all.length - 1] : null;
}

function removeSession(id) {
  const all = getSessions();
  const i = all.findIndex(s => s.id === id);
  if (i < 0) return false;
  all.splice(i, 1);
  saveSessions(all);
  return true;
}

// ---------- manual state（人工标记，优先级最高）----------
const getManual = () => read('manual.json', {});
const saveManual = m => write('manual.json', m);

function setManual(entries) {
  const m = getManual();
  Object.keys(entries).forEach(id => {
    const v = entries[id];
    if (v == null) delete m[id];
    else m[id] = Object.assign({ since: today() }, m[id] || {}, v);
  });
  saveManual(m);
  return m;
}

// ---------- 最终状态快照 ----------
const getState = () => read('state.json', { updatedAt: null, muscles: {} });
const saveState = s => write('state.json', s);

function today(d) {
  const t = d ? new Date(d) : new Date();
  const p = n => String(n).padStart(2, '0');
  return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
}

module.exports = {
  ROOT, DATA, OUT, ensure, read, write,
  getProfile, saveProfile,
  getSessions, saveSessions, addSession, getSession, lastSession, removeSession,
  getManual, saveManual, setManual,
  getState, saveState, today
};
