# Privacy

Your logs stay on your machine. Tracemill makes at most one network call, and only if you agree to it.

## The one setup call

On first use Tracemill asks whether Claude Haiku may read your instruction files to learn how you name the stages of your work. If you say yes, these are sent once to the Anthropic API through your Claude Code session: the project's `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md` and `PROJECT_MANIFEST.md`, your `~/.claude/CLAUDE.md`, and your `~/.claude/skills/*/SKILL.md` (at most 8 KB per file and 60 KB in all). No logs, prompts or code are sent. If you say no, nothing is sent.

## What is recorded

One event per step, appended to `~/.claude/pipeline/events/<project>/<session>.jsonl`:

- tool name and the first word of a shell command (`pytest`, `git`)
- file paths, at most 10 per event
- outcome, token counts, duration and timestamp
- agent type, model and task name
- stage moves, commits, decisions and context losses
- names of the slash commands and skills used
- prompt text, cut to 200 characters
- the model's reply, cut to 200 characters, when the reply used no tool
- the description given to a shell command or an agent run, the reason a call was refused, and questions put to you with your choice, cut to 200 characters
- commit subjects

`judge-samples.json` holds up to 30 steps you marked for testing the AI check, with the project name, task prompt start and goal, each cut to 200 characters and redacted.

## Secrets

Common shapes are replaced with `[redacted]` before anything is written: provider API keys and tokens, `Bearer` tokens, passwords in web addresses, values named like `API_KEY=` or `password:`, and private keys. Logs written by earlier versions are cleaned when read; the files on disk keep what they had.

It does not catch every secret. A password written in a sentence, or a token with no known shape, is stored as typed. Read a page or report before you share it.

## What is not recorded

File contents and command output. The viewer renders prompt text as text, never as HTML.

## Session titles and branches

When it builds the viewer, Tracemill reads each session's title and git branch from your Claude Code transcripts and puts them in the HTML file. Both can describe your work, so check them before sharing the file. The event log does not store them.

## The written report

Beside each page, Tracemill writes a Markdown report of the same data (`<project>.md`), and the page can copy or download it. It holds prompt text, commands, file paths and session names. It stays on your machine unless you share it or paste it into a model.

## Exports

The CSV and XES downloads hold times, steps, stages, outcomes and who acted, with no prompts or commands. `export --with-text` adds them.

## The AI check

An optional check asks a model whether a step served the task's goal. It looks only at steps of tasks that were flagged, never at everything.

What is sent for each step: the tool, the first words of the command, the outcome, the stage, up to 10 file paths and the task goal. Each is cut to 200 characters with secrets replaced first. File contents are never sent.

Through whom: your own Claude (Haiku, through the `claude` command and your plan) by default. A local model (Ollama or LM Studio, Apache-2.0 models only) only if you set it. A hosted service or your own endpoint only if you set it and pass `--confirm-send-data`; those leave this machine.

Answers (yes, no or unsure, with a short reason) are cached in the local trajectory database, so a step is judged once per rubric version. Each build has a token budget (default 100,000; `config judge.budgetTokens`); when it is used up the check stops and the report says so.

A key for a hosted service or endpoint is read from an environment variable whose name you give (`config judge.keyEnv`). The key itself is never stored, logged or written to a file.

## Past sessions at install

Only if you answer yes (Enter means yes; with no terminal it means no), the installer reads your Claude Code transcripts under `~/.claude/projects`, and the git history and `PROJECT_MANIFEST.md` of the folders those sessions ran in. What it keeps is cut and redacted like recorded events, in the same place. Delete a project's folder under `~/.claude/pipeline/events/` to remove it.

## Imported logs

`import` reads the file you name and nothing it mentions. Text is redacted and cut like recorded text, and stored in the same place with the same permissions. See [import-format.md](import-format.md).

## Saved groups

Groups of sessions you save in the viewer are kept in your browser's local storage, not in a file. Clearing browser data removes them.

## Where it lives

In your home folder, outside your repositories. Old logs rotate at 50 MB, keeping five. The logs, pages and reports are readable by your user account only (on Linux and macOS).

The event log is append-only for the agent: Tracemill refuses agent edits, writes and deletes there. This does not stop you from editing your own files.

Settings that would send data off this machine can only be applied in a terminal with `--confirm-send-data`; the key is read from an environment variable and is never stored.

`query` answers carry metadata only; prompt text and thinking are included only when content capture is on.

## Delete it

Remove `~/.claude/pipeline/events/<project>/`. Nothing else holds the data. `npx tracemill uninstall` leaves logs in place.

Source for what is captured: `hooks/process/`.
