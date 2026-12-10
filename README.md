<div align="center">

# fitness-os

**Local-first fitness tracking, built for AI agents**

JSON on disk · CLI as the interface · two images you can actually send

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D16-brightgreen.svg)](package.json)
[![MCP](https://img.shields.io/badge/MCP-11%20tools-8a2be2.svg)](mcp/server.js)

**English** · [简体中文](README.zh-CN.md)

</div>

---

> **For agents**: read [AGENTS.md](AGENTS.md) — that's the full calling contract. This file is for humans.
>
> **For MCP clients**: `node mcp/server.js` — stdio transport, 8 tools, zero dependencies.

---

## The problem

No fitness app has a field for "injury".

Hevy knows how much you lifted today. WHOOP knows how recovered you are. Neither knows your left forearm is stinging right now — and neither will stop you when you schedule tomorrow's pull day.

fitness-os makes injury a first-class citizen:

- **Intercept at planning time.** Plans are intersected against your current injury zones. Conflicting rows turn red; the injured area glows on the body map.
- **Reviews fill themselves.** Muscle states are inferred from training history: today's primary targets read as fatigued, secondary as watch; 2–3 days back drops to watch; 4–7 days back counts as recovering.
- **Human input always wins.** Injuries you mark by hand are never overwritten by inference. On the map they render solid and glowing, inferred states render dimmed — you can tell at a glance which is fact and which is a guess.

## What it looks like

<table>
  <tr>
    <td width="50%"><img src="docs/plan.png" alt="Training plan"></td>
    <td width="50%"><img src="docs/review.png" alt="Training review"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><b>Training plan</b><br>Cyan = primary target, blue = secondary, red = injury zone, yellow = watch zone. Exercises that touch an injured area get a red row and a warning line.</td>
    <td align="center" valign="top"><b>Training review</b><br>Each muscle colored by state. Donut for proportions, bars for set counts, FOCUS list sorted by severity.</td>
  </tr>
</table>

## See it in 30 seconds

No data entry, no signup, no config. It ships with a sample session:

```bash
git clone https://github.com/ATang0729/fitness-os.git
cd fitness-os
npm install
node bin/fit.js demo
```

```
✓ 演示图已生成（内置示例数据，没有碰你的 data/）
  out/demo-plan.png    1.5MB
  out/demo-review.png  1.4MB
```

The two images above are exactly what this produces. If they look useful, keep reading.

> **The CLI speaks Chinese for now** — commands, exercise names and output are Chinese. `--json` is still stable and machine-readable. See [Limitations](#limitations).
>
> You need a CJK font or text renders as boxes. Debian/Ubuntu: `apt-get install fonts-noto-cjk`. Run `node bin/fit.js doctor` if unsure — it tells you what's missing.

## Use your own data

```bash
node bin/fit.js init                                        # create data/
node bin/fit.js log --exercise "高位下拉 35kg×10×3" \
                    --exercise "坐姿划船 20kg×12×3" \
                    --type pull                             # lat pulldown + seated row
node bin/fit.js state set 左前臂 injured --note "划船刺痛"   # left forearm, hurt on rows
node bin/fit.js plan                                        # tomorrow's plan
node bin/fit.js review --last                               # review that session
```

Four steps and `out/` holds your own images. After that it's one `log` per session and one `review` when you're done.

## Four commands cover the daily loop

```bash
# 1. log a session
fit log --date 2026-12-08 \
  --exercise "高位下拉 35kg×10×3" \
  --exercise "坐姿划船 20kg×12×3" \
  --note "划船时左前臂刺痛"

# 2. mark a body state
fit state set --m "左前臂=injured:坐姿划船刺痛"

# 3. generate a plan
fit plan --date 2026-12-10 \
  --exercise "高位下拉 35kg×10×3" \
  --exercise "面拉 12.5kg×12×3" \
  --advice "先做前臂负荷测试，痛感超 3 分立即停"

# 4. generate a review
fit review --last --advice "拉类全停，先做 15kg 下拉负荷阈值测试"
```

`fit` is an alias for `node bin/fit.js` — install it globally with `npm link`, or just use the full path.

## Three ways to integrate

### 1. CLI (humans and agents)

The most direct route. Every command takes `--json` and returns structured output:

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

### 2. MCP (recommended for agents)

`mcp/server.js` is a zero-dependency stdio MCP server exposing 8 tools. Any MCP client works — Claude Desktop, Cursor, Cline, Coze:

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

| Tool | What it does | Key params |
| --- | --- | --- |
| `log_workout` | Record a session | `exercises[]`, `date`, `note` |
| `set_muscle_state` | Mark injured / fatigued / watch | `marks[{muscle, state, note}]` |
| `get_state` | Read current state | `date` |
| `create_plan` | Generate plan image | `date`, `exercises[]`, `advice` |
| `create_review` | Generate review image | `session_id` / `date` / omit for latest |
| `query_history` | Exercise detail | `weeks`, `muscle` |
| `query_pr` | Personal best + estimated 1RM | `exercise` |
| `query_volume` | Volume by muscle | `muscle`, `weeks` |
| `get_memory` | Read memory: facts / rules / prefs / notes | `type` |
| `add_memory` | Write a fact, rule, or observation | `type`, `text`, `reason`, `state`, `note`, `since` |
| `set_preference` | Read or write a preference | `key`, `value` |

The `warn` field in `create_plan`'s response lists exercises that collide with an injury zone. **An agent must relay it to the user** — that's the reason this system exists.

### 3. Skill (Claude / Coze)

[SKILL.md](SKILL.md) at the repo root is a standard skill descriptor: trigger conditions, command usage, delivery conventions. Point your skill loader at the directory.

The skill package ships with two helpers:

- [scripts/fit.sh](scripts/fit.sh) — a thin wrapper that resolves the repo root itself, so the skill can call `fit` without hardcoding paths. `FIT_ROOT` overrides it.
- [assets/icon.png](assets/icon.png) — skill icon.

## Command reference

```
fit init                                initialize data directory
fit doctor                              environment self-check
fit log --date --exercise ...           record a session
fit list [--weeks N]                    list sessions
fit history [--weeks N] [--muscle X]    exercise detail
fit pr <exercise>                       personal best + estimated 1RM
fit volume [--muscle X] [--weeks N]     volume summary
fit state                               show body state
fit state set --m "part=state:note"     mark a state
fit state clear [--muscle X]            clear manual marks
fit plan --date --exercise ...          generate plan image
fit review [--last|--session|--date]    generate review image
fit muscles [keyword]                   query muscles (89 anatomical regions)
fit exercises                           list built-in exercises (37)
fit mem [--type facts|rules|prefs|notes]  read local memory
```

Dose notation is forgiving — all of these parse:

```
35kg×10×3      35kg 10 3      35*10*3      bodyweight×15×3      12.5kg×12×3
```

## State model

Four levels, decreasing severity:

| State | Meaning | Source |
| --- | --- | --- |
| `injured` | injured | manual only, never overwritten by inference |
| `fatigued` | fatigued | primary target, today or yesterday |
| `mild` | watch | secondary target today/yesterday, or primary 2–3 days ago |
| `recovered` | recovering | trained 4–7 days ago |

Past 7 days nothing is marked — back to neutral.

## Memory

`sessions.json` stores what you did. `memory.json` stores what you learned from it — and that's the file that actually changes the next plan.

Four layers, bottom up:

| Layer | Holds | Changes when |
| --- | --- | --- |
| `raw` | every session, verbatim (`sessions.json`) | never — append only |
| `facts` | injuries, body conditions, gym equipment | state changes |
| `rules` | weight caps, banned movements | almost never |
| `notes` | what worked, what hurt, RPE shifts | accumulates |

Preferences sit under `facts` — your preferences are facts about you, they just change more often.

Every `rules` / `notes` entry can carry a `source` pointing at the session it came from. That's the difference between "the system says so" and "here's the workout where we learned it".

```bash
fit mem                                                    # read everything
fit mem --layer raw                                        # raw sessions only
fit mem add --type rules --text "宽距深蹲锁20kg" --reason "超过就是股四头接管"
fit mem add --type facts --text "左前臂" --state injured --note "坐姿划船刺痛"
fit mem pref legday_equipment "史密斯机优先"
```

Why four layers instead of one blob: injuries heal, so `facts` has to be editable. But "when the knee acts up, drop squats 5kg" stays true after it heals — that's a `rule`, and deleting it along with the fact would lose the lesson.

The point isn't remembering more. It's that a plan built without these constraints is a plan you can't execute.

## Data

```
data/
  profile.json     profile and chronic conditions
  sessions.json    training sessions
  manual.json      manually marked body states
  state.json       inferred state snapshot
out/
  plan_YYYYMMDD.png
  review_YYYYMMDD.png
```

All UTF-8 JSON. `cat` it, `jq` it, `git diff` it. No database, no cloud sync, no account, no telemetry.

`data/*.json` and `out/` are gitignored — that's your data, it doesn't belong in a repo.

## Exercise library

35 exercises covering chest, back, shoulders, arms, legs, core — each tagged with primary and secondary muscles.

Exercises outside the library still log fine, they just don't get muscle highlighting. To add one, edit `EXERCISES` in `lib/exercise.js`: the key is the exercise name, the value is `{ primary: [...], secondary: [...] }`.

## Design decisions

**Why a CLI and not an app.** Agents use bash, not your UI. One command returning deterministic JSON is more reliable than any API doc.

**Why JSON and not a database.** Your training data shouldn't be locked in someone else's server. Plain text means you can grep it, diff it, hand-edit it, version it — and it means an agent can read the entire context directly.

**Why server-side rendering and not screenshots.** `@resvg/resvg-js` renders SVG to PNG. No browser, no Playwright, no waiting for page load. Command to file in ~300ms.

**Why infer state automatically.** Nobody fills in 89 muscles by hand every day. But "you trained back, so your lats are fatigued" is derivable. Humans only handle what can't be derived — what hurts.

## Limitations

- Single user. No multi-account, no permissions.
- Muscle data comes from `@emmorts/body-muscles` (89 anatomical regions) — granularity stops at regions, not muscle bundles.
- State inference only looks at training dates and primary/secondary muscles. No RPE, no rest intervals, no sleep.
- **Chinese only.** CLI commands, exercise names and rendered images are Chinese. No i18n yet. `--json` structure is stable, but values are Chinese strings.
- 35 exercises won't cover your program — add them, or open an issue.

## Feedback

This project grew out of one specific problem: **no fitness app has a field for "injury."** They count volume, estimate 1RM, score recovery — but they won't stop you from doing lat pulldowns while your left forearm is still stinging.

So what I actually want to know is whether this logic holds up on your body.

- Used it for a week and something felt off → [open an issue](https://github.com/ATang0729/fitness-os/issues)
- Your exercises aren't in the library → same, open an issue
- Your injury scenario (disc, rotator cuff, meniscus) isn't covered by the current rules → describing it clearly beats proposing a fix
- Want to change code → [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese for now)

Search for duplicates before opening. If an image is wrong, attach the `.svg` from `out/` — plain text, much easier to debug than a PNG.

## Dependencies & credits

- [@resvg/resvg-js](https://github.com/thx/resvg-js) — SVG renderer written in Rust
- [@emmorts/body-muscles](https://github.com/emmorts/body-muscles) — Apache-2.0 anatomical SVG data
- [Noto Sans CJK](https://fonts.google.com/noto/specimen/Noto+Sans+SC) — CJK font

## License

MIT
