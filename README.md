# Tracemill

Process mining for Claude Code. Make fewer repeated mistakes in long coding runs, and see which model or setup gets each kind of problem done.

[![npm](https://img.shields.io/npm/v/tracemill)](https://www.npmjs.com/package/tracemill)
[![License](https://img.shields.io/github/license/ytann/tracemill)](LICENSE)

**[Try the live demo](https://ytann.github.io/tracemill/)** — a made-up shop's sessions, nothing to install.

![Tracemill overview](https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/overview.png)

Tracemill logs every Claude Code session as a list of events on your machine. From that log it:

- **Cuts repeated mistakes.** Loops, stretches with no progress and rough handoffs after a compaction or an agent's answer are flagged, and become guardrails you can approve. The Overview shows whether corrections, loops and rework are going down.
- **Compares by problem type.** Models, branches, saved groups and runs side by side for bugfixes, features, refactors, tests, docs and ops. Logs from another harness can be [imported](docs/import-format.md) and compared the same way.
- **Spots work going off track.** A test changed right after it failed, or a long run of steps with no edit, commit or passing test, shows with the events behind it.

**No extra tokens.** Recording your sessions and building the graph run on your machine and never call a model. The one exception is optional: on first use Tracemill asks whether Claude Haiku may read your instruction files once, to learn what your stages are called. `/process-view` and `/pipeline` print to your screen only (Claude Code 2.1.326 or later). If you add a proposed guardrail to `CLAUDE.md`, Claude reads that line like any other.

## Install

```
npx tracemill
```

The installer offers to read your past Claude Code sessions (projects used in the last 30 days, at most 10) and builds a page from one, so there is something to look at right away. It reads them on your machine and sends nothing. Then start a new Claude Code session. The first one says that recording is on and how to open the graph. Needs Node 18+ and Claude Code. Recording works with just those. Seeing the graph also needs [bun](https://bun.sh), however you installed, because your machine builds the page. If bun is missing, `npx tracemill` asks before adding it with `npm install -g bun`.

<details>
<summary>Install from inside Claude Code instead</summary>

```
/plugin install pipeline --marketplace ytann/tracemill
```

</details>

## Update

Tracemill does not check for updates on its own. Apart from the one optional setup call above, it makes no network calls.

```
npx tracemill@latest update
```

Start a new session afterwards. Your logs and config are kept.

If you installed from the marketplace:

```
claude plugin marketplace update pipeline
claude plugin update pipeline@pipeline
```

To get these automatically, run `/plugin`, open Marketplaces, select `pipeline` and choose Enable auto-update.

## Uninstall

```
npx tracemill uninstall
```

Logs in `~/.claude/pipeline` stay until you delete them.

## Use

Every session is recorded. At session start and end, Tracemill rebuilds a single HTML file at `~/.claude/pipeline/viewer/<project>.html`. Bookmark it and refresh.

To open it now, run `/process-view` in a session. `/process-view <project>` opens another project.

`/pipeline` shows the project's stages as a flowchart inside Claude Code, and `/pipeline <folder>` shows another folder's.

**Hand it to a model.** The Overview's **Copy for an LLM** button, and the `.md` file written beside the page, give the same report as plain text: totals, stages, what needs attention, corrections, failed steps, every task, and suggested guardrails, with event numbers that match the page. It includes your prompt text, so read it before you share it.

To try it with made-up data, from a clone of this repository: `bun cli/main.ts demo`.

## Why not `/insights`?

Use both. They answer different questions.

`/insights` is built into Claude Code. It has a model write a report about **you**: your habits and friction across all your projects.

Tracemill keeps a record of **one project**: what was run, in what order, and how it ended. That matters more as a project grows, when "why does this work this way?" has to be answered weeks later.

| You want to know | `/insights` | Tracemill |
|---|---|---|
| How you tend to work, and what to try | Yes | No |
| What happened while one feature was built | A summary at most | Pick the sessions on its git branch: every step, in order |
| Why something was flagged | The report's own prose | The events behind it, one click away |
| Whether a new rule in `CLAUDE.md` helped | Not measured | Counts before and after, for rules drafted from findings |
| Which model does better on bugfixes | No | Side by side, with small samples marked |
| A log for an audit or a process-mining tool | No | CSV and XES export |
| Cost in tokens | Uses them | None to record or view |

The limits: it records from the day you install it (older sessions can be [imported](docs/guide.md) from the transcripts Claude Code still has), it stores no file contents or command output, and each person's log stays on their own machine. There is no team view yet.

## What you see

<table>
<tr>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/overview.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/overview.png" alt="Overview"></a><br><b>Overview</b><br>What happened, what to look at, what to do.</td>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/graph.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/graph.png" alt="Graph"></a><br><b>Graph</b><br>Your steps from Start to End, and where they loop.</td>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/timeline.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/timeline.png" alt="Timeline"></a><br><b>Timeline</b><br>Every task in order; open one for its events.</td>
</tr>
<tr>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/flags.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/flags.png" alt="Flags"></a><br><b>Flags</b><br>Rework, loops, off-track work, handoffs, cost and waits.</td>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/variants.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/variants.png" alt="Variants"></a><br><b>Variants</b><br>The distinct paths tasks took.</td>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/agents.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/agents.png" alt="Agent runs"></a><br><b>Agent runs</b><br>Cost and span of each subagent.</td>
</tr>
<tr>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/compare.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/compare.png" alt="Compare"></a><br><b>Compare</b><br>Setups by problem type, or two runs by stage.</td>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/proposals.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/proposals.png" alt="Proposals"></a><br><b>Proposals</b><br>Guardrails to approve or dismiss.</td>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/dark.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/dark.png" alt="Dark theme"></a><br><b>Dark theme</b><br>Follows your system, or switch it.</td>
</tr>
<tr>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/checks.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/checks.png" alt="Checks"></a><br><b>Checks</b><br>Did the work follow your own rules?</td>
<td width="33%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/usage.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/usage.png" alt="Usage"></a><br><b>Usage</b><br>Where calls, tokens and time went.</td>
<td width="33%"></td>
</tr>
</table>

Screenshots use synthetic demo data. [Reading each tab](docs/guide.md) explains what to look for.

## Docs

- [Guide](docs/guide.md): what each tab tells you, and a review routine.
- [Configuration](docs/configuration.md): thresholds, autostart, step mapping, CLI.
- [Privacy](docs/privacy.md): what is recorded, where, and how to delete it.
- [Import format](docs/import-format.md): bring in logs from another harness.

## Development

```
bun test cli            # viewer and CLI
claude plugin test .    # plugin
claude --plugin-dir .   # run from this folder
```

Windows is untested.

## License

MIT. See [LICENSE](LICENSE).
