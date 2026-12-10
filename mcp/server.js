#!/usr/bin/env node
/**
 * fitness-os MCP server
 *
 * 传输：stdio（每行一个 JSON-RPC 2.0 消息）
 * 依赖：零（复用本地 fit CLI）
 *
 * 配置：
 *   {
 *     "mcpServers": {
 *       "fitness-os": {
 *         "command": "node",
 *         "args": ["/absolute/path/to/fitness-os/mcp/server.js"]
 *       }
 *     }
 *   }
 */

const { execFileSync } = require('child_process');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(__dirname, '..');
const FIT = path.join(ROOT, 'bin', 'fit.js');
const PROTOCOL = '2024-11-05';

// ---------- 调用底层 CLI ----------

function run(args) {
  const out = execFileSync(process.execPath, [FIT, ...args, '--json'], {
    encoding: 'utf8',
    cwd: ROOT,
    maxBuffer: 16 * 1024 * 1024
  });
  return JSON.parse(out);
}

function pushAll(arr, key, val) {
  if (val == null) return;
  if (Array.isArray(val)) val.forEach(v => arr.push(key, v));
  else arr.push(key, val);
}

// ---------- 工具定义 ----------

const TOOLS = [
  {
    name: 'log_workout',
    description:
      '记录一次已完成的训练。返回 session id，后续复盘用它精确定位。剂量格式为「重量×次数×组数」，自重写「自重×15×3」。',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD，省略则为今天' },
        exercises: {
          type: 'array',
          items: { type: 'string' },
          description: '动作列表，每项形如「高位下拉 35kg×10×3」'
        },
        note: { type: 'string', description: '自由备注，比如疼痛位置' },
        type: { type: 'string', description: '训练类型标签，如 pull / push / legs' }
      },
      required: ['exercises']
    }
  },
  {
    name: 'set_muscle_state',
    description:
      '标记身体状态。四档：injured（受伤）、fatigued（疲劳）、mild（观察）、recovered（恢复中）。部位支持中文（如「左前臂」），会自动展开到解剖细分。injured 不会被后续自动推算覆盖。',
    inputSchema: {
      type: 'object',
      properties: {
        marks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              muscle: { type: 'string', description: '部位，中文或解剖 id' },
              state: { type: 'string', enum: ['injured', 'fatigued', 'mild', 'recovered'] },
              note: { type: 'string' }
            },
            required: ['muscle', 'state']
          }
        }
      },
      required: ['marks']
    }
  },
  {
    name: 'get_state',
    description: '查看当前身体状态（人工标记 + 训练史推算后的结果）。',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: '以哪天为准，默认今天' }
      }
    }
  },
  {
    name: 'create_plan',
    description:
      '生成训练计划图并返回 PNG 绝对路径。会自动把动作与当前伤区求交集，冲突的动作在 warn 字段里列出，图上整行泛红。出图后必须把 warn 的内容告诉用户。',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD' },
        exercises: {
          type: 'array',
          items: { type: 'string' },
          description: '动作列表，每项形如「高位下拉 35kg×10×3」'
        },
        advice: { type: 'string', description: '图底部 NEXT STEP 的一句话结论，由你根据状态撰写' },
        title: { type: 'string', description: '自定义标题，省略则按主肌群自动推断' }
      },
      required: ['date', 'exercises']
    }
  },
  {
    name: 'create_review',
    description:
      '生成训练复盘图并返回 PNG 绝对路径。肌群状态按训练史自动推算，无需手填。人工标记用实色、推算用淡色。',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: '训练记录 id，省略则取最近一次' },
        date: { type: 'string', description: '按日期定位那天的最后一次训练' },
        advice: { type: 'string', description: '图底部 NEXT STEP 的一句话结论' }
      }
    }
  },
  {
    name: 'query_history',
    description: '查询动作明细，可按肌群筛选。',
    inputSchema: {
      type: 'object',
      properties: {
        weeks: { type: 'number', description: '回溯周数，默认 8' },
        muscle: { type: 'string', description: '肌群名，如「背阔肌」' }
      }
    }
  },
  {
    name: 'query_pr',
    description: '查询某个动作的个人最佳，附带 Epley 公式估算的 1RM。',
    inputSchema: {
      type: 'object',
      properties: {
        exercise: { type: 'string', description: '动作名' }
      },
      required: ['exercise']
    }
  },
  {
    name: 'query_volume',
    description: '按肌群统计训练容量（重量×次数×组数累加）。',
    inputSchema: {
      type: 'object',
      properties: {
        muscle: { type: 'string', description: '肌群名，省略则统计全部' },
        weeks: { type: 'number', description: '回溯周数，默认 8' }
      }
    }
  }
