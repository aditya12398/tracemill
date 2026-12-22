<h1 align="center">Tracemill</h1>

<p align="center"><b>Local telemetry and evaluation for coding harnesses.</b></p>

<p align="center">Tracemill logs every command, edit and test run in your Claude Code sessions, scores how the work went,<br>
and lets you see where time goes, why, what to change, and whether it helped.</p>

<p align="center">
<a href="https://www.npmjs.com/package/tracemill"><img src="https://img.shields.io/npm/v/tracemill" alt="npm"></a>
<a href="https://www.npmjs.com/package/tracemill"><img src="https://img.shields.io/npm/v/tracemill/beta?label=npm%20beta" alt="npm beta"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/ytann/tracemill" alt="License"></a>
</p>

<p align="center"><a href="https://ytann.github.io/tracemill/demo/"><b>Try the live v0.9 beta demo →</b></a><br><sub>(No install needed. Run <code>bun cli/main.ts demo</code> locally, or <code>npx tracemill@beta</code> on your own sessions.)</sub></p>

<p align="center"><a href="https://ytann.github.io/tracemill/demo/"><img src="docs/screens/overview.gif" alt="Tracemill Overview, recorded from the demo report, on one screen: the score, the three problems to fix first, each with a real step, the steps your agent takes with arrows for the test loop it keeps going round, and one dot per tool call (green passed, red failed)" width="100%"></a></p>

```
npx tracemill        # stable 0.8
npx tracemill@beta   # 1.0.0-beta.1 (new report, gaps, guards, prove, undo)
```

Live recording works with Claude Code. Logs from other tools can be [imported](docs/import-format.md). Logs stay in `~/.claude/pipeline` on your machine. Recording and viewing them call no model and cost 0 tokens. The AI check, off until you say yes, uses your own Claude.

## An example

In the demo project `pytest` failed 6 times across 3 sessions. Tracemill drafted this line for `CLAUDE.md`:

> In the demo-shop project, `pytest` keeps failing. When it does, show the error and fix the cause before running it again.

You can edit it, accept it or reject it. Once approved, Tracemill keeps counting that failure in later sessions, so you can see whether the line helped (it says so when there are too few sessions to tell).

## Features

- Scores **overall**, by **project**, by **path**, by **session**, by **week**, and by **task** from 0 to 100 with a grade (A–E), grade-band scale bar, and six areas: Success, Reliability, Focus, Efficiency, Autonomy and Quality.
- Groups repeated failures in **Diagnostics** into causes with a step-by-step why chain and ranked fixes (tool or hook, planned guard, or a `CLAUDE.md` line).
- Ranks the files that cause the most trouble per touch across your sessions, with one-click drill-downs to the exact matching tasks and steps.
- Stores steps in a local SQLite trajectory database you can search with `query`.
- Compares models, harnesses, branches or single runs by type of task, and shows whether mistakes are going down.

<table>
<tr>
<td width="50%"><a href="docs/screens/overview.png"><img src="docs/screens/overview.png" alt="Overview" width="100%"></a><br><b>Overview</b><br>One screen: the score, the three problems to fix first, your agent's steps with the loop it keeps going round, and every tool call as a dot.</td>
<td width="50%"><a href="docs/screens/score.png"><img src="docs/screens/score.png" alt="Score" width="100%"></a><br><b>Score</b><br>Score and grade, each area against your usual, and what pulls the weakest area down.</td>
</tr>
<tr>
<td width="50%"><a href="docs/screens/flow.png"><img src="docs/screens/flow.png" alt="Flow" width="100%"></a><br><b>Flow</b><br>Your steps from start to end, where it goes back, and how often.</td>
<td width="50%"><a href="docs/screens/causes.png"><img src="docs/screens/causes.png" alt="Causes and fixes" width="100%"></a><br><b>Causes and fixes</b><br>Patterns ranked by time lost, the steps behind each, and a fix to copy.</td>
</tr>
</table>

<details>
<summary><b>More screens:</b> Harness, Files, Setups, AI check judge, Agent access, dark theme</summary>

