# Import format

`npx tracemill@beta import <file> --case <name> [--root <eventsRoot>]` reads a JSONL log from any harness and adds its events to the case. The file is only read. Paths named inside it are never opened.

Run it again with the same file and nothing is added. A longer file adds only its new events.

Sample: `docs/samples/import.jsonl` (made-up content, two sessions).

## Lines

One JSON object per line. Blank lines are ignored and not counted.

Required:

- `harness`: a plain name (lowercase letters, digits, `.`, `_`, `-`). Not `claude-code`, which is reserved for the built-in reader.
- `session`: letters, digits, `_` or `-`, up to 80 characters.
- `ts`: milliseconds since the epoch (a positive number), or an ISO date string.
- `type`: `prompt`, `model_turn`, `tool_call`, `commit`, `context_loss`, `agent_spawn` or `agent_return`.

A line that is not an object, fails a required field, or is over 1 MiB is skipped and counted.

Optional. A wrong value is ignored and the line is kept:

- `text`: what was said or done. Kept up to 200 characters.
- `tool`: `bash`, `edit`, `read` or `write` (any case). Another name is kept if it is plain; otherwise it becomes `other`.
- `command`: a shell command, only for Bash. Only its head and sub-command are kept, never the whole command.
- `paths`: up to 10 file paths, each up to 300 characters.
- `status`: `ok` or `fail`.
- `tests_passed`, `tests_failed`: whole numbers. `tests_failed` above 0 makes the status `fail`.
- `model`: a model name, kept on the actor.
- `tokens`: `input`, `output`, `cache_read`, `cache_write`, each a number of 0 or more.
- `commit`: a hex commit id (4 to 40 characters). Used on `commit` lines.
- `agent`: an agent id. Used on `agent_spawn` and `agent_return` lines.

Any other key is ignored.

## Redaction

Text, commands and paths go through the same redaction as the rest of the log. Key-shaped strings are replaced before anything is stored.

## Ids

Each event id is `<harness>-<session>:<type>-<ts>-<n>`. `n` counts earlier lines with the same session, type and time. The same file always gives the same ids, which is why a repeated import adds nothing.

## Example

```
{"harness":"toolx","session":"a1","ts":1300,"type":"tool_call","tool":"bash","command":"npm test","status":"fail","tests_passed":3,"tests_failed":1}
{"harness":"toolx","session":"a1","ts":1500,"type":"tool_call","tool":"bash","command":"npm test","status":"ok","tests_passed":4,"tests_failed":0}
{"harness":"toolx","session":"a1","ts":1600,"type":"commit","tool":"bash","command":"git commit -m \"fix\"","commit":"abc1234"}
```

## Messages

- `imported <n> events from <s> sessions into <case>; <k> lines skipped`
- `<d> events were already there` (when some were already in the case)
- `no events found in <file>: <k> lines skipped` (exit 1, nothing written)
- `cannot read <file>` (exit 1)
- `<file> is over 100 MiB` (exit 1)
- Wrong arguments or a bad case name print usage and exit 2.

Refused or left out: a name field holding something that looks like a key, a time after 2100, command words over 60 characters, and any session ID that matches one Claude Code recorded.
