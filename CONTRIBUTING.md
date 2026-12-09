# Contributing

谢谢你想帮忙。这个项目最初是为了解决一个很具体的问题：**健身 App 的数据模型里没有「伤」这个字段**。所有改动都围绕这一点判断值不值得做。

## 最快的参与方式

不用写代码。下面这些都很有用：

- **用一周再提意见。** 拿它记你真实的训练，看看哪里别扭。比看代码更容易发现问题。
- **报一个动作库缺失。** 你练的动作不在 `lib/exercise.js` 里，就是一条有效 issue。
- **说说你的伤情场景。** 腰突、肩袖、半月板……不同伤对训练的约束完全不一样，现在的推算规则只覆盖了很粗的一层。
- **反馈图的排版。** 字太小、色太难分、某个数字看不懂，都是真问题。

## 提 Issue

有模板，按着填就行。提之前搜一下有没有重复的。

描述问题时带上这些信息会快很多：

```bash
node bin/fit.js doctor          # 环境
node --version
uname -a
```

如果是出图问题，把 `out/` 下对应的 `.svg` 一起贴上来——它是纯文本，比 PNG 好定位。

## 提 PR

```bash
git clone https://github.com/ATang0729/fitness-os.git
cd fitness-os
npm install
node bin/fit.js demo     # 先确认能跑出两张图
```

改完跑一遍自检：

```bash
node bin/fit.js doctor
node bin/fit.js demo
```

### 代码结构

```
bin/fit.js        CLI 入口，命令分发，参数解析
lib/store.js      JSON 读写
lib/muscle.js     肌群体系：89 个解剖区域、展开、分组名
lib/exercise.js   动作库与剂量解析
lib/auto.js       状态推算
lib/render.js     出图（SVG → PNG）
mcp/server.js     MCP server
```

改动落在哪：

| 想做什么 | 改哪里 |
| --- | --- |
| 加动作 | `lib/exercise.js` 的 `EXERCISES` |
| 改肌群归并规则 | `lib/muscle.js` 的 `GROUP_RULES` |
| 改状态推算逻辑 | `lib/auto.js` 的 `compute` |
| 改图 | `lib/render.js` 的 `buildPlan` / `buildReview` |
| 加命令 | `bin/fit.js` 的 `commands` 对象 |
| 加 MCP 工具 | `mcp/server.js` 的 `TOOLS` + `callTool` |

### 加一个动作

```js
// lib/exercise.js
'保加利亚分腿蹲': { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'core'] },
```

`primary` 和 `secondary` 里的值必须是 `lib/muscle.js` 里存在的基础肌群 key（`quads`、`lats`、`chest`、`deltoid-front` 之类）。写完跑 `fit exercises` 确认收录了。

### 改图

改完必须自己看一眼。命令：

```bash
node bin/fit.js demo
```

然后打开 `out/demo-plan.png` 和 `out/demo-review.png`。不要只跑测试就说改好了——图这东西，代码正确和看起来对是两件事。

## 代码风格

没有 linter，也不需要。几条约定：

- 中文注释，因为领域术语用中文更准（「背阔肌」比 `latissimus dorsi` 短）
- 不引新依赖，除非真的绕不过去。现在只有一个运行时依赖 `@resvg/resvg-js`
- CLI 输出保持人类可读，`--json` 保持机器可读，两边不要混
- 不要往 `data/` 和 `out/` 里提交任何东西

## 不要做的事

- **不要提交你的训练数据。** `data/*.json` 已在 `.gitignore` 里，别用 `-f` 强推。
- **不要给 CLI 加交互式提问。** 它是给 agent 调的，任何需要人工输入的环节都会让 agent 卡住。
- **不要为了「功能完整」加东西。** 这个项目故意做窄：记录、标记、出图。想加营养追踪、社交分享、云同步的，更适合 fork 出去做。

## 许可

提交的代码按 MIT 授权。
