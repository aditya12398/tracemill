# Process report: demo-shop

Period: all history · Generated: 2026-12-23 · 320 events · 6 sessions · 26 tasks · Demo data
Database: 320 steps, 26 tasks, 6 sessions

## Project summary

- Score: **68**
- Grade: C
- Mode: build
- Judge: Off, has not checked any steps yet
- Confidence: normal (20 or more finished tasks)
- Tasks scored: 26 of 26 in this project. A task counts when it ended in a commit or passing tests, or took at least 3 steps
- Usual score (the middle one of your sessions here): 65 (+3)
- Curve: default-1

## Six axes

| Axis | Raw | Score | Weight | Trust | Evidence |
| --- | ---: | ---: | ---: | --- | --- |
| Success | 0.80 | 86 | 23.5% | counted | 5 refs |
| Reliability | 0.94 | 86 | 11.8% | counted | 16 refs |
| Focus | 0.45 | 0 | 17.6% | checked | 20 refs |
| Efficiency | 1.16 | 75 | 0% | counted | 20 refs |
| Autonomy | 4.96 | 32 | 11.8% | checked | 20 refs |
| Quality | 0.95 | 97 | 35.3% | counted | 20 refs |

## Top failure modes

### Redone work (rework)

The run returned to an earlier stage, so that stage was entered more than once.

- Count: 70 in 6 sessions (in 24 of 26 tasks)
- Lost time: 1m 10s · Tokens: not measured
- Why chain (rule template):
  1. The work Redone work (rework): 70 steps across 6 sessions.
  2. A stage is finished when its output is accepted; going back means the output was not accepted or was wrong.
  3. Each return repeats steps that were already paid for.
  4. The cause is usually a gap in the earlier stage's output that only showed up later.
  5. Checking the output before leaving a stage moves the discovery earlier, when it is cheaper.
- Fix options:
  - **Guard** [planned]: Ask before going back to an earlier stage.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): A general rule for this pattern. None of your own sessions has suggested a closer wording yet.
    Wording: "Do not go back to an earlier stage without saying why and what changed."
- Sample events:
  - `demo-6:32` 09:38 stage_move Ship (unknown)
  - `demo-6:25` 09:28 stage_move Test (unknown)
  - `demo-6:12` 09:01 stage_move Ship (unknown)

### Going in circles (loops)

The same step ran repeatedly within one task and kept failing.

- Count: 3 in 2 sessions (in 2 of 26 tasks)
- Lost time: 33s · Tokens: not measured
- Why chain (rule template):
  1. Going in circles (loops): 3 steps across 2 sessions.
  2. A step that fails and is repeated unchanged fails the same way unless something differs between attempts.
  3. Nothing in the repeats changed the cause, so each run cost time and tokens again.
  4. The loop ends only when the model changes its approach or someone stops it.
  5. A rule that stops after two failures forces that change earlier.
- Fix options:
  - **Guard** [planned]: Stop a step after two failed runs and ask. One that only warns is there now: run the guards command.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): A general rule for this pattern. None of your own sessions has suggested a closer wording yet.
    Wording: "After two failed runs of the same step, stop and report the failure before a third attempt."
- Sample events:
  - `demo-4:16` 09:01 Bash pytest (fail)
  - `demo-4:11` 09:00 Bash pytest (fail)
  - `demo-2:33` 09:04 Bash pytest (fail)

### Wrong file or lost context

After a handoff (a compaction or an agent return), a failed call, a correction or files read again follow within 5 calls.

- Count: 4 in 1 session (in 3 of 26 tasks)
- Lost time: 25s · Tokens: not measured
- Why chain (rule template):
  1. After a handoff or compaction, the work hit trouble within a few steps (Wrong file or lost context: 4 steps across 1 session).
  2. A handoff or compaction drops detail the model had: which files were changed, which branch it was on, what the last test said.
  3. The model then acts on a memory that is partly gone, so it edits or reads the wrong file, or repeats work.
  4. The trouble shows as a failed step, a correction from you, or files read again.
  5. Checking the changed files, the branch and the last test result right after the handoff rebuilds what was lost.
- Fix options:
  - **Guard** [planned]: After a handoff, list the changed files and the branch before the first edit.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): A general rule for this pattern. None of your own sessions has suggested a closer wording yet.
    Wording: "After a handoff or compaction, check the changed files, the branch and the last test result before changing anything."
