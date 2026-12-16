# Tracemill

See how your Claude Code sessions actually run, and where they waste time.

![Tracemill process graph: a folded directly-follows graph with failure hotspots, edge width by frequency and colour by average duration](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/graph.png)

Tracemill is a Claude Code plugin. It records every session as a small event log, then draws it as a process graph: which steps follow which, how often, how long they take, and where they fail. It finds the loops, the long waits and the expensive agent runs, and proposes guardrails you can approve.

The screenshots on this page use synthetic demo data, not a real project.

## Install once, then forget it

```
npx tracemill
```

Needs Node 18+ and Claude Code. Start a new Claude Code session afterwards. That is the whole setup.

- **Recording is automatic.** Every session in every project is logged. You type nothing.
- **The viewer builds itself.** At the start and end of each session Tracemill rebuilds `~/.claude/pipeline/viewer/<project>.html`. Keep it bookmarked and refresh the tab.
- **To open it now,** type `/process-view` in a session. That is the only command you will ever need.

The viewer needs [bun](https://bun.sh). Recording does not.

Other ways to install, update and remove:

```
npx tracemill@latest update        # update
npx tracemill uninstall            # remove (your logs stay)
/plugin install pipeline --marketplace ytann/tracemill    # from inside Claude Code
```

## What you can learn from it

Each tab answers a different question. The examples below come from the demo data: three sessions of a made-up app.

### Where does the work actually go? (Graph)

![The Graph tab](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/graph.png)

Boxes are steps (Read code, Edit code, Run tests, Spawn agent). Lines show what followed what. Line width is how often, line colour is how long the hop took, and a red box is a step that mostly fails. Long chains fold into one box and the layout re-orders itself to fit your window.

What to look for: a thick loop between *Edit code* and *Run tests* is a fix-and-retry cycle. A red *Run tests* box means tests fail more than they pass. A *Friction* box shows permission denials and tool errors, so a thick line into it means they are costing you hops.

### Which paths do my tasks take? (Variants)

![The Variants tab](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/variants.png)

Every task is a path through the steps. Variants groups identical paths and shows how many tasks took each and the mean time. A task that went `Read, Edit, Run tests, Commit` is the happy path. A task with six `Edit, Run tests` rounds before the commit is rework. Click "Show this path on the graph" to see it drawn.

### What is wasting time? (Flags)

![The Flags tab](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/flags.png)

Tracemill flags what it can measure:

| Flag | Meaning |
|---|---|
| Idle wait | a long gap between two steps with nothing running |
| User wait | a long gap before you answered a question |
| Loop | the same step repeated past a threshold |
| Rework | a stage entered more than once in a run, for example back to Plan+build from Test loop |
| High cost | a step or agent run over the token or time limit |
| Stage deviation | a stage skipped, or a move backwards that is not on your allowed list |
| Context break | the model lost context: a compaction, handoff or restart |

In the demo, 83 findings add up to about 7 hours of avoidable time, and the biggest are 1-hour gaps between a tool call and the next stage. Every flag links to the exact events behind it.

### What do my agents cost? (Agent runs)

![The Agent runs tab](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/agents.png)

Each subagent run with its task, type, model, span, calls and token use, on a shared timeline. You see how much of your output comes from agents, which agent type is the heaviest, and whether the verifier costs more than the implementer.

### Did the change help? (Compare)

![The Compare tab](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/compare.png)

Pick two runs, from the same project or two projects, and see time, output tokens, loops, agent runs and rework per stage. In the demo, a tighter second run cut Plan+build from 6m 21s to 3m 50s, loops from 16 to 9 and rework rounds to 0. This is how you check that a rule you added actually changed behaviour.

Build a two-case viewer with `bun cli/main.ts view <case> --compare <case2>`.

### What should I change? (Proposals)

![The Proposals tab](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/proposals.png)

For each pattern Tracemill drafts one guardrail line, for example "After two failed runs of Edit code, stop and report the failure before a third attempt", with the measurement behind it. You can edit the text, dismiss it, or approve it. Nothing is written to your `CLAUDE.md` or skills until you approve.

## A typical loop

1. Work as normal for a few days. Tracemill records quietly.
2. Open the viewer. Start at Flags, sorted by time, and read the top five.
3. Open a flag's events. Decide whether it is a real problem or just how that task goes.
4. Approve a proposal for the real ones.
5. A week later, use Compare to check the run after the rule against the run before it.

## Import your past sessions

Logs start the day you install. To see history, import old Claude Code transcripts from the plugin folder:

```
bun cli/main.ts backfill <projectFolder>
```

## Configuration

Optional. Create `~/.claude/pipeline/process-config.json` with only the keys you want to change:

```json
{
  "viewer": { "autoBuild": true, "openOnStart": false },
  "thresholds": { "idleMs": 600000, "loopCount": 3, "costTokens": 50000, "costMs": 900000 },
  "allowedSkips": ["Beta", "Release"],
  "allowedLoops": [["Test loop", "Approvals"]]
}
```

| Key | Default | Effect |
|---|---|---|
| `viewer.autoBuild` | `true` | rebuild the viewer file at session start and end. Set `false` to build only with `/process-view` |
| `viewer.openOnStart` | `false` | also open the viewer in your browser at session start |
| `thresholds.idleMs` | 10 min | gap that counts as an idle or user wait |
| `thresholds.loopCount` | 3 | repeats before a loop is flagged |
| `thresholds.costTokens`, `costMs` | 50k, 15 min | limits for a high-cost flag |
| `mapping` | built in | rules that turn raw tool calls into named steps such as "Run tests" |

## Commands

| Command | What it does |
|---|---|
| `/process-view` | Builds the viewer for the current project and opens it. `/process-view <project>` picks another one. |
| `/pipeline [folder]` | Opens an animated flowchart of the current stage, for projects with a SoftDev `PROJECT_MANIFEST.md`. |

From a shell, inside the plugin folder (`~/.claude/pipeline-plugin` after `npx tracemill`):

```
bun cli/main.ts view <case> [--compare <case2>]   # write the viewer HTML
bun cli/main.ts flags <case>                      # list findings
bun cli/main.ts proposals <case>                  # list guardrail proposals
bun cli/main.ts compare <caseA> <caseB>           # compare two cases
```

## Privacy

Everything stays on your machine. Nothing is sent anywhere.

The log holds facts about each step: the tool name, the first word of a shell command (`pytest`, `git`), file paths, outcome, token counts, timing and agent. It does not hold file contents or command output. Prompt text is cut to 200 characters, and the viewer shows it as text, never as HTML. Logs live in `~/.claude/pipeline/events/<project>/`, outside your repositories. See `hooks/process/` for exactly what is captured.

## Questions

**Does it slow Claude Code down?** Recording is a small append per step. A write failure warns once and never blocks a tool call. The viewer build takes about a second for a normal project and under three seconds for 200,000 events.

**Do I need to run anything after each session?** No. With `autoBuild` on, the viewer file is already current.

**Why does the viewer need bun?** The page is bundled when you build it. If bun is missing, recording still works and `/process-view` tells you how to install it.

**Can I delete my data?** Delete `~/.claude/pipeline/events/<project>/`. Nothing else holds it.

## Develop

```
bun test cli                  # viewer and CLI tests
claude plugin test .          # plugin tests
claude --plugin-dir .         # run the plugin from this folder
```

Status: a working draft. Windows is untested.

## Licence

MIT, see `LICENSE`.
