/**
 * 动作库 + 剂量解析
 * 剂量写法："35kg×10×3" / "20kg x 12 x 3" / "自重×12×3" / "12.5kg*12*3"
 */

// 动作 -> 主/辅肌群（值为肌肉 id 前缀，会被 expand 展开）
const EXERCISES = {
  // 胸
  '蝴蝶机夹胸': { primary: ['chest-upper', 'chest-lower'], secondary: ['shoulder-front'] },
  '坐姿推胸': { primary: ['chest-upper', 'chest-lower'], secondary: ['triceps', 'shoulder-front'] },
  '史密斯卧推': { primary: ['chest-upper', 'chest-lower'], secondary: ['triceps', 'shoulder-front'] },
  '哑铃卧推': { primary: ['chest-upper', 'chest-lower'], secondary: ['triceps', 'shoulder-front'] },
  '上斜哑铃推': { primary: ['chest-upper'], secondary: ['shoulder-front', 'triceps'] },
  '哑铃飞鸟': { primary: ['chest-upper', 'chest-lower'], secondary: ['shoulder-front'] },
  '俯卧撑': { primary: ['chest-upper', 'chest-lower'], secondary: ['triceps', 'shoulder-front', 'abs'] },
  // 背
  '高位下拉': { primary: ['lats'], secondary: ['biceps', 'forearm', 'traps-mid'] },
  '窄距下拉': { primary: ['lats'], secondary: ['biceps', 'forearm'] },
  '坐姿划船': { primary: ['lats-mid', 'traps-mid'], secondary: ['biceps', 'forearm', 'deltoid-rear'] },
  '单臂哑铃划船': { primary: ['lats'], secondary: ['biceps', 'forearm'] },
  '直臂下压': { primary: ['lats'], secondary: ['triceps-long'] },
  '引体向上': { primary: ['lats'], secondary: ['biceps', 'forearm', 'traps-mid'] },
  '硬拉': { primary: ['hamstrings', 'gluteus-maximus', 'lower-back-erectors'], secondary: ['lats', 'forearm', 'traps-upper'] },
  // 肩
  '面拉': { primary: ['deltoid-rear', 'traps-mid'], secondary: ['traps-upper'] },
  '侧平举': { primary: ['shoulder-side'], secondary: ['traps-upper'] },
  '前平举': { primary: ['shoulder-front'], secondary: [] },
  '哑铃肩推': { primary: ['shoulder-front'], secondary: ['triceps'] },
  '反向飞鸟': { primary: ['deltoid-rear'], secondary: ['traps-mid'] },
  // 臂
  '三头下压': { primary: ['triceps'], secondary: [] },
  '过顶臂屈伸': { primary: ['triceps-long'], secondary: ['triceps'] },
  '二头弯举': { primary: ['biceps'], secondary: ['forearm'] },
  '锤式弯举': { primary: ['biceps', 'forearm'], secondary: [] },
  // 腿
  '史密斯深蹲': { primary: ['quads'], secondary: ['gluteus-maximus', 'adductors'] },
  '宽距深蹲': { primary: ['adductors', 'quads'], secondary: ['gluteus-maximus'] },
  '腿举': { primary: ['quads'], secondary: ['gluteus-maximus'] },
  '臀推': { primary: ['gluteus-maximus'], secondary: ['hamstrings'] },
  '罗马尼亚硬拉': { primary: ['hamstrings'], secondary: ['gluteus-maximus', 'lower-back-erectors'] },
  '腿弯举': { primary: ['hamstrings'], secondary: [] },
  '腿屈伸': { primary: ['quads'], secondary: [] },
  '提踵': { primary: ['calves'], secondary: [] },
  '箭步蹲': { primary: ['quads', 'gluteus-maximus'], secondary: ['hamstrings'] },
  '史密斯箭步蹲': { primary: ['quads', 'gluteus-maximus'], secondary: ['hamstrings'] },
  '史密斯臀推': { primary: ['gluteus-maximus'], secondary: ['hamstrings'] },
  '臀桥': { primary: ['gluteus-maximus'], secondary: ['hamstrings'] },
  '绳索后踢腿': { primary: ['gluteus-maximus'], secondary: ['hamstrings'] },
  '绳索髋外展': { primary: ['gluteus-medius'], secondary: [] },
  '保加利亚分腿蹲': { primary: ['gluteus-maximus', 'quads'], secondary: ['hamstrings'] },
  // 核心
  '平板支撑': { primary: ['abs', 'obliques'], secondary: ['lower-back-erectors'] },
  '死虫': { primary: ['abs'], secondary: ['lower-back-erectors'] },
  '鸟狗': { primary: ['abs'], secondary: ['lower-back-erectors'] },
  '卷腹': { primary: ['abs'], secondary: [] },
  '悬垂举腿': { primary: ['abs'], secondary: ['hip-flexor'] }
};

// 别名
const ALIAS = {
  '下拉': '高位下拉', '划船': '坐姿划船', '深蹲': '史密斯深蹲',
  '弯举': '二头弯举', '肩推': '哑铃肩推', '飞鸟': '哑铃飞鸟',
  '臀冲': '臀推', '硬拉': '硬拉', 'RDL': '罗马尼亚硬拉'
};

/** "35kg×10×3" -> { weight, reps, sets } */
function parseDose(dose) {
  const s = String(dose || '').replace(/\s+/g, '');
  if (!s) return { weight: null, reps: null, sets: null };
  const m = /^(.+?)[×xX*](\d+)[×xX*](\d+)$/.exec(s);
  if (m) {
    const wRaw = m[1];
    const w = /自重|bodyweight/i.test(wRaw) ? 0 : parseFloat(wRaw);
    return { weight: isNaN(w) ? null : w, reps: parseInt(m[2], 10), sets: parseInt(m[3], 10) };
  }
  const m2 = /[×xX*](\d+)$/.exec(s);
  return { weight: null, reps: null, sets: m2 ? parseInt(m2[1], 10) : null };
}

/**
 * 解析一行动作："高位下拉 35kg×10×3" / "高位下拉: 35kg×10×3" / "高位下拉"
 */
function parseLine(line) {
  const raw = String(line || '').trim();
  if (!raw) return null;
  let name = raw, dose = '';
  const m = /^(.+?)[\s:：]+([^\s:：]*[×xX*][^\s]*)$/.exec(raw);
  if (m) { name = m[1].trim(); dose = m[2].trim(); }
  name = ALIAS[name] || name;
  const d = parseDose(dose);
  const def = EXERCISES[name] || {};
  return {
    name,
    dose,
    sets: d.sets || 0,
    reps: d.reps || null,
    weight: d.weight,
    primary: def.primary || [],
    secondary: def.secondary || [],
    known: !!EXERCISES[name]
  };
}

function resolve(ex) {
  const name = ALIAS[ex.name] || ex.name;
  const def = EXERCISES[name] || {};
  const d = parseDose(ex.dose || '');
  return {
    name,
    dose: ex.dose || '',
    sets: ex.sets || d.sets || 0,
    reps: ex.reps || d.reps || null,
    weight: ex.weight != null ? ex.weight : d.weight,
    primary: ex.primary || def.primary || [],
    secondary: ex.secondary || def.secondary || [],
    known: !!(ex.primary || EXERCISES[name])
  };
}

module.exports = { EXERCISES, ALIAS, parseDose, parseLine, resolve };