- Sample events:
  - `demo-2:56` 09:32 Read src/server/api.ts (ok)
  - `demo-2:46` 09:21 Read src/server/api.ts (ok)
  - `demo-2:28` 09:04 Bash pytest (fail)

### Syntax errors in edits

An edit to a file is followed within 3 steps by a failed check, and then by another edit of the same file within 3 steps.

- Count: 3 in 3 sessions (in 3 of 26 tasks)
- Lost time: 9s · Tokens: not measured
- Why chain (rule template):
  1. An edit to page.tsx left the file in a state the language could not read.
  2. The next check failed, so 3 steps were spent on one slip.
  3. Everything after a failed check sits on a file that does not work, so the fix has to come first.
  4. The model edited the same file again, which means the first edit was not checked when it was made.
  5. A check that runs right after every edit would have caught it at the cost of one step instead of three.
- Fix options:
  - **Check each edited file with a hook** (.claude/settings.json): A hook runs a syntax check on every file Claude edits and shows the error straight away.
    Wording: "mkdir -p .claude && { [ -f .claude/settings.json ] || echo "{}" > .claude/settings.json; } && jq --argjson h '{"matcher":"Edit|Write|MultiEdit","hooks":[{"type":"command","command":"f=$(jq -r \".tool_input.file_path // empty\"); case \"$f\" in *.ts|*.tsx|*.js|*.jsx|*.mjs) bun build --no-bundle \"$f\" >/dev/null || exit 2;; *.json) jq empty \"$f\" || exit 2;; *.py) python3 -m py_compile \"$f\" || exit 2;; esac"}]}' '.hooks.PostToolUse = (.hooks.PostToolUse // []) | if any(.hooks.PostToolUse[]; .hooks[0].command == $h.hooks[0].command) then . else .hooks.PostToolUse += [$h] end' .claude/settings.json > .claude/settings.json.new && mv .claude/settings.json.new .claude/settings.json"
  - **Guard** [planned]: Hold the next step until the edited file parses.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): A general rule for this pattern. None of your own sessions has suggested a closer wording yet.
    Wording: "After editing a file, check that it parses before you move on."
- Sample events:
  - `demo-5:22` 09:12 Edit src/cart/page.tsx (ok)
  - `demo-3:22` 09:11 Edit src/server/pay.ts (ok)
  - `demo-1:40` 09:50 Edit src/cart/page.tsx (ok)

### Tool error

A tool call failed and returned an error, so its friction record has the kind tool_error.

- Count: 2 in 2 sessions (in 2 of 26 tasks)
- Lost time: 6s · Tokens: not measured
- Why chain (rule template):
  1. The call to Bash (Bash) failed.
  2. A failed call returns an error instead of a result, so the step produced nothing.
  3. Common causes are a wrong path or argument, a missing file, or a command that does not exist here.
  4. Calling again without reading the error repeats the failure.
  5. Reading the error first, or checking that the file or command exists, turns a retry into a fix.
- Fix options:
  - **Guard** [planned]: Block an identical repeat of a call that just failed. One that only warns is there now: run the guards command.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): A general rule for this pattern. None of your own sessions has suggested a closer wording yet.
    Wording: "When a tool call fails, read the error before the next attempt; do not repeat the same call unchanged."
- Sample events:
  - `demo-3:28` 09:12 Bash Build (fail)
  - `demo-2:50` 09:21 Bash Fix (fail)

### Permission denial

A tool call was denied, so its friction record has the kind permission_denial.

- Count: 1 in 1 session (in 1 of 26 tasks)
- Lost time: 4s · Tokens: not measured
- Why chain (rule template):
  1. The call to Bash (Bash) was denied.
  2. A denial means the permission rules did not cover this action, or you declined it.
  3. Repeating the call, or going round the denial, cannot work without a change to the rules or a new approach.
  4. Each denied call still cost a step and interrupted the work.
  5. Allowing the safe, repeated actions in settings, or telling the model to ask instead of retry, removes the interruption.
- Fix options:
  - **Guard** [planned]: Ask once and remember the answer instead of retrying a denied call.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): A general rule for this pattern. None of your own sessions has suggested a closer wording yet.
    Wording: "When a tool call is denied, do not retry it; ask which permission to grant or choose another way."
- Sample events:
  - `demo-2:21` 09:03 Bash Build (fail)

### Hook block

A hook blocked the call, so its friction record has the kind hook_block.

