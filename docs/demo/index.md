# Process report: demo-shop

Period: last 30 days · Generated: 2026-12-21 · 320 events · 6 sessions · 26 tasks · Demo data
Database: 320 steps, 26 tasks, 6 sessions

## Project summary

- Score: **59**
- Grade: C
- Mode: build
- Judge: Your Claude (Haiku)
- Confidence: normal (Calibrated)
- Finished tasks: 22 (in scope: 22)
- Usual score: 67 (-8)
- Curve: own-1:all:22:d5120474

## Six axes

| Axis | Raw | Score | Weight | Trust | Evidence |
| --- | ---: | ---: | ---: | --- | --- |
| Success | 0.91 | 16 | 2000% | counted | 2 refs |
| Reliability | 0.93 | 61 | 1000% | counted | 16 refs |
| Focus | 0.44 | 70 | 1500% | checked | 20 refs |
| Efficiency | 1.20 | 76 | 1500% | counted | 20 refs |
| Autonomy | 5.23 | 73 | 1000% | checked | 20 refs |
| Quality | 1.00 | 70 | 3000% | counted | 20 refs |

## Top failure modes

### Spent a lot for little (cost)

A task used more than the token or time limit with no commit, stage move or accepted edit.

- Count: 5 in 1 session (5 in 26 tasks)
- Lost time: 2m 44s · Tokens: 58k
- Why chain (rule template):
  1. Spent a lot for little (cost): 5 steps across 1 session.
  2. This stretch of work used many tokens or much time and produced no commit, stage move or accepted edit.
  3. Effort without a visible result means the model was searching, not building.
  4. Nothing in the stretch told it to stop and check the scope.
  5. A limit that asks for a scope check at a set size turns a long search into a decision.
- Fix options:
  - **Guard (planned for wave 2)** [planned]: Pause for a scope check after a set number of tokens without a commit.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-3:45` 09:36 model_turn  (unknown)
  - `demo-3:44` 09:34 Read src/cart/total.ts (ok)
  - `demo-3:43` 09:33 Read docs/money.md (ok)

### Redone work (rework)

The run returned to an earlier stage, so that stage was entered more than once.

- Count: 70 in 6 sessions (70 in 26 tasks)
- Lost time: 1m 10s · Tokens: 0
- Why chain (rule template):
  1. The work Redone work (rework): 70 steps across 6 sessions.
  2. A stage is finished when its output is accepted; going back means the output was not accepted or was wrong.
  3. Each return repeats steps that were already paid for.
  4. The cause is usually a gap in the earlier stage's output that only showed up later.
  5. Checking the output before leaving a stage moves the discovery earlier, when it is cheaper.
- Fix options:
  - **Guard (planned for wave 2)** [planned]: Ask before going back to an earlier stage.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-6:32` 09:38 stage_move  (unknown)
  - `demo-6:25` 09:28 stage_move  (unknown)
  - `demo-6:12` 09:01 stage_move  (unknown)

### Going in circles (loops)

The same step ran repeatedly within one task and kept failing.

- Count: 5 in 2 sessions (5 in 26 tasks)
- Lost time: 55s · Tokens: 0
- Why chain (rule template):
  1. Going in circles (loops): 5 steps across 2 sessions.
  2. A step that fails and is repeated unchanged fails the same way unless something differs between attempts.
  3. Nothing in the repeats changed the cause, so each run cost time and tokens and gave no new information.
  4. The loop ends only when the model changes its approach or someone stops it.
  5. A rule that stops after two failures forces that change earlier.
- Fix options:
  - **Guard (planned for wave 2)** [planned]: Stop a step after two failed runs and ask.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-4:21` 09:01 Bash pytest (ok)
  - `demo-4:16` 09:01 Bash pytest (fail)
  - `demo-4:11` 09:00 Bash pytest (fail)

### Wrong file or lost context

After a handoff (a compaction or an agent return), a failed call, a correction or files read again follow within 5 calls.

- Count: 4 in 1 session (4 in 26 tasks)
- Lost time: 25s · Tokens: 0
- Why chain (rule template):
  1. After a handoff or compaction, the work hit trouble within a few steps (Wrong file or lost context: 4 steps across 1 session).
  2. A handoff or compaction drops detail the model had: which files were changed, which branch it was on, what the last test said.
  3. The model then acts on a memory that is partly gone, so it edits or reads the wrong file, or repeats work.
  4. The trouble shows as a failed step, a correction from you, or files read again.
  5. Checking the changed files, the branch and the last test result right after the handoff rebuilds what was lost.
- Fix options:
  - **Guard (planned for wave 2)** [planned]: After a handoff, list the changed files and the branch before the first edit.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-2:56` 09:32 Read src/server/api.ts (ok)
  - `demo-2:46` 09:21 Read src/server/api.ts (ok)
  - `demo-2:28` 09:04 Bash pytest (fail)

### Syntax errors in edits

An edit to a file is followed within 3 steps by a failed check, and then by another edit of the same file within 3 steps.

- Count: 3 in 3 sessions (3 in 26 tasks)
- Lost time: 9s · Tokens: 0
- Why chain (rule template):
  1. An edit to page.tsx left the file in a state the language could not read.
  2. The next check failed, so 3 steps were spent on one slip.
  3. Everything after a failed check sits on a file that does not work, so the fix has to come first.
  4. The model edited the same file again, which means the first edit was not checked when it was made.
  5. A check that runs right after every edit would have caught it at the cost of one step instead of three.
