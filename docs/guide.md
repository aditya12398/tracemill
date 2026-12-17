# Guide

Each tab answers one question. To follow along, build the demo (four sessions of a made-up shop) with `bun cli/main.ts demo`.

## Overview: what happened, and what next?

The page opens here: one sentence, the numbers behind it, time by stage, what needs attention, what to do next, and the path each session took. Underlined numbers and each item lead to the detail.

**Copy for an LLM** and **Download .md** give the report as text. Paste it into a model and ask where work was done twice, what you had to correct, or what rule would have prevented it. It includes your prompt text and file names.

## Filters

**Filters** narrows every tab except Compare: by stage, actor or outcome, or to the tasks that had a correction, a failure, a commit, an agent and so on. Each active filter shows as a chip; click it to remove it. **Reset all** clears them.

The **Dark** / **Light** switch is in the header. Until you use it, the page follows your system.

## Sessions

A project's sessions are on one page. With two or more, the **Sessions** control lists them by git branch or day. Tick the ones that made up a piece of work and choose **Show as one process**: every tab except Compare then shows only those. **Save as group** keeps the selection under a name, in your browser only, and Compare can set a group or a branch against another.

## Stages

On first use Tracemill asks once whether it may read your instruction files to learn how you work. Stages then come from, in order:

1. `stages` in your config: your own stage file, or commands that start a stage.
2. A SoftDev `PROJECT_MANIFEST.md`.
3. Otherwise they are inferred from what happened: **Explore** (reading and searching before any change), **Plan** (questions, plan mode, plan files), **Build** (edits), **Test** (test runs and browser checks), **Fix** (edits while tests fail) and **Ship** (commits and pushes).

Inferred stages are a guess. They work on logs you already have, and they never raise rework or stage deviation flags.

## Graph: where does the work go?

Boxes are steps such as Read code, Edit code and Run tests, read from **Start** down to **End**. Solid lines go on to a later step; dashed lines go back. Width is how often, colour is the time between, `✕` counts failures and a red box mostly fails. Click a step for its numbers and events; click the background to clear. **View** changes the layout (Flow, Folded, Flat), detail and which paths are drawn.

Look for:

- A thick loop between Edit code and Run tests: a fix and retry cycle.
- A red Run tests box: tests fail more than they pass.
- A thick line into Friction: permission denials and tool errors are costing hops.

## Timeline: what happened, in order?

One line per task: its prompt, what happened in it, and how many events. Open a line for the events, open an event for its detail. Search covers prompts, commands and files. Times are UTC.

## Variants: which paths do tasks take?

Each task is a path through the steps. Variants groups matching paths with a count and mean time. It first compares key steps only, changing, testing and committing, so `Change, Test, Commit` is the clean path. "Detailed" compares every step instead, leaving out stage changes, and there "Show this path on the graph" draws the selected path. In both, back-to-back repeats, of one step or of a round such as edit then test, count once. Each row quotes a task that took the path and opens to all of them, and "Went round again" counts the tasks that tested again.

Each task also ends one of four ways, the first that applies: corrected (you put it right), left failing (a test or the last step failed), committed, or no signal. A path shows its share of each once 10 tasks have taken it.

## Flags: what wastes time?

Each finding names the session, time and prompt of the task it happened in, and lists what was done as timed steps.

| Flag | Meaning |
|---|---|
| Idle wait | A long gap between two steps with nothing running. |
| User wait | A long gap before you answered a question. |
| Loop | The same step run three or more times in one task, with at least two failures. |
| Rework | A stage entered more than once in a run, such as back to Plan+build from Test loop. |
| High cost | A step or agent run over the token or time limit. |
| Stage deviation | A stage skipped, or a move back that is not on your allowed list. |
| Context break | A compaction, handoff or restart. |

Problems come first and time away last; the buttons above the list show one kind at a time. Hover a link to see what the event was. The headline total is flagged time: it includes user waits and counts overlapping time once.

## Checks: did the work follow your rules?

Three rules are built in: test before commit, read a file before editing it, and stop after two failures. Each shows how often it held and which tasks broke it. Switch them off or add your own under `rules` in the config.

While you work, a notice appears when a step fails twice running, or keeps going round. Only you see it: nothing is sent to the model, so it costs no tokens. `"warnings": false` turns it off.

## Agent runs: what do agents cost?

Each subagent run with its task, type, model, span, calls and tokens, on one timeline. Use it to see how much output comes from agents and which type is heaviest.

## Totals: where did calls, tokens and time go?

One breakdown at a time, by activity, stage, agent type or model, longest first.

## Compare: did the change help?

Compare opens with a sentence on how B did against A, shows each total as a pair of bars, and sets the stages back to back with the difference written out. A shorter bar is better.

Pick two runs, from one project or two, and compare time, output tokens, loops, agent runs and rework by stage.

To compare two projects, build with `--compare`:

```
bun cli/main.ts view <case> --compare <case2>
```

## Proposals: what should change?

Each repeated pattern gets a drafted guardrail line and the measurement behind it. Open one, then edit it, dismiss it, or approve it. Nothing is written to `CLAUDE.md` or skills until you approve.

| Drafted when | What it says |
|---|---|
| A command fails 3 times or more | Names the command |
| You told Claude it got something wrong, with a lasting wish ("never", "don't", "instead") | Your own words, to edit into a rule. It guesses which messages are rules, so read each one |
| A file is read 5 times or more across 2 sessions, and never edited | Names the file |
| A step keeps failing, a task costs much with nothing to show, or a stage is skipped | Says when to stop and check |

Waiting is shown as a finding but drafts no rule.

Once a rule drafted from a finding is applied, the tab shows how often that finding turned up before and since, per 100 tasks, when both sides have at least 10 tasks. Other things change between the two periods too, so read it as a hint. Rules about a command, a file or your own words are not counted yet.

## A review routine

1. Work normally for a few days.
2. Open the viewer. Read **What needs attention** on the Overview.
3. Open each flag's events. Decide if it is a real problem or how that task goes.
4. Approve proposals for the real ones.
5. A week later, use Compare to check the new run against the old one.

To see history from before you installed, import old transcripts:

```
bun cli/main.ts backfill <projectFolder>
```