- Count: 1 in 1 session (in 1 of 26 tasks)
- Lost time: 3s · Tokens: not measured
- Why chain (rule template):
  1. A hook blocked the call to Bash (Bash).
  2. A hook is a rule you or a plugin set; a block means the action broke that rule.
  3. The block message names the rule, so the model can change the step instead of repeating it.
  4. Repeating the same step gets the same block.
  5. Telling the model the rule up front, in CLAUDE.md, avoids the blocked attempt.
- Fix options:
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): A general rule for this pattern. None of your own sessions has suggested a closer wording yet.
    Wording: "When a hook blocks a step, read the block message and change the step; do not repeat it."
- Sample events:
  - `demo-4:9` 09:00 Bash Build (fail)

## Ranked hotspots

| Rank | File | Confidence | Touches | Sessions | Trouble | Trouble/Touch | Tokens |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | `src/server/pay.ts` | Reliable | 20 | 5 | 4 | 0.20 | 0 |
| 2 | `src/cart/page.tsx` | Reliable | 15 | 4 | 3 | 0.20 | 0 |
| 3 | `src/cart/total.ts` | Reliable | 11 | 2 | 2 | 0.18 | 0 |
| 4 | `src/server/api.ts` | Reliable | 13 | 4 | 2 | 0.15 | 0 |
| 5 | `src/cart/store.ts` | Reliable | 8 | 4 | 1 | 0.13 | 0 |
| 6 | `src/routes.ts` | Reliable | 11 | 4 | 1 | 0.09 | 0 |
| — | `src/cart/pay.tsx` | Low confidence | 1 | 1 | 3 | 3.00 | 0 |
| — | `src/cart/line.tsx` | Low confidence | 2 | 1 | 1 | 0.50 | 0 |
| — | `CHANGELOG.md` | Low confidence | 1 | 1 | 0 | 0.00 | 0 |
| — | `README.md` | Low confidence | 1 | 1 | 0 | 0.00 | 0 |
| — | `config/worker.yml` | Low confidence | 1 | 1 | 0 | 0.00 | 0 |
| — | `docs/money.md` | Low confidence | 1 | 1 | 0 | 0.00 | 0 |
| — | `src/app.ts` | Low confidence | 2 | 1 | 0 | 0.00 | 0 |
| — | `src/ui/button.tsx` | Low confidence | 1 | 1 | 0 | 0.00 | 0 |
| — | `test/pay.test.ts` | Low confidence | 2 | 1 | 0 | 0.00 | 0 |

## Sessions

| Session | Title | Branch | Events | Tasks | Corrections | Failed calls | Score |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `demo-1` | Cart and checkout screens | feature/checkout | 62 | 5 | 1 | 2 | 63 (C) |
| `demo-2` | Card payments | feature/checkout | 78 | 5 | 1 | 3 | 63 (C) |
| `demo-3` | Fix rounding in totals | fix/rounding | 45 | 4 | 0 | 2 | 67 (C) |
| `demo-4` | Webhook retries and API | fix/webhooks | 49 | 4 | 1 | 2 | 59 (C) |
| `demo-5` | Discount coupons and tax | feature/coupons | 52 | 4 | 0 | 2 | 72 (C) |
| `demo-6` | Release 1.0 and deploy | main | 34 | 4 | 0 | 0 | 82 (C) |

## Weekly summary

| Week | Events | Tasks | Corrections | Score |
| --- | ---: | ---: | ---: | --- |
| 2026-11-30 | 140 | 10 | 2 | 63 (C) |
| 2026-12-07 | 146 | 12 | 1 | 64 (C) |
| 2026-12-14 | 34 | 4 | 0 | 82 (C) |

## Evidence references

Audit: 14 of 14 blocks backed by evidence.

- `/demo/events/demo-shop/demo-6.jsonl@15568`
- `/demo/events/demo-shop/demo-6.jsonl@12136`
- `/demo/events/demo-shop/demo-6.jsonl@5798`
- `/demo/events/demo-shop/demo-6.jsonl@2471`
- `/demo/events/demo-shop/demo-5.jsonl@24295`
- `/demo/events/demo-shop/demo-5.jsonl@20843`
- `/demo/events/demo-shop/demo-5.jsonl@18849`
- `/demo/events/demo-shop/demo-5.jsonl@16393`
- `/demo/events/demo-shop/demo-5.jsonl@14409`
- `/demo/events/demo-shop/demo-5.jsonl@12405`
