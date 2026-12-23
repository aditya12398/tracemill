# Guide

Each tab answers one question. To follow along, build the demo (a month of work on a made-up shop: 20 sessions, 110 tasks) with `npx tracemill@beta demo`.

The header shows the report title, your project, the time period, the **Search**, **Export** and **Settings** menus, and the **Dark** switch. The page only shows things: it never edits your config or calls a model. Whenever a setting or check needs a command, the page shows it with a copy button.

## If you used 0.8.0

Nothing was dropped. Old tabs moved under the five new tabs:

| 0.8.0 name | Where it is now |
|---|---|
| Overview | Overview |
| Graph | Work → Flow |
| Timeline | Work → Tasks |
| Variants | Work → Paths |
| Agent runs | Work → Helpers |
| Flags | Diagnostics → All findings |
| Checks | Diagnostics → Rules |
| Proposals | Diagnostics → Causes and fixes |
| Compare | Compare → Setups and Compare → Runs |
| Usage | Compare → Cost |

## Overview: what happened, and what next?

What this tells you: your overall score, the main issue holding it back, and where to look next.

The page opens with one headline sentence and your score out of 100. Five numbers sit below it; click any underlined number to open the steps behind it.

Below the numbers, the left column has four tabs:

- **Needs attention**: top recurring failure modes ordered by lost time.
- **Time by stage**: how active time split across stages, leaving out long idle gaps.
- **What to do next**: highest-ranked fixes drawn from your recorded failures.
- **Task paths**: the most common stage paths tasks took.

On the right, the small **Score by area** radar shows your six areas side by side. At the bottom, **Go deeper** links directly to Score, All findings, Causes and fixes, Files and Tasks.

**Are mistakes going down?** Where history allows, the older half of your tasks is set against the newer half: corrections, loops and rework per task (rework is left out when no stages were recorded). It says up or down only when the counts differ by 3 or more, and needs 5 tasks in each half. It is a hint from a small sample, not proof.

**Copy for an LLM** and **Download .md** give the report as plain text. **CSV** and **XES** export the raw events. Paste the text report into a model to ask where work was done twice, what you had to correct, or what rule would help. It includes your prompt text and file names.

## Score

What this tells you: how well your sessions went across six areas, how the score is built, and how it sits beside public figures.

### Score

Shows your composite score from 0 to 100, a grade from A to E on a horizontal grade scale, and which area pulls it down most. Switch between **Project**, **Path**, **Session**, **Week**, and **Task** scopes to see where work went well or slipped. Six areas make up the score:

- **Success**: share of tasks finished cleanly and verified by checks or tests.
- **Reliability**: how often tool calls and repeated runs succeed without surprises.
- **Focus**: how tightly steps stayed on the task goal without loops or redone work.
- **Efficiency**: time and token use compared with your usual pace.
- **Autonomy**: how long runs moved smoothly before needing a prompt or reply.
- **Quality**: code and output quality across recorded edits and checks.

Each task is matched to a mode (**Build features**, **Fix bugs**, **Research**, or **Set up and ops**), and you can pick one to view its weights.

Every area carries a trust word:

- **Counted**: straight from your recorded steps. Nothing is guessed.
- **Checked**: a rule that passed a hand-check on 30 of your own cases (29 or more right). `npx tracemill handcheck status` lists which rules have passed; until one has, its area says Counted.
- **AI-judged**: an AI reads the step and answers. The active judge and its tested result appear under AI-judged areas.

If you have fewer than 20 finished tasks (ended in a commit or passing tests) across your projects, the page shows **Early estimate**: a steady score needs 20 finished tasks. A scope with fewer than 5 tasks shows **Small sample**. Click any area to filter the findings behind it.

### Benchmarks

What this tells you: public figures from shared evals beside your own areas.

Shows figures such as SWE-bench Verified, tau-bench, Terminal-Bench 2.0 and METR time horizon with their source, metric, date, and a short three-step guide on how to read them beside your own work. Placeholder rows are labelled as demo until checked against the source. Nothing is fetched while you work; the data ships with each release.

A public score depends on the harness around the model, so a vendor's number is not yours. Treat these as rough signposts, not predictions.

