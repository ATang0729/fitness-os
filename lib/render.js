/**
 * 出图引擎 v1.1
 * 输入归一化后的 cfg -> 输出 1920x1080 @2x PNG
 */
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { M, expand, groupName, sideOf, groupNames } = require('./muscle');
const { resolve } = require('./exercise');

const C = {
  text: '#eef6ff', sub: '#93b8d8', dim: '#5b7f9e', faint: '#33546f',
  accent: '#00d4ff', accent2: '#2979ff',
  base: '#203a58', stroke: '#31597f',
  primary: '#00e5ff', secondary: '#3d7bff',
  injured: '#ff2d55', fatigued: '#ff9500', mild: '#ffd60a', recovered: '#1a6fd4',
  panel: 'rgba(9,24,42,0.72)', panelLine: 'rgba(36,72,108,0.85)'
};

const STATE_CN = { injured: '受伤', fatigued: '疲劳', mild: '观察', recovered: '恢复中' };
const STATE_ORDER = ['injured', 'fatigued', 'mild', 'recovered'];

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function T(x, y, str, o) {
  o = o || {};
  return '<text x="' + x + '" y="' + y + '" font-family="Noto Sans CJK SC" font-size="' + (o.size || 20) +
    '" font-weight="' + (o.weight || 400) + '" fill="' + (o.fill || C.text) +
    '" text-anchor="' + (o.anchor || 'start') + '" letter-spacing="' + (o.ls || 0) +
    '" opacity="' + (o.opacity == null ? 1 : o.opacity) + '">' + esc(str) + '</text>';
}

function R(x, y, w, h, o) {
  o = o || {};
  return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (o.r || 0) +
    '" fill="' + (o.fill || 'none') + '" stroke="' + (o.stroke || 'none') + '" stroke-width="' +
    (o.sw || 1) + '" opacity="' + (o.opacity == null ? 1 : o.opacity) + '"/>';
}

function circle(cx, cy, r, fill, o) {
  o = o || {};
  return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill +
    '" stroke="' + (o.stroke || 'none') + '" stroke-width="' + (o.sw || 1) +
    '" opacity="' + (o.opacity == null ? 1 : o.opacity) + '"/>';
}

// ---------- 人体 ----------

function bodyView(v, x, y, height, colorFn) {
  const s = height / 93;
  const off = v === 'back' ? 37 : 0;
  const paths = M[v].map(m => {
    const c = colorFn(m.id);
    if (!c || !c.fill) return '';
    let p = '<path d="' + m.path + '" fill="' + c.fill + '"';
    if (c.opacity != null && c.opacity < 1) p += ' fill-opacity="' + c.opacity + '"';
    p += ' stroke="' + (c.stroke || C.stroke) + '" stroke-width="0.09"';
    if (c.glow) p += ' filter="url(#softGlow)"';
    p += '/>';
    return p;
  }).join('');
  return '<g transform="translate(' + x + ',' + y + ') scale(' + s + ') translate(-' + off + ',0)">' + paths + '</g>';
}

function cornerMarks() {
  const L = 26, p = 34;
  const o = 'stroke="#00d4ff" stroke-width="2" opacity="0.26" fill="none"';
  let s = '';
  s += '<path d="M' + p + ' ' + (p + L) + 'V' + p + 'H' + (p + L) + '" ' + o + '/>';
  s += '<path d="M' + (1920 - p - L) + ' ' + p + 'H' + (1920 - p) + 'V' + (p + L) + '" ' + o + '/>';
  s += '<path d="M' + p + ' ' + (1080 - p - L) + 'V' + (1080 - p) + 'H' + (p + L) + '" ' + o + '/>';
  s += '<path d="M' + (1920 - p - L) + ' ' + (1080 - p) + 'H' + (1920 - p) + 'V' + (1080 - p - L) + '" ' + o + '/>';
  return s;
}

