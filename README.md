<h1 align="center">Tracemill</h1>

<p align="center"><b>Local telemetry for coding harnesses.</b></p>

<p align="center">Tracemill keeps a log of every command, edit and test run in your Claude Code sessions and draws it as a process graph.<br>
Where the same trouble keeps coming back, it drafts a line for your <code>CLAUDE.md</code>.</p>

<p align="center">
<a href="https://www.npmjs.com/package/tracemill"><img src="https://img.shields.io/npm/v/tracemill" alt="npm"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/ytann/tracemill" alt="License"></a>
</p>

<p align="center"><a href="https://ytann.github.io/tracemill/"><b>Try the live demo →</b></a></p>

<p align="center"><a href="https://ytann.github.io/tracemill/"><img src="https://raw.githubusercontent.com/ytann/tracemill/main/docs/screens/overview.png" alt="Tracemill overview: active time, where it went, and what needs attention" width="100%"></a></p>

```
npx tracemill
```

Live recording works with Claude Code. Logs from other tools can be [imported](docs/import-format.md). The logs are files in `~/.claude/pipeline` and are not uploaded anywhere. Recording and viewing them do not call a model, so they cost no tokens.

## An example

In the demo project `pytest` failed 6 times across 3 sessions. Tracemill drafted this line for `CLAUDE.md`:

> In the demo-shop project, `pytest` keeps failing. When it does, show the error and fix the cause before running it again.

You can edit it, approve it or dismiss it. Once approved, Tracemill goes on counting that failure in later sessions, so you can see whether the line helped (it says so when there are too few sessions to tell).

## Features

- Flags loops, long stretches with no edit or passing test, and trouble after a context compaction or a subagent's answer.
- Flags a test that was changed right after it failed.
- Compares models, branches or single runs by type of task (bugfix, feature, refactor, tests, docs, ops).
- Shows whether your corrections, loops and rework are going down over time.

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

Recording your sessions and building the graph run on your machine and never call a model. The one exception is optional: on first use Tracemill asks whether Claude Haiku may read your instruction files once, to learn what your stages are called. `/process-view` prints to your screen only (Claude Code 2.1.326 or later). If you add a proposed guardrail to `CLAUDE.md`, Claude reads that line like any other.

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

The Overview's **Copy for an LLM** button, and the `.md` file written beside the page, give the same report as plain text to paste into a model: totals, stages, what needs attention, corrections, failed steps, every task, and suggested guardrails, with event numbers that match the page. It includes your prompt text, so read it before you share it.

To try it with made-up data, from a clone of this repository: `bun cli/main.ts demo`.

Settings and data commands (from a clone, `bun cli/main.ts <command>`):

- `/tracemill <setting> <value>` in a session, or `config <setting> <value>` in a terminal, changes a setting such as the AI check judge. Settings that would send data off your machine need the terminal and `--confirm-send-data`.
- `migrate` builds the local trajectory database from your event logs after taking a backup; `restore` rebuilds it (`restore --logs <backup>` puts the logs back).
- `hotspots <project>` ranks the files where trouble keeps happening; `samples` checks stored steps against the logs; `fix` records whether you accepted a suggested fix; `handcheck` measures how accurate a detector is on 30 hand-checked samples.
- `query score|failures|hotspots|steps` answers read-only questions from the database (`--json` for scripts and agents); content such as prompt text shows only when `signals.content` is on. `baselines` stores the claim baselines; `judge mark|test|show` marks 30 steps and tests the AI check against them; `statuscache <project>` refreshes the file the status line reads.

Signals (`signals` in `process-config.json`): counts, names and times are recorded by default; free-text signals (rule text, hook reasons, thinking) are off until you turn them on.

## Compared with `/insights`

`/insights` is built into Claude Code. It has a model write a report on your habits and friction across all your projects. Tracemill keeps a record of one project: what was run, in what order and how it ended. The record helps when you come back weeks later and want to know why something works the way it does. The two answer different questions and you can use both.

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

CI runs the same two commands on every push.

Windows is untested.

## Feedback

If something breaks or a finding in your report is wrong, [open an issue](https://github.com/ytann/tracemill/issues). Please include your OS and `claude --version`. Read a report before you paste any of it, because it contains your prompt text.

## License

MIT. See [LICENSE](LICENSE).