<table>
<tr>
<td width="50%"><a href="docs/screens/files.png"><img src="docs/screens/files.png" alt="Files" width="100%"></a><br><b>Files</b><br>Files ranked by trouble per touch.</td>
<td width="50%"><a href="docs/screens/setups.png"><img src="docs/screens/setups.png" alt="Setups" width="100%"></a><br><b>Setups</b><br>Compare models, harnesses, branches, or runs.</td>
</tr>
<tr>
<td width="50%"><a href="docs/screens/judge.png"><img src="docs/screens/judge.png" alt="AI check judge" width="100%"></a><br><b>AI check judge</b><br>Active judge, cost, and tested result on 30 samples.</td>
<td width="50%"><a href="docs/screens/agent-access.png"><img src="docs/screens/agent-access.png" alt="Agent access and trajectories" width="100%"></a><br><b>Agent access</b><br>Local trajectory database and read-only queries.</td>
</tr>
<tr>
<td width="50%"><a href="docs/screens/dark.png"><img src="docs/screens/dark.png" alt="Dark theme" width="100%"></a><br><b>Dark theme</b><br>Follows your system, or switch it.</td>
<td width="50%"><a href="docs/screens/harness.png"><img src="docs/screens/harness.png" alt="Harness growth, sample data" width="100%"></a><br><b>Harness (preview, sample data)</b><br>How much the harness adds with the model held fixed, round by round. Real rounds arrive with 1.0.</td>
</tr>
</table>

</details>

Screenshots use made-up data. [Reading each tab](docs/guide.md) explains what to look for.

## Install

```
npx tracemill
```

The installer offers to read your past Claude Code sessions (projects used in the last 30 days, at most 10) and builds a page from one right away. It reads them on your machine and sends nothing.

Then start a new Claude Code session. The first one tells you recording is on and how to open the report.