### Method

What this tells you: how the score is put together, in plain steps.

The same way Google Lighthouse scores a web page:

1. **Measure**: count what happened (loops, failures, tokens, tests).
2. **Compare**: set each number on a fixed scale that is the same for everyone, so 100 is strong and 0 is weak. Your own usual is shown beside it as "vs your usual", and does not change the grade.
3. **Weight**: six areas, weighted by the kind of work.
4. **Add up**: combine the areas into one score out of 100.

#### Reading the method in detail

Weights by mode (each column sums to 100%; an unused area drops out and the rest scale up):

| Area | Build features | Fix bugs | Research | Set up and ops |
|---|---|---|---|---|
| Success | 20% | 30% | 25% | 30% |
| Reliability | 10% | 10% | 10% | 30% |
| Focus | 15% | 25% | 20% | 10% |
| Efficiency | 15% | 10% | 25% | 10% |
| Autonomy | 10% | 5% | 20% | 10% |
| Quality | 30% | 20% | not used | 10% |

Efficiency compares you with your own usual, so it is shown but has no weight in the grade; it counts only in "vs your usual".

Grades are fixed rules, not ranked against other people:

| Grade | Rule |
|---|---|
| A | 85 or more, and no area under 60 |
| B | 70 or more, and no area under 50 |
| C | 55 or more |
| D | 40 or more |
| E | under 40 |

**Self-preference note**: Claude judging Claude carries a self-preference risk, because a model family can rate its own work more kindly. Next to each judge you see its tested result on 30 steps you marked (`tracemill judge mark` and `tracemill judge test`), and you can switch to a local open model or another judge in Settings.

