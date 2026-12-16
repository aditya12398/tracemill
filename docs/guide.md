# Guide

Each tab answers one question. Examples use the demo data: three sessions of a made-up app.

## Sessions

A project's sessions are on one page. With two or more, the **Sessions** control lists them by git branch or day. Tick the ones that made up a piece of work and choose **Show as one process**: every tab except Compare then shows only those. **Save as group** keeps the selection under a name, in your browser only, and Compare can set a group or a branch against another.

## Stages

On first use Tracemill asks once whether it may read your instruction files to learn how you work. Stages then come from, in order:

1. `stages` in your config: your own stage file, or commands that start a stage.
2. A SoftDev `PROJECT_MANIFEST.md`.
3. Otherwise they are inferred from what happened: **Explore** (reading and searching before any change), **Plan** (questions, plan mode, plan files), **Build** (edits), **Test** (test runs and browser checks), **Fix** (edits while tests fail) and **Ship** (commits and pushes).

Inferred stages are a guess. They work on logs you already have, and they never raise rework or stage deviation flags.

## Graph: where does the work go?

Boxes are steps such as Read code, Edit code and Run tests. Lines show what followed what. Width is how often, colour is how long the hop took, and a red box mostly fails. The layout adjusts to the window.

Look for:

- A thick loop between Edit code and Run tests: a fix and retry cycle.
- A red Run tests box: tests fail more than they pass.
- A thick line into Friction: permission denials and tool errors are costing hops.

## Variants: which paths do tasks take?

Each task is a path through the steps. Variants groups identical paths with a count and mean time. `Read, Edit, Run tests, Commit` is the clean path. Six rounds of `Edit, Run tests` before the commit is rework. "Show this path on the graph" draws the selected path.

## Flags: what wastes time?

| Flag | Meaning |
|---|---|
| Idle wait | A long gap between two steps with nothing running. |
| User wait | A long gap before you answered a question. |
| Loop | The same step run three or more times in one task, with at least two failures. |
| Rework | A stage entered more than once in a run, such as back to Plan+build from Test loop. |
| High cost | A step or agent run over the token or time limit. |
| Stage deviation | A stage skipped, or a move back that is not on your allowed list. |
| Context break | A compaction, handoff or restart. |

Each flag links to the events behind it. In the demo, the largest flags are gaps of an hour or more before a stage change. The headline total is flagged time: it includes user waits and counts overlapping time once.

## Agent runs: what do agents cost?

Each subagent run with its task, type, model, span, calls and tokens, on one timeline. Use it to see how much output comes from agents and which type is heaviest.

## Compare: did the change help?

Pick two runs, from one project or two, and compare time, output tokens, loops, agent runs and rework by stage. In the demo, the second run cut Plan+build from 6m 21s to 3m 50s and loops from 5 to 0.

To compare two projects, build with `--compare`:

```
bun cli/main.ts view <case> --compare <case2>
```

## Proposals: what should change?

Each repeated pattern gets a drafted guardrail line and the measurement behind it. Edit it, dismiss it, or approve it. Nothing is written to `CLAUDE.md` or skills until you approve.

## A review routine

1. Work normally for a few days.
2. Open the viewer. Sort Flags by time and read the top five.
3. Open each flag's events. Decide if it is a real problem or how that task goes.
4. Approve proposals for the real ones.
5. A week later, use Compare to check the new run against the old one.

To see history from before you installed, import old transcripts:

```
bun cli/main.ts backfill <projectFolder>
```
