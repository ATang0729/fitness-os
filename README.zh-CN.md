<div align="center">

# fitness-os

**本地优先的健身训练管理系统，为 AI agent 设计**

数据是磁盘上的 JSON · 入口是命令行 · 产物是两张能直接发出去的图

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D16-brightgreen.svg)](package.json)
[![MCP](https://img.shields.io/badge/MCP-11%20tools-8a2be2.svg)](mcp/server.js)

[English](README.md) · **简体中文**

</div>

---

> **给 agent**：直接读 [AGENTS.md](AGENTS.md)，那里是完整的调用契约。本文是给人看的。
>
> **给 MCP 客户端**：`node mcp/server.js`，stdio 传输，8 个工具，零依赖。

---

## 它解决什么

健身 App 的数据模型里没有「伤」这个字段。

Hevy 知道你今天拉了多少公斤，WHOOP 知道你恢复得怎么样，但它们不知道你左前臂正在刺痛——更不会在你排明天训练时拦住你。

fitness-os 把「伤」做成一等公民：

- **计划阶段就拦截**。生成计划时自动把动作和当前伤区求交集，撞上的动作整行泛红，人体图上伤处标红发光。
- **复盘不用手填**。肌群状态按训练史自动推算：当天主目标算疲劳，辅助算观察，2–3 天前降到观察，4–7 天前算恢复中。
- **人工永远优先**。你亲手标的伤不会被推算覆盖，图上用实色发光，推算的用淡色，一眼分得清哪个是事实、哪个是猜测。

## 长什么样

<table>
  <tr>
    <td width="50%"><img src="docs/plan.png" alt="训练计划"></td>
    <td width="50%"><img src="docs/review.png" alt="训练复盘"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><b>训练计划</b><br>青色是主目标，蓝色是辅助，红色是伤区，黄色是观察区。撞伤的动作整行泛红并带警告。</td>
    <td align="center" valign="top"><b>训练复盘</b><br>人体按状态着色，环形图看比例，进度条看组数，FOCUS 列表按严重度排。</td>
  </tr>
</table>

## 三十秒看到结果

不用先录数据，不用注册，不用配置。内置一套示例训练，跑完直接出两张图：

```bash
git clone https://github.com/ATang0729/fitness-os.git
cd fitness-os
npm install
node bin/fit.js demo
```

输出：

```
✓ 演示图已生成（内置示例数据，没有碰你的 data/）
  out/demo-plan.png    1.5MB
  out/demo-review.png  1.4MB
```

上面那两张图就是它生成的。看完觉得有用，再往下走。

> 第一次跑之前确认系统里有中文字体（Noto Sans CJK），没有的话图上会是方块。
> Debian/Ubuntu：`apt-get install fonts-noto-cjk`
> 不确定就先跑 `node bin/fit.js doctor`，它会告诉你缺什么。

## 开始用你自己的数据

```bash
node bin/fit.js init                      # 建 data/ 目录
node bin/fit.js log --exercise "高位下拉 35kg×10×3" --exercise "坐姿划船 20kg×12×3" --type pull
node bin/fit.js state set 左前臂 injured --note "划船刺痛"
node bin/fit.js plan                      # 出下次的计划图
node bin/fit.js review --last             # 出刚才那次的复盘图
```

四步之后，`out/` 里就是属于你的图。之后每次训练只需要一条 `log`，每次练完一条 `review`。

## 四条命令覆盖日常

```bash
# 1. 记一次训练
fit log --date 2026-12-08 \
  --exercise "高位下拉 35kg×10×3" \
  --exercise "坐姿划船 20kg×12×3" \
  --note "划船时左前臂刺痛"

# 2. 标一处身体状态
fit state set --m "左前臂=injured:坐姿划船刺痛"

# 3. 出计划图
fit plan --date 2026-12-10 \
  --exercise "高位下拉 35kg×10×3" \
  --exercise "面拉 12.5kg×12×3" \
  --advice "先做前臂负荷测试，痛感超 3 分立即停"

# 4. 出复盘图
fit review --last --advice "拉类全停，先做 15kg 下拉负荷阈值测试"
```

`fit` 是 `node bin/fit.js` 的别名，可以用 `npm link` 全局装，也可以直接写全路径。

## 三种接入方式

### 1. CLI（人和 agent 都能用）

最直接。所有命令支持 `--json`，返回结构化结果：

```bash
$ fit plan --date 2026-12-10 --exercise "高位下拉 35kg×10×3" --json
{
  "ok": true,
  "image": "/abs/path/out/plan_20261210.png",
  "title": "背日训练计划",
  "totalSets": 3,
  "cover": ["背阔肌"],
  "warn": ["高位下拉"],
  "advice": "高位下拉 触及伤区，先做低重量负荷测试"
}
```

### 2. MCP（推荐给 agent）

`mcp/server.js` 是一个零依赖的 stdio MCP server，暴露 8 个工具。任何支持 MCP 的客户端（Claude Desktop、Cursor、Cline、Coze）都能接：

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

| 工具 | 作用 | 关键参数 |
| --- | --- | --- |
| `log_workout` | 记录一次训练 | `exercises[]`、`date`、`note` |
| `set_muscle_state` | 标记伤/疲劳/观察 | `marks[{muscle, state, note}]` |
| `get_state` | 查当前状态 | `date` |
| `create_plan` | 生成计划图 | `date`、`exercises[]`、`advice` |
| `create_review` | 生成复盘图 | `session_id` / `date` / 省略取最近 |
| `query_history` | 动作明细 | `weeks`、`muscle` |
| `query_pr` | 个人最佳 + 估算 1RM | `exercise` |
| `query_volume` | 按肌群统计容量 | `muscle`、`weeks` |
| `get_memory` | 读记忆：事实 / 规则 / 偏好 / 观察 | `type` |
| `add_memory` | 写一条事实、规则或观察 | `type`、`text`、`reason`、`state`、`note`、`since` |
| `set_preference` | 读写偏好 | `key`、`value` |

`create_plan` 的返回里 `warn` 字段是撞上伤区的动作，agent 必须转述给用户——这是整个系统存在的理由。

### 3. Skill（Claude / Coze）

仓库根的 [SKILL.md](SKILL.md) 是标准 skill 描述文件，写了触发条件、命令用法和交付约定。把整个目录挂到 skill 加载路径下即可。

skill 包附带两个辅助文件：

- [scripts/fit.sh](scripts/fit.sh) —— 一层薄包装，自己定位仓库根目录，skill 调 `fit` 时不必硬编码路径；`FIT_ROOT` 可覆盖。
- [assets/icon.png](assets/icon.png) —— skill 图标。

## 命令参考

```
fit init                                初始化数据目录
fit doctor                              环境自检
fit log --date --exercise ...           记录训练
fit list [--weeks N]                    训练记录列表
fit history [--weeks N] [--muscle X]    动作明细
fit pr <动作>                           个人最佳与估算 1RM
fit volume [--muscle X] [--weeks N]     训练容量汇总
fit state                               查看身体状态
fit state set --m "部位=状态:备注"       标记状态
fit state clear [--muscle X]            清除人工标记
fit plan --date --exercise ...          生成计划图
fit review [--last|--session|--date]    生成复盘图
fit muscles [关键词]                    查询肌群（89 个解剖区域）
fit exercises                           查看内置动作库（37 个）
fit mem [--type facts|rules|prefs|notes]  读本地记忆
```

剂量写法很宽松，下面几种都认：

```
35kg×10×3      35kg 10 3      35*10*3      自重×15×3      12.5kg×12×3
```

## 状态模型

四档，严格程度递减：

| 状态 | 含义 | 来源 |
| --- | --- | --- |
| `injured` | 受伤 | 只能人工标记，不会被推算覆盖 |
| `fatigued` | 疲劳 | 当天/前一天的主目标肌群 |
| `mild` | 观察 | 当天/前一天的辅助肌群，或 2–3 天前的主目标 |
| `recovered` | 恢复中 | 4–7 天前练过 |

超过 7 天不标记，回到自然状态。

## 记忆

`sessions.json` 存你做了什么，`memory.json` 存你从里面学到了什么。真正改变下一份计划的是后者。

四层，从下往上：

| 层 | 存什么 | 什么时候变 |
| --- | --- | --- |
| `raw` | 每次训练的原始记录（`sessions.json`） | 只增不改 |
| `facts` | 伤情、身体条件、健身房设施 | 状态变化时 |
| `rules` | 重量上限、禁用动作 | 几乎不变 |
| `notes` | 哪个动作有效、什么疼、RPE 怎么变 | 持续累积 |

偏好挂在事实层下——你的偏好就是关于你的事实，只是改得更频繁。

每条规则和观察都可以带 `source`，指向它来自哪次训练。这决定了它是"系统说的"还是"我们某次练出来的"。

```bash
fit mem                                                    # 读全部
fit mem --layer raw                                        # 只看原始记录
fit mem add --type rules --text "宽距深蹲锁20kg" --reason "超过就是股四头接管"
fit mem add --type facts --text "左前臂" --state injured --note "坐姿划船刺痛"
fit mem pref legday_equipment "史密斯机优先"
```

为什么分四层而不是一坨：伤会好，所以 `facts` 必须能改。但「膝不好的时候深蹲降 5kg」这条在伤好之后依然成立——它是 `rule`，跟着事实一起删掉就把教训弄丢了。

这套东西的价值不是记得更多，而是没有这些约束排出来的计划，你做不了。

## 数据

```
data/
  profile.json     个人信息与长期伤病
  sessions.json    训练记录
  manual.json      人工标记的身体状态
  state.json       推算后的状态快照
out/
  plan_YYYYMMDD.png
  review_YYYYMMDD.png
```

全部是 UTF-8 JSON，可以直接 `cat`、`jq`、`git diff`。没有数据库、没有云同步、没有账号、没有遥测。

`data/*.json` 和 `out/` 已在 `.gitignore` 里——那是你自己的数据，不该进版本库。

## 内置动作库

35 个动作，覆盖胸、背、肩、臂、腿、核心，每个都标了主目标肌群和辅助肌群。

不在库里的动作仍然能记录，只是图上不标注肌群。要补的话改 `lib/exercise.js` 里的 `EXERCISES`，键是动作名，值是 `{ primary: [...], secondary: [...] }`。

## 设计决策

**为什么是 CLI 而不是 App。** agent 会用 bash，不会用你的 UI。一个命令能拿到确定性的 JSON 输出，比任何 API 文档都可靠。

**为什么是 JSON 而不是数据库。** 你的训练数据不该锁在别人的服务器里。纯文本意味着可以 grep、可以 diff、可以手改、可以 git 版本管理——也意味着 agent 能直接读懂全部上下文。

**为什么服务端渲染而不是截图。** `@resvg/resvg-js` 把 SVG 渲染成 PNG，不需要浏览器、不需要 Playwright、不需要等页面加载。一张图从命令到落盘 300ms。

**为什么自动推算状态。** 没人会每天手填 89 块肌肉的状态。但「练完背，背阔肌是疲劳的」这件事是可以推出来的。人工只负责推不出来的部分——哪块疼。

## 局限

- 单人使用，没有多用户和权限
- 肌群数据基于 `@emmorts/body-muscles` 的 89 个解剖区域，粒度到不了肌束
- 状态推算只看训练日期和主/辅肌群，不看 RPE、组间休息、睡眠
- 中文界面，没做 i18n
- 动作库只有 35 个，肯定不够你用——补它，或者提 issue 告诉我

## 反馈

这个项目是从一个具体问题长出来的：**所有健身 App 的数据模型里都没有「伤」这个字段**。它们算容量、算 1RM、算恢复，但不会在你左前臂还在疼的时候拦一下高位下拉。

所以我更想知道的是：这套逻辑在你身上成不成立。

- 用了一周觉得哪里别扭 → [提 issue](https://github.com/ATang0729/fitness-os/issues)
- 你练的动作不在库里 → 同样提 issue，我加
- 你的伤情场景（腰突、肩袖、半月板）现在的规则覆盖不到 → 说清楚，比提方案有用
- 想改代码 → 看 [CONTRIBUTING.md](CONTRIBUTING.md)

提 issue 前搜一下有没有重复的。图不对的话把 `out/` 下的 `.svg` 一起贴上，那是纯文本，比 PNG 好定位。

## 依赖与致谢

- [@resvg/resvg-js](https://github.com/thx/resvg-js) —— Rust 写的 SVG 渲染器
- [@emmorts/body-muscles](https://github.com/emmorts/body-muscles) —— Apache-2.0 的人体肌群 SVG 数据
- [Noto Sans CJK](https://fonts.google.com/noto/specimen/Noto+Sans+SC) —— 中文字体

## License

MIT