Use **Copy the method for an LLM** to paste the full rules, weights and active judge into any model. For the statistical terms behind the curves and checks, see [Reading the page in detail](#reading-the-page-in-detail).

## Work

What this tells you: what happened in your sessions, how steps connected, which paths tasks took, and what helper agents did.

### Flow

What this tells you: where your time goes from Start to End, and where work loops back.

The top headline names the main pattern (for example, a test, fix, test loop). Boxes are steps such as Reads code, Edits code, Runs tests and Commits, read from top down. Solid lines show what came next (thicker means more often); dashed red lines show where Claude went back.

A shaded **loop band** shows how much time went from a failed test run to the next runs, until one passed. It appears only when tests failed and were run again. Numbered callouts point to the biggest losses. Switch between:

- **Main path**: the clean forward route.
- **With loops**: adds the return arrows and failure counts.
- **Detailed view**: every observed state and transition, including helper-agent handoffs (see [Reading the page in detail](#reading-the-page-in-detail)).

Click any box to open its step detail panel with four sections:

1. **What it was trying to do**: intent descriptions recorded for that step.
2. **Failed or repeated**: failures and loops tied to that step.
3. **Paths through this step**: incoming and outgoing transitions.
4. **Findings**: findings linked to this step.

Click another box to switch, or click the background to return to the summary.

### Tasks

What this tells you: every task and every event in order.

One line per task shows its prompt, what happened in it, and how many events it holds. Filter pills narrow to Prompts, Corrections, Failures, Commits, Decisions, Agents or Context loss. Search covers prompts, files and commands.

Open a task for its events, and open an event for every recorded field: when and where, who, what, why, result and cost. Context loss events show as a visible break in the trace. Times are UTC.

### Paths

What this tells you: the distinct paths tasks took, and how each path ended.

A task starts at your prompt and ends at the next one. **Key steps** compares changing, testing and committing only, so `Change, Test, Commit` is the clean path. **Detailed** compares every step instead, leaving out stage changes and back-to-back repeats.

Each row quotes a task that took the path, counts how many took it, shows mean time, and counts **Went round again** (tasks that tested again). Each task ends one of four ways: corrected, left failing, committed, or no signal. Rows with fewer than 10 tasks show "too few to judge". Open a row to link straight to its tasks.

### Helpers

What this tells you: what subagents ran, what they cost, and what they returned.

Lists each helper agent run with its task, type, model, span, call count, output tokens, new input tokens and cache read tokens. Top counts show total runs, agent output tokens, share of all output, summed time and the heaviest agent type. Open a run to jump to its events.

## Diagnostics

What this tells you: why failures repeat, every finding and its proof, which files give trouble, and whether work followed your rules. (Formerly called **Problems**; links under `#problems/` continue to work.)

### Causes and fixes

What this tells you: each repeated failure mode, a short chain explaining why, and ranked fixes you can try.

Pick a failure mode on the left rail to see what happened, sample events, and a five-step why chain (what broke, direct cause, root cause, why it repeats, what would stop it). Writing the chain uses a rule template and costs 0 tokens.

Fixes are ranked most reliable first:

1. **Tool or hook**: always runs, no model call.
2. **Guard**: strict live check that stops the step; off until you switch it on.
3. **A `CLAUDE.md` line**: works only when Claude remembers it.

You can accept, edit or reject a fix with `tracemill fix`. Rejecting is recorded so Tracemill stops suggesting it. Nothing is written to `CLAUDE.md` or skills until you approve.

When a `CLAUDE.md` line is drafted automatically:

| Drafted when | What it says |
|---|---|
| A command fails 3 times or more | Names the command |
| You corrected Claude with a lasting wish ("never", "don't", "instead") | Your own words, to edit into a rule |
| A file is read 5 times or more across 2 sessions, and never edited | Names the file |
| A step keeps failing, a task costs much with nothing to show, or a stage is skipped | Says when to stop and check |
| Off track or Rough handoff in 2 tasks or more | Says to stop and re-plan, fix code before the test, or check state after a handoff |

Once a rule drafted from a finding is applied, the page compares how often that finding turned up before and since, per 100 tasks, when both sides have at least 10 tasks. Other things change too, so read it as a hint.

### All findings

What this tells you: every finding detected by a rule, with the recorded events behind it.

Each row names the session, time, prompt, tool, command and why it was flagged. Use the category buttons to filter by one kind.

| Finding | Meaning |
|---|---|
| Idle wait | A long gap between two steps with nothing running. |
| User wait | A long gap before you answered a question. |
| Loop | The same step run three or more times in one task, with at least two failures. |
| Rework | A stage entered more than once in a run, such as back to Plan+build from Test loop. |
| High cost | A step or agent run over the token or time limit. |
| Off track | A test changed right after it failed, with no code change first; or 25 tool calls with no edit, commit or passing test. |
| Rough handoff | A failed step, a correction, or files read again within 5 tool calls of a compaction or an agent's answer. |
| Stage deviation | A stage skipped, or a move back that is not on your allowed list. |
| Context break | A compaction, handoff or restart. |
| Permission denial | A tool call refused before it ran. |
| Hook block | A configured hook stopped a call before it ran. |
| Tool error | A tool ran and returned an error. |

Click any row to open **Why is this here?**, which shows what it is, how it was computed, and the events behind it.

### Files

What this tells you: which files show up in trouble most often per touch.

Switch between **All history** and **Last 30 days**. Files are ranked by trouble events per touch, built from six signals: loops, reworked edits, failed tests, tool errors, your corrections naming the file, and reverts.

Each signal counts equally for now. A file with fewer than 3 sessions or 5 touches is marked **Low confidence** and shown without a rank. Click any number to open the events behind it. Files reads paths from tool events; it never reads your source code.

### Rules

What this tells you: whether work followed your own rules, and the status of live guards.

Three rules are built in: test before commit, read a file before editing it, and stop after two failures. Each shows how often it held and which tasks broke it. Switch them off or add your own under `rules` in `~/.claude/pipeline/process-config.json`.

While you work, a notice appears when a step fails twice running or keeps going round. Only you see it: nothing is sent to the model, so it costs 0 tokens. Set `"warnings": false` to turn it off.

The **Guards** section lists planned live checks. The ones that work today are in [Guards](#guards-rules-tried-on-past-sessions), from the terminal.

## Compare

What this tells you: which setup did better by type of work, how two runs differ by stage, and where calls, tokens and time went.

### Setups

What this tells you: how two models, harnesses, branches, saved groups or runs compare on the same kinds of work.

Choose what to compare and optionally narrow it with **Only**. Each kind of work (bugfix, feature, refactor, test, docs, ops, design, research, general) gets a row per side: tasks, finished count, finish rate, loops, rework and detours per task, and steps to finish.

A detour is a loop or a return to a stage, counted once when a task has both. A side with fewer than 5 tasks in a type shows "too few". Click a side to see its tasks and why each got its type.

- A task counts as finished when it ended with a commit or a passing test run after its last failure, and you did not correct it.
- The type comes from fixed word and file rules, not a model, so read the reasons before trusting a row.
- Imported logs carry no git branch.

Command line:

```
npx tracemill@beta compare <case> --by model [--sides a,b] [--only branch=main] [--format md|csv|json]
```

### Runs

What this tells you: side-by-side active time (from your request to the next one, long pauses left out), output tokens, loops and rework by stage for two runs.

Pick side A and side B from the same project or compare two projects. Each pair shows A over B, with a shorter bar for lower cost or loops. Open **Exact figures** for the full table.

Command line:

```
npx tracemill@beta view <case> --compare <case2>
```

### Cost

What this tells you: where calls, tokens and time went across the chosen sessions.

View one breakdown at a time: **By activity**, **By stage**, **By agent type**, or **By model**, ordered longest first. In **By model**, events without a recorded model name are hidden when a named model exists (with a count note below the table), or labelled **Not recorded** when they have real time/output or no model names were recorded.

## Gaps: repeated mistakes and repeated work

`gaps <case>` reads the logs you already have and lists three things: mistakes that came back in several tasks, sequences of steps you repeat, and steps that show up more with failed tasks than with finished ones. It uses no model. The last list shows what happens together, not what causes it. The contrast needs at least 10 failed and 10 finished tasks. `--json` prints everything.

A failed step is named by its one-word reason where the logs have it (for example "the file was not read first"), and the likely gap is named to match.

## Guards: rules tried on past sessions

`guards <case>` proposes a few guard rules from the mistakes in your logs, such as reading a file before editing it. Each one is tried on your past sessions first: how often it would have stepped in on a step that then failed, and how often on a step that worked. For a habit, such as running tests before a commit, it says how often it would have asked, and leaves the choice to you.

Every rule is off until you switch it on, and a change counts from the next session:

- `guards <case> --watch <id>` counts what the rule would have done in real sessions and changes nothing.
- `guards <case> --on <id>` lets it act: a refusal with the reason, a question to you, or a hint after the step. A rule that refuses steps can only be switched on when its past or watched numbers earned it.
- `guards <case> --off <id>` stops it. Its record is kept.

A question needs someone to answer it: with nobody at the screen, the step does not run. If a rule breaks, the step goes through.

After a resume or a reload the rules start with an empty memory, so a file may have to be read once more. A command inside `bash -c "..."` is not seen. Past sessions are read from logs that hold only the first command of a chain, while a live rule sees every part, so the two counts can differ.

`undo` lists every rule line and guard you installed, and `undo <id>` takes the latest one of that name back. If nothing else changed since, the file is byte for byte what it was; if you edited it, only that change goes and the rest stays. The list is in `~/.claude/pipeline/installs.jsonl`.

When it is not certain what is yours and what is ours (the same line was there before, a file or the list was edited by hand or damaged), it changes nothing and says why. Rules installed before this list existed are taken out by hand.

Rules are kept in `~/.claude/pipeline/guards/<case>.json`, which the agent could also edit: they help it work, they are not a security barrier. `--json` prints the rules and their numbers.

## Compare two harnesses

`lab` runs the same tasks with one harness and with another, several times, and keeps every result. It reports each harness's finished share with its range, and the lift of each harness over the first one. Both harnesses must use the same model. The plan is one JSON file; paths in it are relative to the plan's folder.

```json
{
  "v": 1, "name": "bugfix-lab", "seed": 7, "repeats": 3, "timeoutMs": 600000, "checkTimeoutMs": 60000,
  "tasks": [
    { "id": "fix-parse", "set": "check", "dir": "tasks/fix-parse", "prompt": "Make the tests pass.", "check": ["bun", "test"], "protect": ["test/parse.test.ts"] }
  ],
  "harnesses": [
    { "id": "bare", "model": "my-model", "command": ["my-agent", "--model", "my-model", "{prompt}"], "env": {} },
    { "id": "with-rules", "model": "my-model", "command": ["my-agent", "--model", "my-model", "--rules", "rules.md", "{prompt}"], "env": {} }
  ]
}
```

- Each run copies `dir` to a new folder, runs the agent there, puts the `protect` files back, then runs `check`. Exit 0 is passed.
- `lab run plan.json --minutes 60` runs until the time is up or all runs are done. Start it again to continue: finished runs are not repeated.
- `lab report plan.json` prints the result. Runs are kept in `bugfix-lab.runs.jsonl` next to the plan. Under 20 tasks it gives numbers but no verdict.
- Changing a task or a harness in the plan starts its runs again. Older runs stay in the file and are left out of the report.
- Tasks with `"set": "sealed"` are for one final check. They run only with `lab run --sealed`, and their result shows only with `lab report --open-sealed`. Look once, at the end: results you tune against stop being a fair test.

A run that changes its task folder or the list of runs does not count, and the lab stops.

That catches changes, not reading: the agent's command runs with your own rights, so it could look up a protected test or a sealed task by its full path, and it can change anything you can. For results you publish, run the lab in a container that holds nothing else. Use a throwaway machine or a container for a plan you did not write.

## Prove a guard

`prove <case> <guard> --plan <plan.json>` tests whether a guard helps, with the same tasks run with it and without it.

1. Write a lab plan with one harness: the command that starts Claude Code with Tracemill in it. Give it tasks with `"set": "check"` that you did not use to find the guard. The first test of a project needs at least 8.
2. `prove demo read-before-edit --plan plan.json` writes a second plan next to it: your setup, and your setup with the guard. Run that one with `lab run`.
3. Run `prove` again with the new plan. It counts the tasks only one side passed and says "Proven" or "Not proven".

- Every test of a project makes the next one stricter, so trying many guards does not let a useless one through by luck. A verdict is final for that exact rule; a rule that changed has to be tested again.
- `prove` gives no result before every run is finished.
- Do not change the plan `prove` wrote. A changed plan gives no result, and once a plan has results, a second one for the same guard is refused. Tasks picked after a look at the results prove nothing.
- Two tasks with the same files and the same request or check are one task, and are refused.
- A run that breaks three times with the guard counts against the guard. A task that keeps breaking without the guard is left out. If too few tasks are left, no test is spent and you can make a new plan.
- `prove` cannot see everything: near copies of one task, or a record that was deleted (the runs, the plans or the verdicts), may not be found.
- A guard that was tested and not proven cannot be switched on, only watched. You can still switch on an untested one; `guards` then says there is no proof yet.
- A guard that asks you (such as running tests before a commit) cannot be tested: nobody is there to answer.
- In these runs Tracemill loads only the guard under test and adds nothing to your own logs.
- "Proven" means it helped on those tasks with that model. It says nothing about other work.

The record is `~/.claude/pipeline/proofs/<case>.jsonl`.

## Settings

What this tells you: which AI check judge is active, your thresholds, what is recorded and sent, and where your trajectory database lives.

Every Settings page is read-only. To change a value, copy the shown command (`tracemill config <key> <value>` in a terminal, or `/tracemill <key> <value>` inside Claude Code). See [configuration.md](configuration.md) for every key.

### AI check judge

Shows the judge in use: **Your Claude** (Haiku, headless `claude -p`; off until you say yes), **Your agy CLI** (Gemini Hydrogen, headless `agy -p`), a **Local open model** (Ollama or LM Studio, offered when found and never switched silently), a **Hosted decision judge** (including one-line `gemini` and `deepseek` presets), or **Your own endpoint**.

Each row shows its licence, where it runs, rough cost, and tested result on 30 steps you marked (`npx tracemill@beta judge mark`, then `judge test`). Hosted judges and your own endpoint are opt-in and only run from a terminal with `--confirm-send-data`. API keys come from a named environment variable and are never stored.

### Thresholds

Shows each threshold used to raise findings, its current value, its default, and the command to change or reset it.

### Privacy and data

Summarises what is recorded, what is not recorded, where logs live, and what can leave your machine. Shows the commands to export data or delete one project with `tracemill forget <case> --yes`. See [privacy.md](privacy.md) for the full list.

### Agent access and trajectories

Shows where the local trajectory database lives (`~/.claude/pipeline/trajectories.db`), its size, what it holds, and whether 0.8.0 logs were imported with a backup taken first.

Read-only queries you can run from a terminal or script:

```
npx tracemill@beta query score --scope project --limit 5
npx tracemill@beta query failures --project demo-shop --limit 10
npx tracemill@beta query hotspots --project demo-shop --window 30d
npx tracemill@beta query steps --session demo-1 --limit 10 --json
```

Example text output from `query hotspots`:

```
hotspots: 2 shown of 2
  1. src/cart/total.ts  score 0.50  6 touches  3 trouble
  2. src/server/api.ts  score 0.25  4 touches  1 trouble
```

An MCP server giving coding agents the same four read-only queries (`claude mcp add tracemill -- tracemill mcp`) is planned for wave 2.

## Filters, Sessions and saved groups

What this tells you: how to narrow any report tab (except Compare) to the exact work you care about.

On the section line, **Filters** opens a pop-over to narrow by stage, by kind of problem (tasks with a correction, a failure, a tool error or a blocked step) and by period. **Clear all** shows everything again. The score is always for the whole project.

**Sessions** lists a project's sessions by git branch or day. Tick the ones that made up a piece of work and choose **Show as one process**. **Save as group** stores the selection in your browser only, so Compare can set a group or branch against another. Press **Escape** to close any pop-over or menu.

## Stages

On first use Tracemill asks once whether it may read your instruction files to learn how you name your stages. Stages then come from, in order:

1. `stages` in your config: your own stage file, or commands that start a stage.
2. A SoftDev `PROJECT_MANIFEST.md`.
3. Otherwise they are inferred from what happened: **Explore**, **Plan**, **Build**, **Test**, **Fix** and **Ship**.

Inferred stages are a guess. They work on logs you already have, and they never raise rework or stage deviation flags.

## First run

When a project has no recorded events yet, the page explains what to do next: start a Claude Code session in the project folder, work as usual, and refresh after your first session.

To look around right away, the page lists three commands:

```
npx tracemill@beta demo                          # made-up data
npx tracemill@beta backfill .                    # past sessions on this machine
npx tracemill@beta import <file> --case <name>   # log from another tool
```

## A review routine

1. After updating from 0.8.0, run `npx tracemill@beta migrate` once so logs are backed up and the trajectory database is built.
2. Work normally for a few days.
3. Open the report. Read the **Overview** headline and **Needs attention**.
4. Open **Diagnostics → Causes and fixes**. Check the events behind each finding and accept, edit or reject the fixes.
5. A week later, check **Score** and **Compare** to see if the change helped.

To bring in history from before you installed:

```
npx tracemill@beta backfill --recent 30          # projects used in the last 30 days, at most 10
npx tracemill@beta backfill <projectFolder>      # one project
```

Logs from another harness come in through one format, described in [import-format.md](import-format.md):

```
npx tracemill@beta import <file> --case <name>
```

## Reading the page in detail

This section explains the statistical and graph terms used under the hood and in **For nerds and LLMs** on the Method page:

- **Reference curve**: maps each raw measurement to 0–100 on a fixed scale of shipped anchor points (p10, p50, p90 percentiles). The grade always uses this scale. Your own history only feeds "vs your usual", which needs 20 finished tasks.
- **Percentile**: the value below which a given share of your past tasks fall (for example, p50 is your median).
- **Wilson 95% lower bound**: a conservative lower bound on a rule's pass rate. A rule scoring 29/30 right has a Wilson 95% lower bound of 83%.
- **Precision**: among items a rule or judge flagged, the share that were actually right on your 30 hand-checked samples.
- **Full state graph**: the third toggle on Work → Flow. It shows every observed state-space node and transition, including helper-agent handoffs.