,
  {
    name: 'get_memory',
    description: '读本地记忆，四层：raw（原始训练记录）、facts（伤情/身体条件/器械）、rules（重量锁/动作禁忌）、notes（训练观察），外加 prefs（偏好）。排计划前必须先读。',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', description: '只读某一层：facts / rules / prefs / notes，省略读全部' }
      }
    }
  },
  {
    name: 'add_memory',
    description: '往本地记忆写一条。用户报新伤、新限制、新偏好，或一次训练有可复用结论时调用。不要用它记原始训练数据，那用 log_workout。',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['facts', 'rules', 'notes'], description: 'facts=事实，rules=规则，notes=观察' },
        text: { type: 'string', description: '内容。facts 里写部位或条件名' },
        reason: { type: 'string', description: 'rules 专用：为什么有这条规则' },
        state: { type: 'string', description: 'facts 专用：injured / mild / chronic / watch / available' },
        note: { type: 'string', description: 'facts 专用：补充说明' },
        since: { type: 'string', description: '起始日期 YYYY-MM-DD' }
      },
      required: ['type', 'text']
    }
  },
  {
    name: 'set_preference',
    description: '读写一条偏好。用户说「以后都…」「下次别…」「我更喜欢…」时调用。只传 key 不传 value 是读取。',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: '偏好名，如 legday_equipment' },
        value: { type: 'string', description: '偏好值，省略则读取当前值' }
      },
      required: ['key']
    }
  }
];

// ---------- 工具执行 ----------