Needs Node 18+ and Claude Code (CLI or VS Code extension). Recording works with just those. Seeing the page also needs [bun](https://bun.sh), because your machine builds the report. If bun is missing, `npx tracemill` asks before adding it with `npm install -g bun`.

If you use the Claude Code VS Code extension without `claude` on your `PATH`, `npx tracemill` looks inside common editor extension folders (`.vscode`, `.vscode-insiders`, `.vscode-oss`, `.cursor`, `.windsurf`), or you can set `CLAUDE_BIN=/path/to/claude`.

### Using agy CLI (Antigravity)

Import your recent `agy` CLI sessions, build `trajectories.db`, and generate the report in one command (read-only on `~/.gemini/antigravity-cli`):

```
bun cli/main.ts import-agy --recent 30 --build
```

To import a single transcript file:

```
bun cli/main.ts import-agy <transcript.jsonl> --case <project> --build
```

Re-running is safe: already-imported events are skipped automatically.

<details>
<summary>Install from inside Claude Code instead</summary>

```
/plugin install pipeline --marketplace ytann/tracemill
```

</details>

## Tokens and network

Recording your sessions, counting them and viewing the report use 0 tokens and call no model. The AI check, off until you say yes, uses your own Claude.

Two features can call a model:

- **The AI check** (off until you say yes). Tracemill asks once, in your first session. If you agree, it reads up to 8 recent steps from each task and sends each one, redacted, to your own Claude through `claude -p`: tool, command name, file paths, result and the start of your request. About 1,200 tokens a step, at most 100,000 per report. Turn it off with `config judge off`.
  Switch to a matching fast default for another harness or provider with one command:

| Harness / Provider | Command | Default fast model | Where it runs |
| --- | --- | --- | --- |
| Claude Code (CLI / VS Code) | `config judge claude` | `haiku` | Your Claude (`claude -p`) |
| Antigravity (`agy` CLI) | `config judge agy --confirm-send-data` | `gemini-4-hydrogen-low` | Your `agy` (`agy -p`) |
| Gemini API | `config judge gemini --confirm-send-data` | `gemini-2.5-flash` | Off-machine (`GEMINI_API_KEY`) |
| DeepSeek API | `config judge deepseek --confirm-send-data` | `deepseek-chat` (`--model deepseek-flash`) | Off-machine (`DEEPSEEK_API_KEY`) |
| Local open model | `config judge local` | Selene Mini 8B / Flow Judge 3.8B | This machine (Ollama / LM Studio) |

  You can override any preset model with `--model <name>` or point at any OpenAI-compatible server with `config judge hosted` / `endpoint` (off-machine options always require `--confirm-send-data` in a terminal).
- **The one optional setup call**: on first use, Tracemill asks whether Claude Haiku may read your instruction files once to learn your stage names.

`/process-view` and `/tracemill` print to your screen only (Claude Code 2.1.326 or later). Apart from the AI check you choose and the optional setup call, Tracemill makes no other network calls.

## Update

Tracemill does not check for updates on its own.

```
npx tracemill@latest update
```

Start a new session afterwards. Your logs and config are kept. Run `bun cli/main.ts migrate` once if the report says the trajectory database is missing or old.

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

Logs in `~/.claude/pipeline` stay until you delete them. To remove one project's logs, database rows and reports, run `bun cli/main.ts forget <case> --yes` (see [privacy.md](docs/privacy.md)).

## Use

Every session is recorded. At session start and end, Tracemill rebuilds a single HTML file at `~/.claude/pipeline/viewer/<project>.html`. Bookmark it and refresh.

In a Claude Code session:

- `/process-view` builds and opens the report for this project. `/process-view <project>` opens another project.
- `/tracemill <setting> <value>` changes a safe setting (for example `/tracemill judge claude`). Settings that send data off this machine are terminal-only with `--confirm-send-data`.

The Overview's **Copy for an LLM** button, and the `.md` file beside the page, give the same report as plain text. Read it before you share it, because it includes your prompt text.

To try the report with made-up data from a clone of this repo:

```
bun cli/main.ts demo
```

CLI commands (from the plugin folder or a clone, `bun cli/main.ts <command>`; full list in [configuration.md](docs/configuration.md)):

- `view`, `report`, `demo`: build the HTML report and Markdown summary.
- `config`: view or change allowed settings atomically (`.bak` kept).
- `query`: read-only answers (`score`, `failures`, `hotspots`, `steps`) from the local database.
- `migrate`, `restore`, `ingest`: back up logs, build or rebuild the trajectory database, and run background import.
- `recover commits`: find commits that older versions failed to record. It shows them first and changes nothing until you add `--apply`.
- `forget`: preview and delete one project's logs, database rows and reports (`--yes` to confirm).
- `judge`: mark 30 steps (`mark`), test the active judge (`test`), or print judge status (`show`).
- `doctor`: check recorder health, bun, database and permissions.
- `flags`, `proposals`, `apply`, `hotspots`, `fix`: list findings, inspect or apply rule proposals, rank trouble files, and record fix outcomes.
- `gaps`: list mistakes that come back, work you repeat, and what goes with failed tasks.
- `guards`: propose guard rules for a case and try each on its past sessions before anything is turned on.
- `prove <case> <guard> --plan <plan.json>`: test a guard on tasks with and without it, before you trust it. See [Prove a guard](docs/guide.md#prove-a-guard).
- `undo`: list the rule lines and guards you installed, or take one back in one command.
- `compare`, `export`, `import`, `import-agy`, `backfill`, `totals`: compare setups/runs, export CSV/XES, import other logs (including Antigravity `agy` CLI transcripts) or past transcripts, and print event totals.
- `samples`, `handcheck`, `baselines`, `statuscache`: check stored steps against logs, run 30-sample detector checks, store claim baselines, and refresh the status line cache.
- `lab`: run the same tasks with and without a harness, many times, keep every result, and report the lift (resumes after a stop). See [Compare two harnesses](docs/guide.md#compare-two-harnesses).

Signals (`signals` in `process-config.json`): counts, names and times are on by default; free-text signals (`content`, `thinking`) are off until you turn them on.

## Compared with `/insights`

`/insights` is built into Claude Code. It has a model write a report on your habits and friction across all your projects. Tracemill keeps a record of one project: what was run, in what order and how it ended. The two answer different questions and you can use both.

| You want to know | `/insights` | Tracemill |
|---|---|---|
| How you tend to work, and what to try | Yes | No |
| A score for how a session went | No | Yes, with its method shown |
| What happened while one feature was built | A summary at most | Pick the sessions on its git branch: every step, in order |
| Why something was flagged | The report's own prose | The events behind it, one click away |
| Whether a new rule in `CLAUDE.md` helped | Not measured | Counts before and after, for rules drafted from findings |
| Which model does better on bugfixes | No | Side by side, with small samples marked |
| A log for an audit or a process-mining tool | No | CSV and XES export |
| Cost in tokens | Uses them | 0 to record or view (optional AI check budget shown on Score) |

The limits: it records from the day you install it (older sessions can be [imported](docs/guide.md) from Claude Code transcripts), it stores no file contents or command output, and each person's log stays on their own machine. There is no team view yet.

## Docs

- [Guide](docs/guide.md): what each tab tells you, and a review routine.
- [Configuration](docs/configuration.md): config keys, slash commands, CLI reference.
- [Privacy](docs/privacy.md): what is recorded, AI check, trajectory database, how to delete it.
- [Import format](docs/import-format.md): bring in logs from another harness.

## Development

```
bun test cli                          # viewer, report and CLI
TRACEMILL_SCALE=1 bun test cli/scale  # scale suite (or: npm run test:scale)
TRACEMILL_SCREENS=1 bun test cli/screens  # screenshot pixel baselines
claude plugin test .                  # plugin
claude --plugin-dir .                 # run from this folder
```

CI runs the unit and plugin suites on every push.

Windows is untested.

## Feedback

If something breaks or a finding in your report is wrong, [open an issue](https://github.com/ytann/tracemill/issues). Please include your OS and `claude --version`. Read a report before you paste any of it, because it contains your prompt text.

## License

MIT. See [LICENSE](LICENSE).
