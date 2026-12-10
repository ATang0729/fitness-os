# AGENTS.md

> 本文件面向 AI agent。人类读者请看 [README.md](README.md)。

## TL;DR

fitness-os 是一个本地健身管理系统。你通过它记录训练、标记伤情、生成训练计划图和复盘图。

```
数据在 data/*.json（纯文本，你可以直接读）
记忆在 data/memory.json（伤情、器械、重量锁、偏好、观察）
入口是 bin/fit.js（CLI，全部支持 --json）
产物是 out/*.png（1920×1080@2x，服务端渲染，无需浏览器）
```

如果你只有一个选择：用 MCP（`node mcp/server.js`，11 个工具）。如果你在只有 bash 的环境里：用 CLI。

---

## 决策表

| 用户说的话 | 你该做什么 | 工具 |
| --- | --- | --- |
| 「今天练什么」「给我排个背日」「下周计划」 | 出计划图 | `create_plan` |
| 「练完了」「今天做了…」（报了动作和重量） | 先记录，再出复盘 | `log_workout` → `create_review` |
| 「左前臂疼」「膝盖有点酸」 | 先标记，再视情况出图 | `set_muscle_state` |
| 「上次练了什么」「这个动作最好多少」 | 查询 | `query_history` / `query_pr` |
| 「你还记得我膝盖不好吗」「我健身房有什么器械」 | 先读记忆再答，别凭印象 | `get_memory` |
| 用户报新疼痛 / 新伤病 | 标记 + 写进事实层 | `set_muscle_state` → `add_memory`(facts) |
| 「以后都别排硬拉」「我更喜欢史密斯机」 | 写成规则或偏好 | `add_memory`(rules) / `set_preference` |
| 「这周练了多少」 | 查容量 | `query_volume` |
| 「我这个动作标准吗」「怎么增肌」 | **不要调用任何工具** | — |

最后一行很重要：用户问的是知识，不是要你操作数据。别为了显得勤快而乱调工具。

---

## 三条硬性规则

**规则零：先读记忆，再排计划。**

`get_memory` 返回的 `rules` 是硬约束，不是建议。`宽距深蹲锁20kg` 意味着你不能排 25kg；`腿日只用史密斯机+提踵` 意味着你不能排腿举；`facts` 里 `左前臂 [injured]` 意味着所有握拉动作要避开。

跳过这一步，你会排出一份用户做不了、或者会加重伤情的计划。

**规则一：先标记，后出图。**

用户报告疼痛时，必须先 `set_muscle_state` 再 `create_plan` / `create_review`。顺序反了，图上就没有伤区，整个系统的价值归零。

**规则二：`warn` 必须转述。**

`create_plan` 返回的 `warn` 数组是撞上伤区的动作。你必须把它明确告诉用户，不能只发图了事。

**规则三：`advice` 自己写。**

`advice` 是图底部 NEXT STEP 卡片里那句话，由你根据当前状态撰写。不传会退化成模板文案，用户一眼能看出敷衍。

---

## 接入方式

### MCP（推荐）

```json
{
  "mcpServers": {
    "fitness-os": {
      "command": "node",
      "args": ["/absolute/path/to/fitness-os/mcp/server.js"]
    }
  }
}
```

stdio 传输，零依赖，协议版本 `2024-11-05`。

### CLI

```bash
node bin/fit.js <command> [flags] --json
```

所有写操作和出图命令都支持 `--json`。**永远加 `--json`**，人类可读输出是给终端用的，不是给你解析的。

退出码：`0` 成功，非 `0` 失败（原因在 stderr）。

---

## 工具契约

### `log_workout`

记录一次已完成的训练。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `exercises` | `string[]` | 是 | 每项形如 `"高位下拉 35kg×10×3"` |
| `date` | `string` | 否 | `YYYY-MM-DD`，默认今天 |
| `note` | `string` | 否 | 自由备注，疼痛位置写这里 |
| `type` | `string` | 否 | 标签，如 `pull` / `push` / `legs` |

返回：

