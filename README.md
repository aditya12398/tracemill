# Tracemill

![Tracemill process graph: a folded directly-follows graph with failure hotspots, edge width by frequency and colour by average duration](https://raw.githubusercontent.com/ytann/tracemill/main/docs/graph.png)

A Claude Code mod that records how your sessions actually run and shows it back as a process graph.

- **Event log.** Every session appends facts (tool, command head, file paths, outcome, tokens, timing, agent) to `~/.claude/pipeline/events/<project>/<session>.jsonl`. No file contents and no command output are stored. Intents are cut to 200 characters. A write failure warns once and never blocks a tool call.
- **Process viewer.** One self-contained HTML file: a clickable directly-follows graph that folds and re-orders itself to fit the window, variants, findings (loops, rework, idle waits, high cost, stage deviations), agent runs, run-to-run comparison and guardrail proposals. Nothing is written to your `CLAUDE.md` or skills without your approval.
- **Pipeline pane.** For projects that keep a SoftDev `PROJECT_MANIFEST.md`: a status line and `/pipeline [folder]`, an animated flowchart of the current stage.

## Install

One command (needs Node 18+ and Claude Code):

```
npx tracemill
```

Update with `npx tracemill@latest update`. Remove with `npx tracemill uninstall` (your logs stay).

Or from the GitHub marketplace, inside Claude Code (2.1.275 or later):

```
/plugin install pipeline --marketplace ytann/tracemill
```

From a shell:

```
claude plugin install pipeline --marketplace ytann/tracemill
```

The viewer needs [bun](https://bun.sh). Recording and the pane do not.

## Use

| Command | What it does |
|---|---|
| `/process-view` | Builds the viewer for the current project folder and opens it in your browser. `/process-view <case>` picks another project. |
| `/pipeline [folder]` | Opens the pipeline flowchart pane. |

Outside a session, from the plugin folder:

```
bun cli/main.ts backfill <projectFolder>       # import past Claude Code transcripts as events
bun cli/main.ts view <case> [--compare <case2>] # write the viewer HTML
bun cli/main.ts flags <case>                   # list findings
bun cli/main.ts proposals <case>               # list guardrail proposals
bun cli/main.ts compare <caseA> <caseB>        # compare two cases
```

The viewer file lands in `~/.claude/pipeline/viewer/<case>.html`.

## Privacy

Everything stays on your machine. The log folder is outside your repositories. The viewer renders prompt text as text, never as HTML. See `hooks/process/` for exactly what is captured.

## Develop

```
bun test cli                  # viewer and CLI tests
claude plugin test .          # mod tests
claude --plugin-dir .         # run the mod from this folder
```

Status: a working draft. Windows is untested.

## Licence

MIT, see `LICENSE`.
