# Configuration

Optional. Create `~/.claude/pipeline/process-config.json` with only the keys you want to change.

```json
{
  "viewer": { "autoBuild": true, "openOnStart": false },
  "thresholds": { "idleMs": 600000, "awayMs": 3600000, "loopCount": 3, "loopFailures": 2, "costTokens": 50000, "costMs": 900000, "too_few": 5, "stallCalls": 25 },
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
| `/pipeline [folder]` | Animated flowchart of the current stage, for projects with a SoftDev `PROJECT_MANIFEST.md`. |

A session is filed under the name of the folder it started in, or of the project `/pipeline` or a `PROJECT_MANIFEST.md` edit moved it to. The viewer and `/process-view` use the same name.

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
```
