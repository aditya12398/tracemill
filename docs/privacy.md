# Privacy

Nothing leaves your machine. Tracemill makes no network calls.

## What is recorded

One event per step, appended to `~/.claude/pipeline/events/<project>/<session>.jsonl`:

- tool name and the first word of a shell command (`pytest`, `git`)
- file paths, at most 10 per event
- outcome, token counts, duration and timestamp
- agent type, model and task name
- stage moves, commits, decisions and context losses
- prompt text, cut to 200 characters

## What is not recorded

File contents and command output. The viewer renders prompt text as text, never as HTML.

## Where it lives

In your home folder, outside your repositories. Old logs rotate at 50 MB, keeping five.

## Delete it

Remove `~/.claude/pipeline/events/<project>/`. Nothing else holds the data. `npx tracemill uninstall` leaves logs in place.

Source for what is captured: `hooks/process/`.