function ruler() {
  let s = '';
  for (let y = 180; y <= 920; y += 24) {
    const long = (y - 180) % 120 === 0;
    s += '<line x1="' + (long ? 1856 : 1866) + '" y1="' + y + '" x2="1878" y2="' + y +
      '" stroke="#00d4ff" stroke-width="' + (long ? 1.6 : 1) + '" opacity="' + (long ? 0.3 : 0.16) + '"/>';
  }
  return s;
}

// 左右两个人体 + 图例的公共部分
function bodyBlock(cfg, colorFn, legend) {
  const parts = [];
  const bh = 620, gap = 60;
  const leftW = 708, lx = 72;
  const bw = bh * 35 / 93;
  const startX = lx + (leftW - (bw * 2 + gap)) / 2;
  const by = 330;

  parts.push(circle(startX + bw + gap / 2, by + bh / 2, bh * 0.52, 'url(#halo)'));
  parts.push(bodyView('front', startX, by, bh, colorFn));
  parts.push(bodyView('back', startX + bw + gap, by, bh, colorFn));
  parts.push(T(startX + bw / 2, by + bh + 26, '正面', { size: 15, fill: C.faint, anchor: 'middle', ls: 6 }));
  parts.push(T(startX + bw + gap + bw / 2, by + bh + 26, '背面', { size: 15, fill: C.faint, anchor: 'middle', ls: 6 }));

  const lgY = by + bh + 62;
  let lgX = lx + legend.offset;
  legend.items.forEach(p => {
    parts.push(circle(lgX, lgY - 6, 6, p.color, p.ring ? { stroke: C.stroke, sw: 1 } : {}));
    parts.push(T(lgX + 17, lgY, p.label, { size: 17, fill: C.sub }));
    lgX += p.label.length * 17 + 40;
  });

  return parts;
}

// ---------- 计划版 ----------