function callTool(name, args) {
  switch (name) {
    case 'log_workout': {
      const a = ['log'];
      if (args.date) a.push('--date', args.date);
      pushAll(a, '--exercise', args.exercises);
      if (args.note) a.push('--note', args.note);
      if (args.type) a.push('--type', args.type);
      const r = run(a);
      return text(
        `已记录 ${r.date} · ${r.exercises.length} 个动作 · ${r.totalSets} 组\n` +
          `session: ${r.id}\n` +
          `主目标: ${(r.cover || []).join(' · ')}`,
        r
      );
    }

    case 'set_muscle_state': {
      const a = ['state', 'set'];
      (args.marks || []).forEach(m => {
        a.push('--m', m.muscle + '=' + m.state + (m.note ? ':' + m.note : ''));
      });
      const r = run(a);
      const ids = r.updated || [];
      return text(`已标记 ${ids.length} 个解剖区：${ids.join('、')}`, r);
    }

    case 'get_state': {
      const a = ['state'];
      if (args.date) a.push('--date', args.date);
      const r = run(a);
      const lines = (r.muscles || [])
        .filter(m => m.state === 'injured')
        .map(m => `${m.name}（${m.note || '无备注'}）`);
      return text(
        `截至 ${r.asOf}，共 ${r.muscles.length} 处标记。\n` +
          (lines.length ? `受伤：${lines.join('、')}` : '当前无受伤标记。'),
        r
      );
    }

    case 'create_plan': {
      const a = ['plan', '--date', args.date];
      pushAll(a, '--exercise', args.exercises);
      if (args.advice) a.push('--advice', args.advice);
      if (args.title) a.push('--title', args.title);
      const r = run(a);
      const warn = (r.warn || []).length
        ? `\n⚠ 触及伤区：${r.warn.join('、')}`
        : '\n未触及伤区。';
      return text(
        `计划图已生成：${r.image}\n` +
          `${r.title} · ${r.exercises.length} 个动作 · ${r.totalSets} 组\n` +
          `覆盖：${(r.cover || []).join(' · ')}` +
          warn +
          `\n下一步：${r.advice}`,
        r
      );
    }

    case 'create_review': {
      const a = ['review'];
      if (args.session_id) a.push('--session', args.session_id);
      else if (args.date) a.push('--date', args.date);
      else a.push('--last');
      if (args.advice) a.push('--advice', args.advice);
      const r = run(a);
      const c = r.counts || {};
      return text(
        `复盘图已生成：${r.image}\n` +
          `${r.date} · ${r.exercises.length} 个动作 · ${r.totalSets} 组\n` +
          `状态：受伤 ${c.injured || 0} / 疲劳 ${c.fatigued || 0} / 观察 ${c.mild || 0} / 恢复中 ${c.recovered || 0}\n` +
          `下一步：${r.advice}`,
        r
      );
    }


    case 'get_memory': {
      const a = ['mem'];
      if (args.type) a.push('--type', args.type);
      const r = run(a);
      if (args.type) {
        const d = r.data;
        const n = Array.isArray(d) ? d.length : Object.keys(d || {}).length;
        return text(args.type + '：' + n + ' 条', r);
      }
      const m = r.memory || {};
      const rw = r.raw || {};
      const c = t => (Array.isArray(m[t]) ? m[t].length : Object.keys(m[t] || {}).length);
      return text('原始层 ' + (rw.sessions || 0) + ' 次训练 · 事实 ' + c('facts') + ' 条 · 规则 ' + c('rules') +
        ' 条 · 偏好 ' + c('prefs') + ' 项 · 观察 ' + c('notes') + ' 条', r);
    }

    case 'add_memory': {
      const a = ['mem', 'add', '--type', args.type, '--text', args.text];
      if (args.reason) a.push('--reason', args.reason);
      if (args.state) a.push('--state', args.state);
      if (args.note) a.push('--note', args.note);
      if (args.since) a.push('--since', args.since);
      const r = run(a);
      return text('已记入 ' + args.type + '：' + r.record.id + '  ' + args.text, r);
    }

    case 'set_preference': {
      const a = ['mem', 'pref', args.key];
      if (args.value !== undefined) a.push(String(args.value));
      const r = run(a);
      return text(r.value == null ? args.key + '：未设置' : args.key + ' = ' + r.value, r);
    }

    case 'query_history': {
      const a = ['history'];
      if (args.weeks) a.push('--weeks', String(args.weeks));
      if (args.muscle) a.push('--muscle', args.muscle);
      const r = run(a);
      return text(
        `近 ${r.weeks} 周 ${r.records.length} 条动作记录\n` +
          r.records.map(x => `${x.date}  ${x.name}  ${x.dose}  ${(x.primary || []).join('/')}`).join('\n'),
        r
      );
    }

    case 'query_pr': {
      const r = run(['pr', args.exercise]);
      if (!r.best) return text(`没有找到「${args.exercise}」的记录。`, r);
      const b = r.best;
      return text(
        `${args.exercise} 最佳：${b.weight}kg × ${b.reps}（估算 1RM ${b.e1rm}kg，${b.date}）`,
        r
      );
    }

    case 'query_volume': {
      const a = ['volume'];
      if (args.muscle) a.push('--muscle', args.muscle);
      if (args.weeks) a.push('--weeks', String(args.weeks));
      const r = run(a);
      return text(
        `近 ${r.weeks} 周训练容量\n` +
          r.volume.map(x => `${x.group}  ${x.volume}kg`).join('\n'),
        r
      );
    }

    default:
      throw new Error('未知工具：' + name);
  }
}

function text(summary, data) {
  return {
    content: [
      { type: 'text', text: summary },
      { type: 'text', text: '```json\n' + JSON.stringify(data, null, 2) + '\n```' }
    ]
  };
}

// ---------- JSON-RPC 循环 ----------

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function fail(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function handle(msg) {
  const { id, method, params } = msg;

  // 通知类消息不需要响应
  if (method && method.startsWith('notifications/')) return;

  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: 'fitness-os', version: '1.1.0' }
      });

    case 'ping':
      return reply(id, {});

    case 'tools/list':
      return reply(id, { tools: TOOLS });

    case 'tools/call': {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      try {
        return reply(id, callTool(name, args));
      } catch (e) {
        const msg = String((e && e.message) || e);
        return reply(id, { content: [{ type: 'text', text: '调用失败：' + msg }], isError: true });
      }
    }

    default:
      if (id !== undefined) fail(id, -32601, 'Method not found: ' + method);
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const s = line.trim();
  if (!s) return;
  let msg;
  try {
    msg = JSON.parse(s);
  } catch (e) {
    return fail(null, -32700, 'Parse error');
  }
  try {
    handle(msg);
  } catch (e) {
    process.stderr.write('[fitness-os] ' + String(e) + '\n');
  }
});

process.stderr.write('[fitness-os] MCP server ready (stdio)\n');