- Fix options:
  - **Check each edited file with a hook** (.claude/settings.json): A hook runs a syntax check on every file Claude edits and shows the error straight away.
  - **Guard (planned for wave 2)** [planned]: Hold the next step until the edited file parses.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-5:22` 09:12 Edit src/cart/page.tsx (ok)
  - `demo-3:22` 09:11 Edit src/server/pay.ts (ok)
  - `demo-1:40` 09:50 Edit src/cart/page.tsx (ok)

### Tool error

A tool call failed and returned an error, so its friction record has the kind tool_error.

- Count: 2 in 2 sessions (2 in 26 tasks)
- Lost time: 6s · Tokens: 0
- Why chain (rule template):
  1. The call to Bash (Bash) failed.
  2. A failed call returns an error instead of a result, so the step produced nothing.
  3. Common causes are a wrong path or argument, a missing file, or a command that does not exist here.
  4. Calling again without reading the error repeats the failure.
  5. Reading the error first, or checking that the file or command exists, turns a retry into a fix.
- Fix options:
  - **Guard (planned for wave 2)** [planned]: Block an identical repeat of a call that just failed.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-3:28` 09:12 Bash  (fail)
  - `demo-2:50` 09:21 Bash  (fail)

### Permission denial

A tool call was denied, so its friction record has the kind permission_denial.

- Count: 1 in 1 session (1 in 26 tasks)
- Lost time: 4s · Tokens: 0
- Why chain (rule template):
  1. The call to Bash (Bash) was denied.
  2. A denial means the permission rules did not cover this action, or you declined it.
  3. Repeating the call, or going round the denial, cannot work without a change to the rules or a new approach.
  4. Each denied call still cost a step and interrupted the work.
  5. Allowing the safe, repeated actions in settings, or telling the model to ask instead of retry, removes the interruption.
- Fix options:
  - **Guard (planned for wave 2)** [planned]: Ask once and remember the answer instead of retrying a denied call.
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-2:21` 09:03 Bash  (fail)

### Hook block

A hook blocked the call, so its friction record has the kind hook_block.

- Count: 1 in 1 session (1 in 26 tasks)
- Lost time: 3s · Tokens: 0
- Why chain (rule template):
  1. A hook blocked the call to Bash (Bash).
  2. A hook is a rule you or a plugin set; a block means the action broke that rule.
  3. The block message names the rule, so the model can change the step instead of repeating it.
  4. Repeating the same step gets the same block.
  5. Telling the model the rule up front, in CLAUDE.md, avoids the blocked attempt.
- Fix options:
  - **Add a line to ~/.claude/CLAUDE.md** (~/.claude/CLAUDE.md): New wording: no recorded proposal covers this yet.
- Sample events:
  - `demo-4:9` 09:00 Bash  (fail)

## Ranked hotspots

| Rank | File | Confidence | Touches | Sessions | Trouble | Trouble/Touch | Tokens |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | `src/server/pay.ts` | Reliable | 20 | 5 | 4 | 0.20 | 0 |
| 2 | `src/cart/page.tsx` | Reliable | 15 | 4 | 3 | 0.20 | 0 |
| 3 | `src/server/api.ts` | Reliable | 13 | 4 | 2 | 0.15 | 0 |
| 4 | `src/cart/store.ts` | Reliable | 8 | 4 | 1 | 0.13 | 0 |
| 5 | `src/routes.ts` | Reliable | 11 | 4 | 1 | 0.09 | 0 |
| — | `src/cart/pay.tsx` | Low confidence | 1 | 1 | 3 | 3.00 | 0 |
| — | `src/cart/total.ts` | Low confidence | 11 | 2 | 2 | 0.18 | 0 |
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
| `demo-1` | Cart and checkout screens | feature/checkout | 62 | 5 | 1 | 2 | 57 (C) |
| `demo-2` | Card payments | feature/checkout | 78 | 5 | 1 | 3 | 54 (D) |
| `demo-3` | Fix rounding in totals | fix/rounding | 45 | 4 | 0 | 2 | 66 (C) |
| `demo-4` | Webhook retries and API | fix/webhooks | 49 | 4 | 1 | 2 | 61 (C) |
| `demo-5` | Discount coupons and tax | feature/coupons | 52 | 4 | 0 | 2 | 69 (C) |
| `demo-6` | Release 1.0 and deploy | main | 34 | 4 | 0 | 0 | 78 (B) |

## Weekly summary

| Week | Events | Tasks | Corrections | Score |
| --- | ---: | ---: | ---: | --- |
| 2026-11-30 | 140 | 10 | 2 | 56 (C) |
| 2026-12-07 | 146 | 12 | 1 | 66 (C) |
| 2026-12-14 | 34 | 4 | 0 | 78 (B) |

## Evidence references

Audit: 14 of 14 blocks backed by evidence.

- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-3.jsonl@21755`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-3.jsonl@21256`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-3.jsonl@20765`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-3.jsonl@20282`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-3.jsonl@19762`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-6.jsonl@15568`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-6.jsonl@12136`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-6.jsonl@5798`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-6.jsonl@2471`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-5.jsonl@24295`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-5.jsonl@20843`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-5.jsonl@18849`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-5.jsonl@16393`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-5.jsonl@14409`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-5.jsonl@12405`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-4.jsonl@9812`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-4.jsonl@7379`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-4.jsonl@4946`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@19905`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@16470`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@27891`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@22934`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@14028`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@11586`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-5.jsonl@10387`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-3.jsonl@10331`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-1.jsonl@19410`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-3.jsonl@13337`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@24898`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-2.jsonl@10594`
- `/tmp/tm-demo-2YkBor/events/demo-shop/demo-4.jsonl@3954`