```json
{
  "id": "2026-12-08-pull",
  "date": "2026-12-08",
  "exercises": [{ "name": "高位下拉", "dose": "35kg×10×3", "sets": 3, "reps": 10, "weight": 35 }],
  "totalSets": 3,
  "cover": ["背阔肌"],
  "unknown": [],
  "stateUpdated": true
}
```

副作用：写入 `data/sessions.json`，同时刷新 `data/state.json`。
幂等性：**是**。id 由 `date-type` 生成，同一天同类型重复调用会覆盖而非追加。
注意：`unknown` 数组里是动作库里没有的动作，仍然记录但图上不标肌群。遇到反复出现的未知动作，提醒用户可以补进 `lib/exercise.js`。

### `set_muscle_state`

标记身体状态。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `marks` | `object[]` | 是 | `{ muscle, state, note }` |
| `marks[].muscle` | `string` | 是 | 中文部位名或解剖 id，如 `"左前臂"` |
| `marks[].state` | `enum` | 是 | `injured` / `fatigued` / `mild` / `recovered` |
| `marks[].note` | `string` | 否 | 备注，会显示在复盘图的 FOCUS 列表里 |

副作用：写入 `data/manual.json`。
幂等性：**是**，同部位同状态重复标记不会产生重复记录。

`injured` 是唯一不会被自动推算覆盖的状态。其余三档都可能被后续训练记录改写。

不确定部位怎么写时，先跑 `node bin/fit.js muscles <关键词>`，它会返回匹配的解剖 id。例如 `左前臂` → `forearm-left`、`forearm-flexors-left`、`forearm-extensors-left`。

### `get_state`

只读。返回当前所有标记（人工 + 推算）。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `date` | `string` | 否 | 以哪天为准，默认今天 |

每条记录含 `id`、`name`（中文部位名）、`state`、`note`、`source`（`manual` 或 `auto`）。

### `create_plan`

生成训练计划图。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `date` | `string` | 是 | `YYYY-MM-DD` |
| `exercises` | `string[]` | 是 | 同 `log_workout` |
| `advice` | `string` | 否 | NEXT STEP 文案，**你应该总是传** |
| `title` | `string` | 否 | 省略则按主肌群自动推断，如「背日训练计划」 |

返回：

```json
{
  "image": "/abs/path/out/plan_20261210.png",
  "bytes": 1595802,
  "title": "背日训练计划",
  "totalSets": 11,
  "cover": ["背阔肌", "斜方肌", "三角肌后束"],
  "warn": ["高位下拉", "坐姿划船"],
  "advice": "…"
}
```

副作用：写入 `out/plan_YYYYMMDD.png`，刷新 `data/state.json`。
`warn` 非空意味着这次计划会碰到还在伤的地方。**这是最重要的返回值。**

### `create_review`

生成训练复盘图。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `session_id` | `string` | 否 | `log_workout` 返回的 id |
| `date` | `string` | 否 | 按日期定位那天最后一次训练 |
| `advice` | `string` | 否 | NEXT STEP 文案 |

三者都不传则取最近一次训练。

返回含 `image`、`date`、`counts`（四档状态的数量）、`advice`。

副作用：写入 `out/review_YYYYMMDD.png`。

### `get_memory`

读本地记忆。**排计划前必须先调**。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `type` | string | 可选。`facts` / `rules` / `prefs` / `notes`，省略读全部 |

返回四层 + 偏好：

```json
{
  "raw": { "sessions": 5, "exercises": 21, "sets": 52, "first": "2026-11-26", "last": "2026-12-08", "recent": [] },
  "facts": [{ "id": "f4", "what": "左前臂", "state": "injured", "note": "坐姿划船刺痛", "since": "2026-12-08" }],
  "rules": [{ "id": "r3", "text": "宽距深蹲锁20kg", "reason": "超过就是股四头接管", "since": "2026-11-26" }],
  "prefs": { "legday_equipment": "史密斯机优先" },
  "notes": [{ "id": "n1", "date": "2026-12-08", "text": "下拉35kg偏轻，找到背阔感", "tag": ["下拉"] }]
}
```

### `add_memory`

