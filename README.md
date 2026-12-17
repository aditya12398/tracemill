<h1 align="center">Tracemill</h1>

<p align="center"><b>Local telemetry for coding harnesses.</b><br>
See what your agent actually did, and what to tell it next time.</p>

<p align="center">
<a href="https://www.npmjs.com/package/tracemill"><img src="https://img.shields.io/npm/v/tracemill" alt="npm"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/ytann/tracemill" alt="License"></a>
</p>

<p align="center"><a href="https://ytann.github.io/tracemill/"><b>Try the live demo →</b></a></p>

<p align="center"><a href="https://ytann.github.io/tracemill/"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/overview.png" alt="Tracemill overview: active time, where it went, and what needs attention" width="100%"></a></p>

```
npx tracemill
```

It records Claude Code live; logs from other harnesses can be [imported](docs/import-format.md). Everything stays on your machine, and recording and viewing cost no tokens.

## From a finding to a fix

One example, from the made-up shop in the demo.

**It noticed** that `pytest` failed 6 times in 3 sessions.

**It drafted a line** for `CLAUDE.md`:

> In the demo-shop project, `pytest` keeps failing. When it does, show the error and fix the cause before running it again.

**You decide.** Edit, approve or dismiss it. Nothing is written until you approve.

**Then it checks** the count before and after, and says when there is too little to judge.

## What it shows you

- **Repeated mistakes.** Loops, stretches with no progress and rough handoffs after a compaction or a subagent's answer. The Overview shows whether corrections, loops and rework are going down.
- **Work going off track.** A test changed right after it failed, or a long run of steps with no edit, commit or passing test, with the events behind it.
- **Which setup does better.** Models, branches, saved groups and runs side by side for bugfixes, features, refactors, tests, docs and ops.

<table>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/proposals.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/proposals.png" alt="Proposals" width="100%"></a><br><b>Proposals</b><br>Guardrails to approve or dismiss.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/flags.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/flags.png" alt="Flags" width="100%"></a><br><b>Flags</b><br>Every finding, with its events one click away.</td>
</tr>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/graph.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/graph.png" alt="Graph" width="100%"></a><br><b>Graph</b><br>Your steps from Start to End, and where they loop.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/compare.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/compare.png" alt="Compare" width="100%"></a><br><b>Compare</b><br>Setups by problem type, or two runs by stage.</td>
</tr>
</table>

<details>
<summary><b>More screens:</b> Timeline, Variants, Checks, Agent runs, Usage, dark theme</summary>

<table>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/timeline.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/timeline.png" alt="Timeline" width="100%"></a><br><b>Timeline</b><br>Every task in order; open one for its events.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/variants.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/variants.png" alt="Variants" width="100%"></a><br><b>Variants</b><br>The distinct paths tasks took.</td>
</tr>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/checks.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/checks.png" alt="Checks" width="100%"></a><br><b>Checks</b><br>Did the work follow your own rules?</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/agents.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/agents.png" alt="Agent runs" width="100%"></a><br><b>Agent runs</b><br>Cost and span of each subagent.</td>
</tr>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/usage.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/usage.png" alt="Usage" width="100%"></a><br><b>Usage</b><br>Where calls, tokens and time went.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/dark.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/dark.png" alt="Dark theme" width="100%"></a><br><b>Dark theme</b><br>Follows your system, or switch it.</td>
</tr>
</table>

</details>

Screenshots use made-up data. [Reading each tab](docs/guide.md) explains what to look for.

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

## Tokens and network

Recording your sessions and building the graph run on your machine and never call a model. The one exception is optional: on first use Tracemill asks whether Claude Haiku may read your instruction files once, to learn what your stages are called. `/process-view` and `/pipeline` print to your screen only (Claude Code 2.1.326 or later). If you add a proposed guardrail to `CLAUDE.md`, Claude reads that line like any other.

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