function buildPlan(cfg) {
  const exList = (cfg.exercises || []).map(resolve);

  const primary = new Set(), secondary = new Set();
  exList.forEach(ex => {
    ex.primary.forEach(b => expand(b).forEach(i => primary.add(i)));
    ex.secondary.forEach(b => expand(b).forEach(i => secondary.add(i)));
  });
  secondary.forEach(i => { if (primary.has(i)) secondary.delete(i); });

  const statusMap = cfg.statuses || {};
  const injSet = new Set(), watchSet = new Set();
  Object.keys(statusMap).forEach(id => {
    const st = statusMap[id];
    const state = typeof st === 'string' ? st : st.state;
    const src = typeof st === 'string' ? 'manual' : (st.source || 'manual');
    if (state === 'injured') injSet.add(id);
    // 人工标的观察区也压过主目标色：膝/肩这类关节在观察期，比「这块肌肉今天要练」更需要被看见
    else if (state === 'mild' && src === 'manual') watchSet.add(id);
  });

  const colorFn = id => {
    // 伤区优先级最高，压过主目标色
    if (injSet.has(id)) return { fill: C.injured, stroke: '#ff9db1', glow: true };
    if (watchSet.has(id)) return { fill: C.mild, stroke: '#ffe97a', opacity: 0.92 };
    if (primary.has(id)) return { fill: 'url(#gradP)', stroke: '#7defff', glow: true };
    if (secondary.has(id)) return { fill: 'url(#gradS)', stroke: '#5a90ff' };
    return { fill: C.base, stroke: C.stroke };
  };

  const warnSet = new Set(cfg.warnExercises || []);
  exList.forEach(ex => {
    const hit = ex.primary.concat(ex.secondary).some(b =>
      expand(b).some(id => {
        const st = statusMap[id];
        const state = st && (typeof st === 'string' ? st : st.state);
        return state === 'injured';
      })
    );
    if (hit) warnSet.add(ex.name);
  });

  const legend = [
    { label: '主目标', color: C.primary },
    { label: '辅助', color: C.secondary },
    { label: '未参与', color: C.base, ring: true }
  ];
  if (watchSet.size) legend.unshift({ label: '观察', color: C.mild });
  if (injSet.size) legend.unshift({ label: '伤区', color: C.injured });

  const parts = bodyBlock(cfg, colorFn, { offset: 210, items: legend });

  const rx = 820, rw = 1028;
  const totalSets = exList.reduce((a, e) => a + (e.sets || 0), 0);
  const cover = [...new Set([...primary].map(groupName))];

  parts.push(R(rx, 352, 3, 15, { fill: C.accent, r: 1.5 }));
  parts.push(T(rx + 15, 365, 'TRAINING LIST', { size: 13, fill: C.accent, ls: 7, weight: 700 }));
  parts.push(T(rx, 408, '训练动作', { size: 32, fill: C.text, weight: 700 }));
  parts.push(T(rx + rw - 12, 408, exList.length + ' 个动作 · ' + totalSets + ' 组', { size: 20, fill: C.dim, anchor: 'end' }));

  if (cover.length) {
    parts.push(T(rx, 446, '覆盖  ' + cover.slice(0, 6).join(' · '), { size: 18, fill: C.dim, ls: 0.5 }));
  }

  const listTop = 486, listBottom = 928;
  const rowH = Math.min(108, (listBottom - listTop) / Math.max(exList.length, 1));
  const big = rowH >= 96;

  exList.forEach((ex, i) => {
    const isWarn = warnSet.has(ex.name);
    const ey = listTop + i * rowH;
    const cy = ey + rowH * 0.42;

    parts.push(R(rx, ey, rw, rowH - 11, {
      fill: isWarn ? 'rgba(255,45,85,0.055)' : 'rgba(255,255,255,0.014)', r: 8
    }));
    parts.push(R(rx, ey + 8, 3, rowH - 22, { fill: isWarn ? C.injured : 'rgba(0,212,255,0.55)', r: 1.5 }));
    parts.push(T(rx + 24, cy + 7, String(i + 1).padStart(2, '0'), {
      size: big ? 22 : 19, fill: isWarn ? 'rgba(255,45,85,0.7)' : C.faint, weight: 700, ls: 1
    }));
    parts.push(T(rx + 76, cy + 2, ex.name, { size: big ? 30 : 26, fill: C.text, weight: 700 }));
    if (ex.dose) parts.push(T(rx + 76, cy + 32, ex.dose, { size: big ? 19 : 17, fill: C.sub }));

    if (ex.sets) {
      const n = Math.min(ex.sets, 8);
      const sx = rx + 752;
      for (let k = 0; k < n; k++) {
        parts.push(R(sx + k * 18, cy - 19, 12, 20, {
          fill: isWarn ? 'rgba(255,138,163,0.6)' : 'rgba(0,229,255,0.62)', r: 2.5
        }));
      }
    }

    const gp = groupNames(ex.primary);
    const gs = groupNames(ex.secondary);
    if (gp.length) parts.push(T(rx + 430, cy - 2, gp.join(' · '), { size: big ? 21 : 18, fill: '#6fe9ff', weight: 700 }));
    if (gs.length) parts.push(T(rx + 430, cy + 26, '辅助  ' + gs.join(' · '), { size: big ? 16 : 15, fill: C.dim }));

    if (isWarn) {
      const bwid = 104;
      const bx = rx + 76 + ex.name.length * 31 + 24;
      parts.push(R(bx, cy - 24, bwid, 30, {
        fill: 'rgba(255,45,85,0.16)', stroke: 'rgba(255,45,85,0.5)', r: 15, sw: 1
      }));
      parts.push(T(bx + bwid / 2, cy - 3, '触及伤区', { size: 15, fill: '#ff8aa3', anchor: 'middle', weight: 700 }));
    }

    if (i < exList.length - 1) parts.push(R(rx, ey + rowH - 8, rw, 1, { fill: 'url(#fadeR)' }));
  });

  return parts;
}

