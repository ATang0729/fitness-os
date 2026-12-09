/**
 * 肌群体系
 * 89 个解剖区域 -> 人类可读的肌群名
 */
const fs = require('fs');
const path = require('path');

const M = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'muscles.json'), 'utf8'));
const ALL = [...M.front, ...M.back];
const BY_ID = {};
ALL.forEach(m => { BY_ID[m.id] = m; });
const IDS = ALL.map(m => m.id);

// 前缀展开：lats -> lats-upper-left / lats-mid-right ...
function expand(base) {
  if (!base) return [];
  if (BY_ID[base]) return [base];
  return IDS.filter(id => id.indexOf(base + '-') === 0);
}

const GROUP_RULES = [
  [/^lats-/, '背阔肌'], [/^traps-/, '斜方肌'], [/^triceps-/, '肱三头肌'],
  [/^biceps/, '肱二头肌'], [/^forearm/, '前臂'], [/^chest-/, '胸大肌'],
  [/^abs-/, '腹直肌'], [/^obliques/, '腹外斜肌'], [/^serratus/, '前锯肌'],
  [/^deltoid-rear/, '三角肌后束'], [/^shoulder-front/, '三角肌前束'], [/^shoulder-side/, '三角肌中束'],
  [/^quads/, '股四头肌'], [/^hamstrings-/, '腘绳肌'], [/^gluteus-maximus/, '臀大肌'],
  [/^gluteus-medius/, '臀中肌'], [/^adductors/, '内收肌'], [/^calves-/, '小腿'],
  [/^tibialis/, '胫骨前肌'], [/^lower-back-erectors/, '竖脊肌'], [/^lower-back-ql/, '腰方肌'],
  [/^hip-flexor/, '髂腰肌'], [/^spine/, '脊柱'], [/^neck/, '颈部'], [/^nape/, '颈后'],
  [/^elbow/, '肘'], [/^knee/, '膝'], [/^hand/, '手'], [/^foot/, '足']
];

function groupName(id) {
  for (let i = 0; i < GROUP_RULES.length; i++) {
    if (GROUP_RULES[i][0].test(id)) return GROUP_RULES[i][1];
  }
  const m = BY_ID[id];
  return m ? String(m.cn || id).replace(/^[左右]/, '') : id;
}

function sideOf(id) {
  if (/-left$/.test(id)) return '左';
  if (/-right$/.test(id)) return '右';
  return '';
}

// 组名列表（去重，按出现顺序）
function groupNames(bases) {
  const out = [];
  (bases || []).forEach(b => expand(b).forEach(id => {
    const g = groupName(id);
    if (out.indexOf(g) < 0) out.push(g);
  }));
  return out;
}

/**
 * 把用户/agent 的写法解析成具体肌肉 id 列表
 * 支持："lats" | "lats-left" | "背阔肌" | "左前臂" | "前臂-left" | "左膝"
 */
function resolve(input) {
  if (!input) return [];
  const raw = String(input).trim();
  if (BY_ID[raw]) return [raw];

  // 纯前缀
  const byPrefix = expand(raw);
  if (byPrefix.length) return byPrefix;

  // 侧别 + 组名："左前臂" / "前臂左" / "前臂-left"
  let side = '';
  let name = raw;
  if (/^左/.test(name) || /left$/i.test(name)) side = 'left';
  else if (/^右/.test(name) || /right$/i.test(name)) side = 'right';
  name = name.replace(/^[左右]/, '').replace(/-?(left|right)$/i, '').replace(/^左/, '').replace(/^右/, '');

  const hits = IDS.filter(id => groupName(id) === name || id === name);
  if (!hits.length) return [];
  if (!side) return hits;
  const sided = hits.filter(id => new RegExp('-' + side + '$').test(id));
  return sided.length ? sided : hits;
}

// 列出所有可用的组名（给 agent 参考）
function catalog() {
  const set = [];
  IDS.forEach(id => {
    const g = groupName(id);
    if (set.indexOf(g) < 0) set.push(g);
  });
  return set;
}

module.exports = { M, ALL, BY_ID, IDS, expand, groupName, sideOf, groupNames, resolve, catalog, GROUP_RULES };
