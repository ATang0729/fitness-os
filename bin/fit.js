#!/usr/bin/env node
/**
 * fit — 本地健身管理系统 CLI
 * 为 agent 设计：每个命令只做一件事，输出可读文本或 --json
 */
const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const auto = require('../lib/auto');
const renderer = require('../lib/render');
const muscle = require('../lib/muscle');
const exlib = require('../lib/exercise');
const memory = require('../lib/memory');

const C = renderer.C;
const argv = process.argv.slice(2);
const cmd = argv[0];
const args = parseArgs(argv.slice(1));

function parseArgs(list) {
  const out = { _: [], f: {} };
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.slice(0, 2) === '--') {
      const k = a.slice(2);
      const nx = list[i + 1];
      let v = true;
      if (nx !== undefined && nx.slice(0, 2) !== '--') { v = nx; i++; }
      if (out.f[k] === undefined) out.f[k] = v;
      else if (Array.isArray(out.f[k])) out.f[k].push(v);
      else out.f[k] = [out.f[k], v];
    } else out._.push(a);
  }
  return out;
}

const flag = k => args.f[k];
const list = k => {
  const v = args.f[k];
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
};
const isJson = () => !!flag('json');

function out(obj, text) {
  if (isJson()) console.log(JSON.stringify(obj, null, 2));
  else console.log(text);
}
function die(msg) {
  if (isJson()) console.log(JSON.stringify({ ok: false, error: msg }, null, 2));
  else console.error('✗ ' + msg);
  process.exit(1);
}

// ---------- 工具 ----------

function exercisesFromFlags() {
  return list('exercise').concat(list('e')).map(s => {
    const p = exlib.parseLine(s);
    if (!p) return null;
    return { name: p.name, dose: p.dose, sets: p.sets, reps: p.reps, weight: p.weight };
  }).filter(Boolean);
}

function dateOf(v) {
  if (!v || v === true) return store.today();
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{8}$/.test(s)) return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8);
  const d = new Date(s);
  if (!isNaN(d)) return store.today(d);
  return store.today();
}

function ensureInit() {
  store.ensure();
  if (!fs.existsSync(path.join(store.DATA, 'profile.json'))) {
    store.saveProfile({ name: '', injuries: [], notes: '' });
  }
  if (!fs.existsSync(path.join(store.DATA, 'sessions.json'))) store.saveSessions([]);
  if (!fs.existsSync(path.join(store.DATA, 'manual.json'))) store.saveManual({});
}

// 解剖肌群归到大部位
const BIG_OF = {
  '背阔肌': '背', '斜方肌': '背', '竖脊肌': '背', '三角肌后束': '背',
  '胸大肌': '胸', '前锯肌': '胸',
  '三角肌前束': '肩', '三角肌中束': '肩',
  '肱二头肌': '臂', '肱三头肌': '臂', '前臂': '臂',
  '股四头肌': '腿', '腘绳肌': '腿', '臀大肌': '腿', '臀中肌': '腿',
  '内收肌': '腿', '小腿': '腿', '胫骨前肌': '腿',
  '腹直肌': '核心', '腹外斜肌': '核心'
};

// 从动作推断训练日标题，如「背日训练计划」
function deriveTitle(exs, kind) {
  const cnt = {};
  exs.forEach(e => {
    const r = exlib.resolve(e);
    const seen = {};
    r.primary.forEach(b => muscle.groupNames([b]).forEach(g => {
      const big = BIG_OF[g];
      if (big && !seen[big]) { seen[big] = 1; cnt[big] = (cnt[big] || 0) + 1; }
    }));
  });
  const rank = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  let tag = '全身';
  if (rank.length) {
    tag = rank[0];
    if (rank.length > 1 && cnt[rank[1]] >= cnt[rank[0]] * 0.75) tag += '·' + rank[1];
  }
  return kind === 'plan' ? tag + '日训练计划' : tag + '训练复盘';
}