// ---------- 复盘版 ----------

function buildReview(cfg) {
  const statuses = cfg.statuses || {};
  // 本次训练的主目标肌群，用于关注列表排序（主目标优先展示）
  const primary = new Set();
  (cfg.exercises || []).forEach(ex => {
    const def = ex.primary ? ex : (resolve(ex.name) || {});
    (def.primary || []).forEach(b => expand(b).forEach(i => primary.add(i)));
  });
  const colorFn = id => {
    const s = statuses[id];
    if (!s) return { fill: C.base, stroke: C.stroke };
    const st = typeof s === 'string' ? s : s.state;
    const isAuto = !!(s && s.source === 'auto');
    const hot = st === 'injured';
    return {
      fill: C[st] || C.base,
      stroke: hot ? '#ff7d97' : 'rgba(255,255,255,0.22)',
      glow: hot,
      // 系统推算的用淡色，人工标记的用实色
      opacity: (isAuto && !hot) ? 0.74 : 1
    };
  };

  const parts = bodyBlock(cfg, colorFn, {
    offset: 152,
    items: [
      { label: '受伤', color: C.injured },
      { label: '疲劳', color: C.fatigued },
      { label: '观察', color: C.mild },
      { label: '恢复中', color: C.recovered },
      { label: '未记录', color: C.base, ring: true }
    ]
  });

  const rx = 820, rw = 1028;
  const counts = { injured: 0, fatigued: 0, mild: 0, recovered: 0 };
  Object.keys(statuses).forEach(id => {
    const s = statuses[id];
    const st = typeof s === 'string' ? s : s.state;
    if (counts[st] != null) counts[st]++;
  });
  const total = STATE_ORDER.reduce((a, k) => a + counts[k], 0);
  // 受伤按人体部位去重：左前臂的 3 个解剖区算 1 处
  const injAreas = new Set();
  Object.keys(statuses).forEach(id => {
    const s = statuses[id];
    if ((typeof s === 'string' ? s : s.state) === 'injured') injAreas.add(sideOf(id) + groupName(id));
  });
  const injCount = injAreas.size;

  parts.push(R(rx, 352, 3, 15, { fill: C.accent, r: 1.5 }));
  parts.push(T(rx + 15, 365, 'STATUS OVERVIEW', { size: 13, fill: C.accent, ls: 7, weight: 700 }));
  parts.push(T(rx, 408, '状态总览', { size: 32, fill: C.text, weight: 700 }));
  parts.push(T(rx + rw - 12, 408, total + ' 处标记 · ' + injCount + ' 个部位受伤', { size: 20, fill: C.dim, anchor: 'end' }));

  const ccx = rx + 150, ccy = 566, cr = 120, sw = 26;
  const CIRC = 2 * Math.PI * cr;
  parts.push(circle(ccx, ccy, cr + 22, 'none', { stroke: 'rgba(0,212,255,0.10)', sw: 1 }));
  parts.push(circle(ccx, ccy, cr, 'none', { stroke: 'rgba(36,72,108,0.55)', sw: sw }));

  if (total > 0) {
    let acc = 0;
    STATE_ORDER.forEach(st => {
      const n = counts[st];
      if (!n) return;
      const len = Math.max((n / total) * CIRC - 3, 0.5);
      const rot = -90 + (acc / total) * 360;
      parts.push('<circle cx="' + ccx + '" cy="' + ccy + '" r="' + cr + '" fill="none" stroke="' + C[st] +
        '" stroke-width="' + sw + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (CIRC - len).toFixed(2) +
        '" transform="rotate(' + rot.toFixed(2) + ' ' + ccx + ' ' + ccy + ')" stroke-linecap="butt"/>');
      acc += n;
    });
  }

  parts.push(T(ccx, ccy + 4, String(total), { size: 58, fill: C.text, weight: 700, anchor: 'middle' }));
  parts.push(T(ccx, ccy + 36, '处状态标记', { size: 15, fill: C.dim, anchor: 'middle', ls: 1 }));

  const sx = rx + 340;
  const barX = rx + 620, barW = rw - 620;
  STATE_ORDER.forEach((st, i) => {
    const y = 470 + i * 66;
    const isHot = st === 'injured' && counts[st] > 0;
    parts.push(circle(sx + 7, y - 9, 7, C[st]));
    parts.push(T(sx + 30, y, STATE_CN[st], { size: 21, fill: isHot ? '#ff8aa3' : C.sub, weight: isHot ? 700 : 400 }));
    parts.push(T(sx + 220, y + 2, String(counts[st]), {
      size: 34, fill: isHot ? C.injured : C[st], weight: 700, anchor: 'end'
    }));
    parts.push(T(sx + 230, y, '处', { size: 16, fill: C.faint }));
    const ratio = total ? counts[st] / total : 0;
    parts.push(R(barX, y - 16, barW, 10, { fill: 'rgba(255,255,255,0.05)', r: 5 }));
    if (ratio > 0) parts.push(R(barX, y - 16, Math.max(barW * ratio, 8), 10, {
      fill: C[st], r: 5, opacity: isHot ? 1 : 0.7
    }));
  });

  // 关注列表
  // 按肌群聚合，左右两侧合并成一条，避免同一肌群占掉多个展示位
  const map = {};
  Object.keys(statuses).forEach(id => {
    const s = typeof statuses[id] === 'string' ? { state: statuses[id] } : statuses[id];
    if (['injured', 'fatigued', 'mild'].indexOf(s.state) < 0) return;
    const key = groupName(id);
    const sd = sideOf(id) || '';
    const cur = map[key];
    const isManual = s.source === 'manual';
    if (!cur) {
      map[key] = { name: key, sides: new Set([sd]), state: s.state, note: s.note || '', primary: primary.has(id), manual: isManual };
    } else {
      cur.sides.add(sd);
      if (STATE_ORDER.indexOf(s.state) < STATE_ORDER.indexOf(cur.state)) cur.state = s.state;
      if (!cur.note && s.note) cur.note = s.note;
      if (primary.has(id)) cur.primary = true;
      if (isManual) cur.manual = true;
    }
  });
  // 关注优先级：伤 > 人工标记的疼痛 > 本次训练疲劳 > 系统推算的观察
  const rank = f => {
    if (f.state === 'injured') return 0;
    if (f.state === 'mild' && f.manual) return 1;
    if (f.state === 'fatigued') return 2;
    if (f.primary) return 3;
    return 4;
  };
  const focus = Object.keys(map).map(k => map[k])
    .sort((a, b) => {
      const d = rank(a) - rank(b);
      if (d) return d;
      return (b.primary ? 1 : 0) - (a.primary ? 1 : 0);
    });

  parts.push(R(rx, 700, 3, 15, { fill: C.accent, r: 1.5 }));
  parts.push(T(rx + 15, 713, 'FOCUS', { size: 13, fill: C.accent, ls: 7, weight: 700 }));
  parts.push(T(rx, 746, '需要关注', { size: 24, fill: C.text, weight: 700 }));
  const focusCap = 5;
  const focusTail = focus.length > focusCap ? ' 个部位 · 前 ' + focusCap : ' 个部位';
  parts.push(T(rx + 126, 746, focus.length + focusTail, { size: 18, fill: C.dim }));

  focus.slice(0, focusCap).forEach((f, i) => {
    const y = 790 + i * 37;
    const sides = [...f.sides].filter(Boolean);
    const label = sides.length >= 2 || !sides.length ? f.name : sides[0] + f.name;
    parts.push(circle(rx + 7, y - 7, 6, C[f.state]));
    parts.push(T(rx + 26, y, label, { size: 22, fill: C.text, weight: 700 }));
    const nw = label.length * 23 + 26;
    parts.push(R(rx + nw, y - 21, STATE_CN[f.state].length * 17 + 18, 27, {
      fill: 'rgba(255,255,255,0.05)', stroke: 'rgba(255,255,255,0.12)', r: 13, sw: 1
    }));
    parts.push(T(rx + nw + (STATE_CN[f.state].length * 17 + 18) / 2, y - 2, STATE_CN[f.state], {
      size: 15, fill: C[f.state], anchor: 'middle', weight: 700
    }));
    if (f.note) parts.push(T(rx + 310, y, f.note, { size: 16, fill: C.dim }));
  });

  return parts;
}