写一条。**不要用它记原始训练数据**——那是 `log_workout` 的活。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `type` | string | 必填。`facts` / `rules` / `notes` |
| `text` | string | 必填。内容；`facts` 里写部位或条件名 |
| `reason` | string | `rules` 专用：为什么有这条规则 |
| `state` | string | `facts` 专用：`injured` / `mild` / `chronic` / `watch` / `available` |
| `note` | string | `facts` 专用：补充说明 |
| `since` | string | 起始日期 |
| `source` | string | 溯源：这条结论来自哪次训练，如 `2026-11-26-legs` |

什么时候写：

- 用户报新疼痛 → `facts`（state=injured）+ 一条 `rules`（避开什么动作）
- 用户说「以后都…」「下次别…」→ `rules`
- 一次训练有可复用结论 → `notes`
- **你猜的不要写。** 写进去的东西会变成下次的约束

### `set_preference`

读写偏好。只传 `key` 是读，带 `value` 是写。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `key` | string | 必填。如 `legday_equipment` |
| `value` | string | 可选。省略则读取 |

### `query_history` / `query_pr` / `query_volume`

只读，无副作用。

- `query_history(weeks=8, muscle?)` → `records[]`，每条含 `date`、`name`、`dose`、`sets`、`weight`、`reps`、`primary[]`
- `query_pr(exercise)` → `best: { date, weight, reps, e1rm }`，1RM 用 Epley 公式估算；无记录时 `best` 为 `null`
- `query_volume(muscle?, weeks=8)` → `volume[]`，每条含 `group`、`volume`（重量×次数×组数累加）

---

## 状态机

```
injured  ──只能人工标记，不会被覆盖──▶ 保持
fatigued ◀── 当天/前一天的主目标肌群
mild     ◀── 当天/前一天的辅助肌群，或 2–3 天前的主目标
recovered◀── 4–7 天前练过
（超过 7 天不标记）
```

严格程度：`injured` > `fatigued` > `mild` > `recovered`。同一块肌肉被多次命中时取最严重的。

图上表现：人工标记实色发光，推算淡色（`fill-opacity: 0.74`）。这个差异是给用户看的，别在回复里解释它，用户自己看得出来。

---

## 输出处理

**图片交付。** `image` 字段是绝对路径。宿主支持文件协议时用 `[文件名](computer://绝对路径)` 交付；不支持时给出路径并说明。

**不要只说「图已生成」。** 必须把图递出去，或者明确说明为什么递不了。

**`warn` 转述示例：**

> 高位下拉和坐姿划船都会用到还在伤的左前臂，建议先做 15kg 负荷测试，痛感超 3 分就停。

**不要复述整张图的内容。** 图里有 24 个状态标记，用户看得见。你只需要说图上看不出来的那部分：为什么这么排、下一步做什么。

---

## 错误语义

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `fitness-os 未找到` | `FIT_ROOT` 指错 | 检查环境变量或改用绝对路径 |
| 中文字体缺失 | 系统没装 Noto Sans CJK | 提示用户 `apt-get install fonts-noto-cjk` |
| `没有可复盘的训练记录` | 还没 `log` 过 | 先记录，或让用户报一次训练 |
| 动作出现在 `unknown` 里 | 不在 35 个内置动作库 | 正常记录，提醒可补库 |
| 退出码非 0 | 参数错误或 IO 失败 | 读 stderr，不要盲目重试 |

同一命令同一参数最多重试一次。连续失败两次就停下来问用户。

---

## 数据隐私

`data/*.json` 是用户的训练记录和伤情，属于个人健康数据。

- 不要把它提交到 git（`.gitignore` 已处理，但别用 `-f` 强推）
- 不要在回复里完整 dump 出来
- 不要上传到任何外部服务

`out/*.png` 是给用户看的成品，可以交付；但图里含身体状况，同样不该公开。

---

## 什么时候不要用这个系统

- 用户问健身知识、动作要领、营养搭配 → 直接回答，不调工具
- 用户只是闲聊训练感受，没报具体动作 → 不需要记录
- 用户明确说要换用别的工具 → 尊重，不要争

工具是为了减少摩擦，不是为了增加仪式感。