// 自动建议
function deriveAdvice(muscles, exs, kind) {
  const inj = [], fat = [];
  Object.keys(muscles).forEach(id => {
    const st = muscles[id].state;
    const g = muscle.sideOf(id) + muscle.groupName(id);
    if (st === 'injured' && inj.indexOf(g) < 0) inj.push(g);
    if (st === 'fatigued' && fat.indexOf(g) < 0) fat.push(g);
  });

  const hitInj = [];
  exs.forEach(e => {
    const r = exlib.resolve(e);
    const hit = r.primary.concat(r.secondary).some(b =>
      muscle.expand(b).some(id => muscles[id] && muscles[id].state === 'injured'));
    if (hit && hitInj.indexOf(r.name) < 0) hitInj.push(r.name);
  });

  if (kind === 'plan') {
    if (hitInj.length) return hitInj.join('、') + ' 触及伤区，先做低重量负荷测试，痛感超 3 分立即停';
    if (fat.length) return fat.slice(0, 2).join('、') + ' 仍处疲劳，本次控制总量，优先技术质量';
    return '状态良好，可在上次基础上小幅加重或加一组';
  }
  if (inj.length) return inj.slice(0, 2).join('、') + ' 需要静养，下次避开相关动作，48 小时后复测';
  if (fat.length) return fat.slice(0, 3).join('、') + ' 疲劳，48 小时内不重复刺激，保证睡眠和蛋白摄入';
  return '状态平稳，按计划推进下一次训练';
}

function imagePath(kind, date, custom) {
  if (custom && custom !== true) {
    const p = path.isAbsolute(custom) ? custom : path.resolve(process.cwd(), custom);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    return p;
  }
  store.ensure();
  return path.join(store.OUT, kind + '_' + date.replace(/-/g, '') + '.png');
}

// ---------- 命令 ----------

