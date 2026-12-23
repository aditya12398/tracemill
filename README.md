<h1 align="center">Tracemill</h1>

<p align="center"><b>See what your coding agent really does. Fix what keeps going wrong. Check whether it helped.</b></p>

<p align="center">
<a href="https://www.npmjs.com/package/tracemill"><img src="https://img.shields.io/npm/v/tracemill/beta?label=npm%20beta" alt="npm beta"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/ytann/tracemill" alt="License"></a>
</p>

<p align="center">
<a href="https://ytann.github.io/tracemill/demo/"><picture>
<source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/overview-dark.gif">
<img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/overview-light.gif"
alt="The Tracemill overview of a made-up project: a score of 90, the three things to fix first, and the steps the agent takes with a red loop between running tests and fixing" width="100%">
</picture></a>
</p>

<p align="center"><a href="https://ytann.github.io/tracemill/demo/"><b>Open the live demo →</b></a></p>

```
npx tracemill@beta
```

It records your Claude Code sessions and turns them into one page you can open offline. Say yes when it offers to read your past sessions, and you have a report right away. Your logs stay on your machine.

## See where it goes round in loops

Every prompt, edit and test run becomes a map of how your agent works. Red shows where it fails and where it goes back.

<p align="center">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/flow-dark.png">
<img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/flow-light.png" alt="A map of the steps from start to end. The test loop is marked in red: tests failed 79 times, and the agent went from Fixes back to Runs tests 77 times" width="620">
</picture>
</p>

## Fix what keeps coming back

Tracemill groups repeated failures, shows the steps behind them and drafts a fix. You accept it, change it or turn it down.

<p align="center">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/causes-dark.png">
<img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/causes-light.png" alt="The pattern Repeated failing step: pytest runs that failed again and again, why that happens, and a line for CLAUDE.md to copy" width="620">
</picture>
</p>

Want something firmer than a line in `CLAUDE.md`? A **guard** checks steps while the agent works. Tracemill first tries it on your past sessions, and `undo` takes it back.

## Know where the time goes

Time and tokens by day, by step and by model, with what each finished task cost.

<p align="center">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/cost-dark.png">
<img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/readme/cost-light.png" alt="Time by day, split into thinking, waiting for you and other work, with the headline: waiting for you took 37% of logged time, and each finished task cost 3,464 output tokens" width="760">
</picture>
</p>

Changed a rule, a model or a branch? **Before and after** puts the two side by side, and says when there are too few tasks to tell.

<sub>All pictures are recorded from the real report, filled with a made-up project.</sub>

## Your data stays yours

- **Local.** Logs are plain files in `~/.claude/pipeline`. No account, no upload.
- **0 tokens.** Recording and viewing call no model.
- **You decide.** The AI check is off until you say yes. [What is recorded, and what can call a model](docs/privacy.md)

## What comes next: a harness that learns from its own mistakes

The same model can do better or worse depending on the harness around it. We want to measure that, and let the harness improve itself from its own logs.

In a first pilot, a small local model (9B, on a laptop) built an app. The harness had been shaped by earlier builds of a **different** app:

| Same model, same app | Checks passed, of 25 |
|---|---|
| Bare agent | 16 |
| With the harness | 22 and 20 |

That is two builds against one: a reason to test it properly, not a result. Reused code may explain most of it. A larger test comes next, and this work is not part of the beta yet.

## Get going

| | |
|---|---|
| Look first, on made-up data | `npx tracemill@beta demo --out demo.html` (needs bun, installs nothing) |
| Install or update | `npx tracemill@beta` or `npx tracemill@beta update` |
| Open your report | `/process-view` in Claude Code |
| Change a setting | `/tracemill <setting> <value>` |
| Remove it | `npx tracemill@beta uninstall` (your logs stay until you delete them) |

You need Claude Code and Node 18 or newer. The page also needs [bun](https://bun.sh); the installer asks before adding it. Tested on Linux, less on macOS. Windows is untested. For VS Code, Antigravity and the stable version, see [Install](docs/install.md).

**Read on:** [Guide](docs/guide.md) · [Configuration](docs/configuration.md) · [Privacy](docs/privacy.md) · [Import other logs](docs/import-format.md) · [Troubleshooting](docs/troubleshooting.md)

<details>
<summary><b>All screens</b></summary>

<table>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/overview.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/overview.png" alt="Overview" width="100%"></a><br><b>Overview</b><br>The score, what to fix first, the steps and every call.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/score.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/score.png" alt="Score" width="100%"></a><br><b>Score</b><br>Six areas, each against your usual.</td>
</tr>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/flow.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/flow.png" alt="Flow" width="100%"></a><br><b>Flow</b><br>Your steps from start to end, and where it goes back.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/causes.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/causes.png" alt="Causes and fixes" width="100%"></a><br><b>Causes and fixes</b><br>Patterns ranked by time lost, with a fix to copy.</td>
</tr>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/files.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/files.png" alt="Files" width="100%"></a><br><b>Files</b><br>The files that cause the most trouble per touch.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/cost.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/cost.png" alt="Cost" width="100%"></a><br><b>Cost</b><br>Time and tokens by day and by activity.</td>
</tr>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/setups.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/setups.png" alt="Setups" width="100%"></a><br><b>Setups</b><br>Which model or branch takes fewer detours, on which kind of work.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/judge.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/judge.png" alt="AI check" width="100%"></a><br><b>AI check</b><br>Off until you turn it on. Shown with sample answers.</td>
</tr>
<tr>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/agent-access.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/agent-access.png" alt="Agent access" width="100%"></a><br><b>Agent access</b><br>A local database your agent can query, read-only.</td>
<td width="50%"><a href="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/dark.png"><img src="https://raw.githubusercontent.com/ytann/tracemill/v1.0.0-beta.1/docs/screens/dark.png" alt="Dark theme" width="100%"></a><br><b>Dark theme</b><br>Follows your system, or switch it.</td>
</tr>
</table>

</details>

<details>
<summary><b>All commands</b></summary>

Run them as `npx tracemill@beta <command>`, or `bun cli/main.ts <command>` from a clone. Every option is in [Configuration](docs/configuration.md#cli).

- `view`, `report`, `demo`: build the HTML report and Markdown summary.
- `config`: view or change allowed settings atomically (`.bak` kept).
- `facts`: print every figure a report shows, with its base and sample size, or `facts --diff` two saved `facts.json` files to see what changed and why.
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

</details>

<details>
<summary><b>How is this different from <code>/insights</code>?</b></summary>

`/insights` has a model write about your habits across all projects. Tracemill keeps a record of one project: what was run, in what order and how it ended. You can use both.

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

</details>

<details>
<summary><b>Work on Tracemill</b></summary>

```
bun test cli                          # viewer, report and CLI
TRACEMILL_SCALE=1 bun test cli/scale  # large logs
claude plugin test .                  # plugin
claude --plugin-dir .                 # run from this folder
bun scripts/readme-visuals.ts         # record the pictures above again
```

</details>

## Tell us what you think

Something broke, or a finding looks wrong? [Open an issue](https://github.com/ytann/tracemill/issues) with your OS and `claude --version`. Read a report before you share it: it contains your prompts.

MIT. See [LICENSE](LICENSE).
