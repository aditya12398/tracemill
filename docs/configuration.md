# Configuration

Optional. Create `~/.claude/pipeline/process-config.json` with only the keys you want to change.

```json
{
  "viewer": { "autoBuild": true, "openOnStart": false },
  "thresholds": { "idleMs": 600000, "awayMs": 3600000, "loopCount": 3, "loopFailures": 2, "costTokens": 50000, "costMs": 900000, "too_few": 5, "stallCalls": 25 },
  "judge": { "kind": "claude" },
  "allowedSkips": ["Beta", "Release"],
  "allowedLoops": [["Test loop", "Approvals"]],
  "stages": {
    "detect": "done",
    "tracker": { "file": "PLAN.md", "prefix": "Phase:", "names": ["Design", "Code"] },
    "commands": { "code-review": "Review" }
  }
}
```

| Key | Default | Effect |
|---|---|---|
| `viewer.autoBuild` | `true` | Rebuild the viewer at session start and end. `false` builds only with `/process-view`. |
| `viewer.openOnStart` | `false` | Also open the viewer in the browser at session start. |
| `thresholds.idleMs` | 10 min | Gap that counts as an idle or user wait. |
| `thresholds.awayMs` | 1 hour | A longer gap means you had left, and is not counted as a wait. |
| `thresholds.loopCount` | 3 | Runs of the same step in one task before it can be a loop. |
| `thresholds.loopFailures` | 2 | How many of those runs must fail. `0` counts every repeat. |
| `thresholds.costTokens` | 50,000 | Token limit for a high-cost flag. |
| `thresholds.costMs` | 15 min | Time limit for a high-cost flag. |
| `thresholds.too_few` | 5 | Fewer tasks than this shows as "too few" in comparisons. |
| `thresholds.stallCalls` | 25 | Tool calls with no edit, commit or passing test before an Off track flag. |
| `stageOrder` | SoftDev stages | Expected order of stages. |
| `allowedSkips` | Beta, Release | Stages that may be skipped without a flag. |
| `allowedLoops` | Test loop → Approvals | Moves back that are not deviations. |
| `stages` | asked once | How stages are named. Delete the key to be asked again. |
| `stages.tracker` | none | A file in your project; the last line starting with `prefix` names the current stage. |
| `stages.commands` | none | Command or skill name to the stage it starts, used when stages are inferred. |
| `rules.off` | none | Built-in checks to switch off: `test-before-commit`, `read-before-edit`, `stop-after-two-failures`. |
| `rules.custom` | none | Your own checks, such as `{ "name": "Look before commit", "before": "Commit", "needs": "Read code" }`. `before` and `needs` are step groups. |
| `warnings` | true | A notice on screen when a step of the current task keeps failing. |
| `mapping` | built in | Rules that turn tool calls into named steps such as "Run tests". |

A key with the wrong type falls back to its default.

## Commands

| Command | What it does |
|---|---|
| `/process-view` | Build the viewer for the current project and open it. |
| `/process-view <project>` | Same, for another project. |

A session is filed under the name of the folder it started in, or of the project a `PROJECT_MANIFEST.md` edit moved it to. The viewer and `/process-view` use the same name.

## CLI

Run from the plugin folder (`~/.claude/pipeline-plugin` after `npx tracemill`).

```
bun cli/main.ts view <case> [--compare <case2>]   # write the viewer and <case>.md
bun cli/main.ts demo                              # the same from made-up data
bun cli/main.ts flags <case>                      # list findings
bun cli/main.ts proposals <case>                  # list proposals
bun cli/main.ts proposals applied <id> --on <date> # record one you applied by hand
bun cli/main.ts export <case> --format xes|csv    # for process-mining tools; --with-text adds prompts and commands
bun cli/main.ts compare <caseA> <caseB>           # compare two cases
bun cli/main.ts compare <case> --by model         # by problem type; also harness, branch, run
bun cli/main.ts import <file> --case <name>       # a log from another harness
bun cli/main.ts backfill <projectFolder>          # import past transcripts
bun cli/main.ts query score [--scope session|project|week] [--project P] [--session S] [--limit N] [--json]   # scores
bun cli/main.ts query failures [--project P] [--session S] [--file F] [--mode M] [--limit N] [--json]         # failure modes
bun cli/main.ts query hotspots [--project P] [--file F] [--window all|30d] [--limit N] [--json]               # trouble files
bun cli/main.ts query steps [--project P] [--session S] [--file F] [--mode M] [--limit N] [--json]            # steps, newest first
```

Query commands are read-only and run in their own process; they never change a setting or touch a session. Each row carries the log file and offset it came from. The first query builds the database from your logs; `--refresh` reads new log lines first.

## Settings commands

Some settings can be changed with a command instead of by hand. In a terminal: `bun <plugin folder>/cli/main.ts config <key> <value>`. In Claude Code: `/tracemill <key> <value>`. `config` alone lists every key; `config <key>` shows one. Only the keys below are writable; everything else stays hand-edited. Other keys in the file are kept, and the previous file is kept as `process-config.json.bak`.

| Key | Value |
|---|---|
| `judge` | `claude`, `local [--model NAME]`, `hosted <https address> --key-env NAME`, `endpoint <address> [--key-env NAME] [--model NAME]` |
| `judge.url` | `https://...`, or `http://` for localhost only |
| `judge.keyEnv` | name of an environment variable |
| `judge.model` | letters, digits and `. _ : / -` |
| `judge.budgetTokens` | whole number 0 to 10000000 |
| `thresholds.idleMs`, `thresholds.awayMs`, `thresholds.costMs` | whole number 1000 to 864000000 |
| `thresholds.loopCount`, `thresholds.too_few` | whole number 1 to 1000 |
| `thresholds.loopFailures` | whole number 0 to 1000 |
| `thresholds.costTokens` | whole number 1 to 1000000000 |
| `thresholds.stallCalls` | whole number 1 to 10000 |
| `viewer.autoBuild`, `viewer.openOnStart` | `true` or `false` |

Three settings send data off this machine: `judge hosted`, `judge endpoint` and a `judge.url` that is not localhost. They print what is sent and where, and are applied only in a terminal with `--confirm-send-data`. `/tracemill` never applies them; it answers with the terminal command.

Keys are never stored. Put the key in an environment variable (for example `TRACEMILL_JUDGE_KEY`) and give its name with `--key-env`. The name must be capitals, digits and `_`, and start with a capital letter.