const commands = {

  // 开箱即用：用内置示例数据出两张图，完全不碰你的 data/
  demo() {
    const auto = require('../lib/auto');
    const { exportPng } = require('../lib/render');
    const outDir = path.join(__dirname, '..', 'out');
    fs.mkdirSync(outDir, { recursive: true });

    const sessions = [{
      id: 'demo-pull', date: '2026-12-08', type: 'pull', note: '划船时左前臂刺痛',
      exercises: [
        { name: '高位下拉', dose: '35kg×10×3', sets: 3 },
        { name: '坐姿划船', dose: '20kg×12×3', sets: 3 },
        { name: '直臂下压', dose: '10kg×12×2', sets: 2 },
        { name: '面拉', dose: '12.5kg×12×3', sets: 3 }
      ]
    }];

    const manual = {
      'forearm-left': { state: 'injured', note: '坐姿划船刺痛', since: '2026-12-08' },
      'forearm-flexors-left': { state: 'injured', note: '坐姿划船刺痛', since: '2026-12-08' },
      'forearm-extensors-left': { state: 'injured', note: '坐姿划船刺痛', since: '2026-12-08' },
      'knee-left': { state: 'mild', note: '下楼轻微酸', since: '2026-12-08' }
    };

    const planEx = sessions[0].exercises;
    const stPlan = auto.compute('2026-12-10', { sessions, manual });
    const stRev = auto.compute('2026-12-08', { sessions, manual });
    const warn = auto.warnExercises(planEx, stPlan);

    const p1 = exportPng({
      mode: 'plan', date: '2026-12-10',
      title: '背日训练计划',
      subtitle: '背阔肌 · 斜方肌 · 三角肌后束 | 11 组',
      exercises: planEx, statuses: stPlan, warnExercises: warn,
      advice: '先做前臂负荷测试，痛感超 3 分立即停，面拉放最后'
    }, path.join(outDir, 'demo-plan.png'));

    const p2 = exportPng({
      mode: 'review', date: '2026-12-08',
      title: '背训练复盘',
      subtitle: '4 个动作 · 11 组 | 1 处受伤',
      statuses: stRev,
      advice: '拉类全停，先做 15kg 下拉负荷阈值测试，痛感超 3 分立即停'
    }, path.join(outDir, 'demo-review.png'));

    console.log('✓ 演示图已生成（内置示例数据，没有碰你的 data/）');
    console.log('  ' + p1.path + '  ' + (p1.bytes / 1048576).toFixed(1) + 'MB');
    console.log('  ' + p2.path + '  ' + (p2.bytes / 1048576).toFixed(1) + 'MB');
    console.log('');
    console.log('  想用自己的数据：fit init 然后 fit log --exercise "..."');
  },

  init() {
    ensureInit();
    const p = store.getProfile();
    if (flag('name') && flag('name') !== true) { p.name = flag('name'); store.saveProfile(p); }
    out({
      ok: true, dataDir: store.DATA, outDir: store.OUT,
      files: fs.readdirSync(store.DATA)
    }, '✓ 已初始化\n  数据：' + store.DATA + '\n  出图：' + store.OUT);
  },

  log() {
    ensureInit();
    const exs = exercisesFromFlags();
    if (!exs.length) die('缺少 --exercise，例：--exercise "高位下拉 35kg×10×3"');
    const date = dateOf(flag('date'));
    const unknown = exs.filter(e => !exlib.EXERCISES[e.name]);
    const sess = store.addSession({
      date,
      type: flag('type') && flag('type') !== true ? flag('type') : '',
      exercises: exs,
      note: flag('note') && flag('note') !== true ? flag('note') : ''
    });
    const muscles = auto.refresh(date);
    const totalSets = exs.reduce((a, e) => a + (e.sets || 0), 0);
    const cover = [];
    exs.forEach(e => {
      const r = exlib.resolve(e);
      r.primary.forEach(b => muscle.groupNames([b]).forEach(g => { if (cover.indexOf(g) < 0) cover.push(g); }));
    });

    const text = [
      '✓ 已记录 ' + date + ' · ' + exs.length + ' 个动作 · ' + totalSets + ' 组',
      '  id: ' + sess.id,
      '  主目标：' + (cover.join(' · ') || '—'),
      unknown.length ? '  ⚠ 未收录动作：' + unknown.map(e => e.name).join('、') + '（未参与肌群计算）' : '',
      '  状态已更新，可用 fit review 出复盘图'
    ].filter(Boolean).join('\n');

    out({
      ok: true, id: sess.id, date, exercises: exs, totalSets, cover,
      unknown: unknown.map(e => e.name), stateUpdated: true
    }, text);
  },

  list() {
    ensureInit();
    const all = store.getSessions();
    if (isJson()) return out({ ok: true, sessions: all }, '');
    if (!all.length) return console.log('还没有训练记录');
    console.log('共 ' + all.length + ' 条记录\n');
    all.slice().reverse().forEach(s => {
      const sets = (s.exercises || []).reduce((a, e) => a + (e.sets || 0), 0);
      console.log('  ' + s.date + '  ' + (s.id || '') + '  ' + (s.exercises || []).length + ' 动作 / ' + sets + ' 组' + (s.note ? '  「' + s.note + '」' : ''));
    });
  },

  show() {
    ensureInit();
    const id = args._[0];
    const s = id ? store.getSession(id) : store.lastSession();
    if (!s) die('找不到记录');
    if (isJson()) return out({ ok: true, session: s }, '');
    console.log(s.date + '  ' + s.id + (s.note ? '\n备注：' + s.note : '') + '\n');
    (s.exercises || []).forEach((e, i) => {
      const r = exlib.resolve(e);
      console.log('  ' + String(i + 1).padStart(2, '0') + '  ' + e.name + '  ' + (e.dose || '') +
        '   主：' + muscle.groupNames(r.primary).join('/') +
        (r.secondary.length ? '  辅：' + muscle.groupNames(r.secondary).join('/') : ''));
    });
  },

  rm() {
    ensureInit();
    const id = args._[0];
    if (!id) die('用法：fit rm <session-id>');
    if (!store.removeSession(id)) die('找不到记录 ' + id);
    auto.refresh(store.today());
    out({ ok: true, removed: id }, '✓ 已删除 ' + id);
  },

  state() {
    ensureInit();
    const sub = args._[0] || 'list';

    if (sub === 'list' || sub === 'show') {
      const st = store.getState();
      const muscles = Object.keys(st.muscles || {}).length ? st.muscles : auto.refresh(store.today());
      const rows = Object.keys(muscles).map(id => ({
        id, name: muscle.sideOf(id) + muscle.groupName(id),
        state: muscles[id].state, note: muscles[id].note || '', source: muscles[id].source
      })).sort((a, b) => auto.SEVERITY[b.state] - auto.SEVERITY[a.state] || a.name.localeCompare(b.name));

      if (isJson()) return out({ ok: true, asOf: st.asOf, muscles: rows }, '');
      if (!rows.length) return console.log('当前没有状态标记');
      const cn = renderer.STATE_CN;
      const by = { injured: [], fatigued: [], mild: [], recovered: [] };
      rows.forEach(r => { if (by[r.state]) by[r.state].push(r); });
      console.log('身体状态（截至 ' + (st.asOf || store.today()) + '）\n');
      ['injured', 'fatigued', 'mild', 'recovered'].forEach(k => {
        if (!by[k].length) return;
        const names = [];
        by[k].forEach(r => { if (names.indexOf(r.name) < 0) names.push(r.name); });
        console.log('  ' + cn[k] + '  ' + names.length + ' 处：' + names.slice(0, 8).join('、') + (names.length > 8 ? ' 等' : ''));
      });
      return;
    }

    if (sub === 'set') {
      const entries = list('m').concat(list('muscle'));
      if (!entries.length) die('用法：fit state set --m "左前臂=injured:坐姿划船刺痛"');
      const patch = {};
      const bad = [];
      entries.forEach(raw => {
        const m = /^([^=]+)=([a-z]+)(?::(.*))?$/.exec(String(raw).trim());
        if (!m) { bad.push(raw); return; }
        const ids = muscle.resolve(m[1]);
        if (!ids.length) { bad.push(m[1]); return; }
        const st = m[2];
        if (!renderer.STATE_CN[st]) { bad.push(m[2]); return; }
        ids.forEach(id => { patch[id] = { state: st, note: m[3] || '' }; });
      });
      if (bad.length) die('无法识别：' + bad.join('、'));
      store.setManual(patch);
      auto.refresh(store.today());
      const desc = Object.keys(patch).map(id => muscle.sideOf(id) + muscle.groupName(id) + '=' + renderer.STATE_CN[patch[id].state]);
      return out({ ok: true, updated: Object.keys(patch), detail: patch },
        '✓ 已标记 ' + desc.length + ' 处\n  ' + [...new Set(desc)].join('、'));
    }

    if (sub === 'clear') {
      const target = list('m').concat(list('muscle'));
      const m = store.getManual();
      if (!target.length) {
        store.saveManual({});
        auto.refresh(store.today());
        return out({ ok: true, cleared: 'all' }, '✓ 已清空全部人工标记');
      }
      let n = 0;
      target.forEach(t => muscle.resolve(t).forEach(id => { if (m[id]) { delete m[id]; n++; } }));
      store.saveManual(m);
      auto.refresh(store.today());
      return out({ ok: true, cleared: n }, '✓ 已清除 ' + n + ' 处标记');
    }

    die('未知子命令：' + sub + '（可用 list / set / clear）');
  },

  mem() {
    ensureInit();
    const sub = args._[0] || 'list';

    if (sub === 'list' || sub === 'show') {
      const m = memory.get();
      const type = flag('type');
      const layer = flag('layer');

      if (layer === 'raw' || type === 'raw') {
        const r = memory.raw(20);
        if (isJson()) return out({ ok: true, layer: 'raw', data: r }, '');
        console.log('原始层\n');
        console.log('  ' + r.sessions + ' 次训练 · ' + r.exercises + ' 条动作 · ' + r.sets + ' 组  ' +
          (r.first || '') + ' → ' + (r.last || ''));
        console.log('');
        r.recent.forEach(s => console.log('  ' + s.date + '  ' + (s.type || '—') + '  ' +
          s.exercises + ' 动作 / ' + s.sets + ' 组' + (s.note ? '  「' + s.note + '」' : '')));
        return;
      }

      if (isJson()) {
        if (type) return out({ ok: true, type, data: m[type] }, '');
        return out({ ok: true, raw: memory.raw(5), memory: m }, '');
      }
      console.log('本地记忆\n');
      console.log(memory.lines(m).map(l => l ? '  ' + l : '').join('\n'));
      return;
    }

    if (sub === 'add') {
      const type = flag('type');
      if (!type) die('用法：fit mem add --type facts|rules|notes --text "..."');
      if (['facts', 'rules', 'notes'].indexOf(type) < 0) die('type 只能是 facts / rules / notes');
      const text = flag('text') || flag('what');
      if (!text) die('缺少 --text');

      let item;
      if (type === 'facts') {
        item = { what: text, state: flag('state') || '', note: flag('note') || '' };
      } else if (type === 'rules') {
        item = { text: text, reason: flag('reason') || '' };
      } else {
        item = { text: text, date: flag('date') || store.today(), tag: list('tag') };
      }
      if (flag('since')) item.since = flag('since');
      if (flag('source')) item.source = flag('source');

      const rec = memory.add(type, item);
      return out({ ok: true, record: rec },
        '✓ 已记入' + memory.LABEL[type] + '  ' + rec.id + '  ' + text);
    }

    if (sub === 'pref') {
      const k = args._[1];
      if (!k) die('用法：fit mem pref <key> [value]');
      const v = args._[2];
      if (v === undefined) {
        const cur = memory.get().prefs[k];
        return out({ ok: true, key: k, value: cur == null ? null : cur },
          cur == null ? '（未设置）' : k + ' = ' + cur);
      }
      memory.setPref(k, v);
      return out({ ok: true, key: k, value: v }, '✓ ' + k + ' = ' + v);
    }

    if (sub === 'rm') {
      const type = flag('type');
      const id = args._[1] || flag('id');
      if (!type || !id) die('用法：fit mem rm <id> --type facts|rules|notes');
      if (!memory.remove(type, id)) die('没找到：' + id);
      return out({ ok: true, removed: id }, '✓ 已删除 ' + id);
    }

    die('未知子命令：' + sub + '（可用 list / add / pref / rm）');
  },

  plan() {
    ensureInit();
    const exs = exercisesFromFlags();
    if (!exs.length) die('缺少 --exercise');
    const date = dateOf(flag('date'));
    const muscles = auto.refresh(date);
    const warn = auto.warnExercises(exs, muscles);

    const advice = flag('advice') && flag('advice') !== true
      ? flag('advice') : deriveAdvice(muscles, exs, 'plan');
    const title = flag('title') && flag('title') !== true ? flag('title') : deriveTitle(exs, 'plan');

    const totalSets = exs.reduce((a, e) => a + (e.sets || 0), 0);
    const cover = [];
    exs.forEach(e => {
      const r = exlib.resolve(e);
      r.primary.forEach(b => muscle.groupNames([b]).forEach(g => { if (cover.indexOf(g) < 0) cover.push(g); }));
    });

    const cfg = {
      mode: 'plan', date, title,
      subtitle: flag('subtitle') && flag('subtitle') !== true
        ? flag('subtitle')
        : exs.length + ' 个动作 · ' + cover.slice(0, 4).join(' · ') + '  |  ' + totalSets + ' 组',
      exercises: exs,
      statuses: muscles,
      warnExercises: warn,
      advice
    };

    const p = imagePath('plan', date, flag('out') || flag('o'));
    const res = renderer.exportPng(cfg, p, 2);

    const text = [
      '✓ 计划图已生成',
      '  ' + res.path,
      '  ' + exs.length + ' 个动作 · ' + totalSets + ' 组 · 覆盖 ' + cover.slice(0, 5).join('/'),
      warn.length ? '  ⚠ 触及伤区：' + warn.join('、') : '',
      '  建议：' + advice
    ].filter(Boolean).join('\n');

    out({
      ok: true, kind: 'plan', image: res.path, bytes: res.bytes, date, title,
      exercises: exs, totalSets, cover, warn, advice
    }, text);
  },

  review() {
    ensureInit();
    let sess = null;
    if (flag('session') && flag('session') !== true) sess = store.getSession(flag('session'));
    if (!sess && flag('date') && flag('date') !== true) {
      const d = dateOf(flag('date'));
      const hit = store.getSessions().filter(s => s.date === d);
      sess = hit.length ? hit[hit.length - 1] : null;
    }
    if (!sess) sess = store.lastSession();
    if (!sess) die('没有可复盘的训练记录，先用 fit log 记一条');

    const date = sess.date;
    const muscles = auto.refresh(date);
    const exs = sess.exercises || [];
    const advice = flag('advice') && flag('advice') !== true
      ? flag('advice') : deriveAdvice(muscles, exs, 'review');
    const title = flag('title') && flag('title') !== true ? flag('title') : deriveTitle(exs, 'review');

    const injSet = new Set();
    Object.keys(muscles).forEach(id => {
      if (muscles[id].state === 'injured') injSet.add(muscle.sideOf(id) + muscle.groupName(id));
    });
    const inj = injSet.size;
    const cfg = {
      mode: 'review', date, title,
      subtitle: flag('subtitle') && flag('subtitle') !== true
        ? flag('subtitle')
        : exs.length + ' 个动作 · ' + exs.reduce((a, e) => a + (e.sets || 0), 0) + ' 组  |  ' + inj + ' 处受伤',
      statuses: muscles,
      exercises: exs,
      advice
    };

    const p = imagePath('review', date, flag('out') || flag('o'));
    const res = renderer.exportPng(cfg, p, 2);

    const counts = { injured: 0, fatigued: 0, mild: 0, recovered: 0 };
    Object.keys(muscles).forEach(id => { if (counts[muscles[id].state] != null) counts[muscles[id].state]++; });

    const text = [
      '✓ 复盘图已生成',
      '  ' + res.path,
      '  ' + date + ' · ' + exs.length + ' 个动作 · ' + exs.reduce((a, e) => a + (e.sets || 0), 0) + ' 组',
      '  状态：受伤 ' + counts.injured + ' / 疲劳 ' + counts.fatigued + ' / 观察 ' + counts.mild + ' / 恢复中 ' + counts.recovered,
      '  建议：' + advice
    ].join('\n');

    out({
      ok: true, kind: 'review', image: res.path, bytes: res.bytes, date, title,
      session: sess.id, exercises: exs, counts, advice
    }, text);
  },

  history() {
    ensureInit();
    const weeks = parseInt(flag('weeks') || 8, 10);
    const only = list('muscle').concat(list('m'));
    const since = new Date(Date.now() - weeks * 7 * 86400000);
    const sinceStr = store.today(since);

    const rows = [];
    store.getSessions().filter(s => s.date >= sinceStr).forEach(s => {
      (s.exercises || []).forEach(e => {
        const r = exlib.resolve(e);
        const bases = r.primary.concat(r.secondary);
        if (only.length) {
          const ok = only.some(q => {
            const ids = muscle.resolve(q);
            return bases.some(b => muscle.expand(b).some(id => ids.indexOf(id) >= 0));
          });
          if (!ok) return;
        }
        rows.push({ date: s.date, name: r.name, dose: e.dose, sets: r.sets, weight: r.weight, reps: r.reps, primary: muscle.groupNames(r.primary) });
      });
    });

    if (isJson()) return out({ ok: true, weeks, since: sinceStr, records: rows }, '');
    if (!rows.length) return console.log('近 ' + weeks + ' 周没有匹配的记录');
    console.log('近 ' + weeks + ' 周 · ' + rows.length + ' 条动作记录\n');
    rows.slice(-40).forEach(r => {
      console.log('  ' + r.date + '  ' + r.name.padEnd(8, ' ') + '  ' + (r.dose || '').padEnd(14, ' ') + '  ' + (r.primary.join('/') || ''));
    });
  },

  pr() {
    ensureInit();
    const name = args._[0] || (flag('exercise') !== true ? flag('exercise') : null);
    if (!name) die('用法：fit pr <动作名>');
    const target = exlib.ALIAS[name] || name;
    const hits = [];
    store.getSessions().forEach(s => (s.exercises || []).forEach(e => {
      const r = exlib.resolve(e);
      if (r.name !== target || !r.weight || !r.reps) return;
      hits.push({ date: s.date, weight: r.weight, reps: r.reps, e1rm: +(r.weight * (1 + r.reps / 30)).toFixed(1) });
    }));
    if (!hits.length) die('没有 ' + target + ' 的重量记录');
    hits.sort((a, b) => b.e1rm - a.e1rm);
    const best = hits[0];
    out({ ok: true, exercise: target, best, history: hits },
      target + ' 最佳：' + best.weight + 'kg × ' + best.reps + '（估算 1RM ' + best.e1rm + 'kg，' + best.date + '）');
  },

  volume() {
    ensureInit();
    const weeks = parseInt(flag('weeks') || 4, 10);
    const only = list('muscle').concat(list('m'));
    const since = store.today(new Date(Date.now() - weeks * 7 * 86400000));
    const acc = {};
    store.getSessions().filter(s => s.date >= since).forEach(s => {
      (s.exercises || []).forEach(e => {
        const r = exlib.resolve(e);
        const w = r.weight || 0, reps = r.reps || 0, sets = r.sets || 0;
        r.primary.forEach(b => muscle.groupNames([b]).forEach(g => {
          if (only.length && !only.some(q => muscle.groupName(muscle.resolve(q)[0] || '') === g)) return;
          acc[g] = (acc[g] || 0) + w * reps * sets;
        }));
      });
    });
    const rows = Object.keys(acc).map(g => ({ group: g, volume: Math.round(acc[g]) }))
      .sort((a, b) => b.volume - a.volume);
    if (isJson()) return out({ ok: true, weeks, since, volume: rows }, '');
    if (!rows.length) return console.log('没有容量数据');
    console.log('近 ' + weeks + ' 周训练容量（kg）\n');
    const max = rows[0].volume || 1;
    rows.forEach(r => {
      const bar = '█'.repeat(Math.max(Math.round(r.volume / max * 24), 1));
      console.log('  ' + r.group.padEnd(7, ' ') + ' ' + String(r.volume).padStart(7, ' ') + '  ' + bar);
    });
  },

  muscles() {
    const q = args._[0];
    if (q) {
      const ids = muscle.resolve(q);
      return out({ ok: true, query: q, ids, groups: muscle.groupNames([q]) },
        ids.length ? q + ' -> ' + ids.join(', ') : '无法识别：' + q);
    }
    const cat = muscle.catalog();
    out({ ok: true, groups: cat, count: cat.length, totalIds: muscle.IDS.length },
      '可用肌群（' + cat.length + ' 类 / ' + muscle.IDS.length + ' 个区域）：\n  ' + cat.join('、'));
  },

  exercises() {
    const names = Object.keys(exlib.EXERCISES);
    out({ ok: true, exercises: names.map(n => ({ name: n, ...exlib.EXERCISES[n] })) },
      '动作库（' + names.length + ' 个）：\n  ' + names.join('、'));
  },

  doctor() {
    ensureInit();
    const checks = [];
    checks.push(['数据目录', fs.existsSync(store.DATA), store.DATA]);
    checks.push(['出图目录', fs.existsSync(store.OUT), store.OUT]);
    checks.push(['肌群数据', fs.existsSync(path.join(__dirname, '..', 'muscles.json')), '89 区域']);
    const fonts = ['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'];
    fonts.forEach(f => checks.push(['中文字体', fs.existsSync(f), f]));
    let resvgOk = false;
    try { require('@resvg/resvg-js'); resvgOk = true; } catch (e) { }
    checks.push(['渲染引擎', resvgOk, 'resvg-js']);
    checks.push(['训练记录', true, store.getSessions().length + ' 条']);
    checks.push(['人工标记', true, Object.keys(store.getManual()).length + ' 处']);
    const mm = memory.get();
    const mc = mm.facts.length + mm.rules.length + mm.notes.length + Object.keys(mm.prefs).length;
    checks.push(['本地记忆', true, mc + ' 条（事实' + mm.facts.length + ' 规则' + mm.rules.length + ' 偏好' + Object.keys(mm.prefs).length + ' 观察' + mm.notes.length + '）']);

    const ok = checks.every(c => c[1]);
    if (isJson()) return out({ ok, checks: checks.map(c => ({ name: c[0], pass: c[1], detail: c[2] })) }, '');
    checks.forEach(c => console.log('  ' + (c[1] ? '✓' : '✗') + ' ' + c[0] + '  ' + c[2]));
    console.log(ok ? '\n环境正常' : '\n有问题需要处理');
  },

  help() {
    console.log([
      'fit — 本地健身管理系统',
      '',
      '记录',
      '  fit log --exercise "高位下拉 35kg×10×3" [--exercise ...] [--date 2026-12-09] [--note ""]',
      '  fit list                        列出所有训练',
      '  fit show [id]                   查看一条详情',
      '  fit rm <id>                     删除一条',
      '',
      '身体状态',
      '  fit state                       当前状态',
      '  fit state set --m "左前臂=injured:划船刺痛" --m "lats=fatigued"',
      '  fit state clear [--m 部位]      清除人工标记',
      '',
      '出图',
      '  fit plan --exercise "..." [--advice "..."] [--date ...] [--out x.png]',
      '  fit review [--session id | --last] [--advice "..."] [--out x.png]',
      '',
      '记忆',
      '  fit mem                         查看本地记忆（事实/规则/偏好/观察）',
      '  fit mem add --type rules --text "..." [--reason "..."]',
      '  fit mem add --type facts --text "..." [--state injured] [--note "..."]',
      '  fit mem add --type notes --text "..." [--date 2026-12-10]',
      '  fit mem pref <key> [value]      读/写偏好',
      '  fit mem rm <id> --type rules    删除一条',
      '',
      '查询',
      '  fit history [--weeks 8] [--muscle 背阔肌]',
      '  fit pr 高位下拉',
      '  fit volume [--weeks 4] [--muscle 背阔肌]',
      '',
      '参考',
      '  fit muscles [关键词]            查肌群名与 id',
      '  fit exercises                   查动作库',
      '  fit doctor                      环境自检',
      '',
      '所有命令加 --json 输出机器可读结果'
    ].join('\n'));
  }
};

// ---------- 分发 ----------

if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  commands.help();
} else if (commands[cmd]) {
  try { commands[cmd](); }
  catch (e) { die(e.message); }
} else {
  die('未知命令：' + cmd + '（fit help 查看用法）');
}