// ---------- 主渲染 ----------

function render(cfg) {
  const W = 1920, H = 1080;
  const isPlan = cfg.mode !== 'review';
  const title = cfg.title || (isPlan ? '今日训练计划' : '训练复盘');

  const defs = '<defs>'
    + '<radialGradient id="bg" cx="38%" cy="22%" r="85%">'
    + '<stop offset="0%" stop-color="#12365c"/><stop offset="42%" stop-color="#08203a"/>'
    + '<stop offset="78%" stop-color="#04101f"/><stop offset="100%" stop-color="#02070e"/>'
    + '</radialGradient>'
    + '<radialGradient id="bg2" cx="88%" cy="8%" r="55%">'
    + '<stop offset="0%" stop-color="#00a2cc" stop-opacity="0.13"/><stop offset="100%" stop-color="#00a2cc" stop-opacity="0"/>'
    + '</radialGradient>'
    + '<radialGradient id="halo">'
    + '<stop offset="0%" stop-color="#00d4ff" stop-opacity="0.11"/>'
    + '<stop offset="60%" stop-color="#0a6fd8" stop-opacity="0.05"/>'
    + '<stop offset="100%" stop-color="#0a6fd8" stop-opacity="0"/>'
    + '</radialGradient>'
    + '<linearGradient id="gradP" x1="0" y1="0" x2="0.45" y2="1">'
    + '<stop offset="0%" stop-color="#5cf3ff"/><stop offset="55%" stop-color="#00cdf0"/>'
    + '<stop offset="100%" stop-color="#0084bd"/></linearGradient>'
    + '<linearGradient id="gradS" x1="0" y1="0" x2="0.45" y2="1">'
    + '<stop offset="0%" stop-color="#6f9dff"/><stop offset="100%" stop-color="#1a3f9e"/></linearGradient>'
    + '<pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">'
    + '<path d="M60 0H0V60" fill="none" stroke="#17456e" stroke-width="1" opacity="0.32"/></pattern>'
    + '<linearGradient id="fadeR" x1="0" y1="0" x2="1" y2="0">'
    + '<stop offset="0%" stop-color="#2a5580" stop-opacity="0.75"/>'
    + '<stop offset="70%" stop-color="#2a5580" stop-opacity="0.25"/>'
    + '<stop offset="100%" stop-color="#2a5580" stop-opacity="0"/></linearGradient>'
    + '<linearGradient id="accentLine" x1="0" y1="0" x2="1" y2="0">'
    + '<stop offset="0%" stop-color="#00d4ff" stop-opacity="0.8"/>'
    + '<stop offset="55%" stop-color="#00d4ff" stop-opacity="0.18"/>'
    + '<stop offset="100%" stop-color="#00d4ff" stop-opacity="0"/></linearGradient>'
    + '<linearGradient id="titleBar" x1="0" y1="0" x2="0" y2="1">'
    + '<stop offset="0%" stop-color="#00e5ff"/><stop offset="100%" stop-color="#00e5ff" stop-opacity="0.1"/></linearGradient>'
    + '<filter id="softGlow" x="-60%" y="-60%" width="220%" height="220%">'
    + '<feGaussianBlur stdDeviation="0.85" result="b"/>'
    + '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
    + '</defs>';

  let s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">';
  s += defs;
  s += R(0, 0, W, H, { fill: 'url(#bg)' });
  s += R(0, 0, W, H, { fill: 'url(#bg2)' });
  s += R(0, 0, W, H, { fill: 'url(#grid)', opacity: 0.26 });
  s += cornerMarks();
  s += ruler();

  s += '<path d="M72 84 L84 62 L96 84 Z" fill="' + C.accent + '" opacity="0.95"/>';
  s += T(110, 88, 'FITNESS BOARD', { size: 18, fill: C.accent, weight: 700, ls: 9 });
  s += R(110, 100, 178, 1.5, { fill: 'url(#fadeR)' });

  s += T(1848, 84, cfg.date || '', { size: 21, fill: C.sub, anchor: 'end', ls: 2.5 });
  s += T(1848, 110, 'PERSONAL TRAINING OS', { size: 12, fill: C.faint, anchor: 'end', ls: 4 });

  s += R(72, 168, 4, 92, { fill: 'url(#titleBar)', r: 2 });
  s += T(96, 190, isPlan ? 'TRAINING PLAN' : 'SESSION REVIEW', { size: 14, fill: C.accent, ls: 8, weight: 700 });
  s += T(96, 240, title, { size: 58, fill: C.text, weight: 700, ls: 1 });
  if (cfg.subtitle) s += T(96, 276, cfg.subtitle, { size: 22, fill: C.sub, ls: 1 });

  s += R(72, 314, 1776, 1, { fill: 'url(#accentLine)' });

  s += (isPlan ? buildPlan(cfg) : buildReview(cfg)).join('');

  if (cfg.advice) {
    const lines = wrapAdvice(cfg.advice, 46);
    const boxH = lines.length > 1 ? 100 : 74;
    s += R(820, 950, 1028, boxH, { fill: 'rgba(0,212,255,0.055)', stroke: 'rgba(0,212,255,0.26)', r: 10 });
    s += R(820, 950, 3, boxH, { fill: C.accent });
    s += T(844, 976, 'NEXT STEP', { size: 12, fill: C.accent, ls: 5, weight: 700 });
    lines.forEach((ln, i) => {
      s += T(844, 1008 + i * 26, ln, { size: 20, fill: C.text });
    });
  }

  s += T(72, 1062, cfg.footer || '数据源：个人训练记录 · 状态按最近一次训练推算', { size: 13, fill: C.faint });
  s += T(1848, 1062, cfg.version || 'FITNESS BOARD · v1.1', { size: 13, fill: C.faint, anchor: 'end', ls: 3 });

  s += '</svg>';
  return s;
}

function wrapAdvice(str, per) {
  const s = String(str);
  const lines = [];
  for (let i = 0; i < s.length && lines.length < 2; i += per) {
    lines.push(s.slice(i, i + per));
  }
  if (s.length > per * 2) lines[1] = lines[1].slice(0, per - 1) + '\u2026';
  return lines;
}

function toPng(svg, outPath, zoom) {
  const r = new Resvg(svg, {
    font: {
      fontFiles: [
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
      ],
      loadSystemFonts: true,
      defaultFontFamily: 'Noto Sans CJK SC'
    },
    fitTo: { mode: 'zoom', value: zoom || 2 }
  });
  const png = r.render().asPng();
  fs.writeFileSync(outPath, png);
  return png.length;
}

/** 一步到位：渲染并写盘 */
function exportPng(cfg, outPath, zoom) {
  const svg = render(cfg);
  fs.writeFileSync(outPath.replace(/\.png$/, '.svg'), svg, 'utf8');
  const size = toPng(svg, outPath, zoom);
  return { path: outPath, bytes: size };
}

module.exports = { render, toPng, exportPng, C, STATE_CN, STATE_ORDER };
