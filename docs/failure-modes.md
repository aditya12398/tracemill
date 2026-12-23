# Failure modes

Taxonomy v1: seven failure modes that each step of a session can show. Each mode is a rule over the recorded steps. The rules reuse the existing flag detectors (loop, rework, high cost, handoff gap) and the friction kinds set at record time. A step takes at most one mode: the first in the priority order below that hits it. A step that matches no rule stays unclassified.

## Known difference

The rules read stored steps, not full events. A step has no test counts, so the high-cost check cannot see a rise in tests passed. A stretch still counts as yielding on a commit, a stage move or a successful Edit or Write, so the spend list can be slightly more than on full events.

## 1. Syntax errors in edits

- Id: `syntax_edit`
- Rule: An edit to a file is followed within 3 steps by a failed check, and then by another edit of the same file within 3 steps.
- Example: An Edit to a.ts was followed by a failed tsc and another Edit to a.ts.
- Why:
  - An edit to {target} left the file in a state the language could not read.
  - The next check failed, so {count} steps were spent on one slip.
  - Everything after a failed check sits on a file that does not work, so the fix has to come first.
  - The model edited the same file again, which means the first edit was not checked when it was made.
  - A check that runs right after every edit would have caught it at the cost of one step instead of three.
- Hand-check: not yet checked

## 2. Permission denial

- Id: `permission_denial`
- Rule: A tool call was denied, so its friction record has the kind permission_denial.
- Example: A Bash call to git push was denied by the permission rules.
- Why:
  - The call to {tool} ({target}) was denied.
  - A denial means the permission rules did not cover this action, or you declined it.
  - Repeating the call, or going round the denial, cannot work without a change to the rules or a new approach.
  - Each denied call still cost a step and interrupted the work.
  - Allowing the safe, repeated actions in settings, or telling the model to ask instead of retry, removes the interruption.
- Hand-check: not yet checked

## 3. Hook block

- Id: `hook_block`
- Rule: A hook blocked the call, so its friction record has the kind hook_block.
- Example: A hook blocked a Bash call before it ran.
- Why:
  - A hook blocked the call to {tool} ({target}).
  - A hook is a rule you or a plugin set; a block means the action broke that rule.
  - The block message names the rule, so the model can change the step instead of repeating it.
  - Repeating the same step gets the same block.
  - Telling the model the rule up front, in CLAUDE.md, avoids the blocked attempt.
- Hand-check: not yet checked

## 4. Tool error

- Id: `tool_error`
- Rule: A tool call failed and returned an error, so its friction record has the kind tool_error.
- Example: An Edit call failed and returned an error.
- Why:
  - The call to {tool} ({target}) failed.
  - A failed call returns an error instead of a result, so the step produced nothing.
  - Common causes are a wrong path or argument, a missing file, or a command that does not exist here.
  - Calling again without reading the error repeats the failure.
  - Reading the error first, or checking that the file or command exists, turns a retry into a fix.
- Hand-check: not yet checked

## 5. Trouble after a reset

- Id: `wrong_file`
- Rule: After the conversation was compacted or a helper agent reported back, a failed call, a correction or files read again came within 5 calls.
- Example: A failed call came within 5 calls after a compaction.
- Why:
  - Within a few steps after a reset, the work hit trouble, {count} times.
  - A reset drops detail the model had: which files were changed, which branch it was on, what the last test said.
  - The model then acts on a memory that is partly gone, so it edits or reads the wrong file, or repeats work.
  - The trouble shows as a failed step, a correction from you, or files read again.
  - Checking the changed files, the branch and the last test result right after a reset rebuilds what was lost.
- Hand-check: not yet checked

## 6. Repeated failing step (retries)

- Id: `loop`
- Rule: The same step ran 3 times or more in one task and failed at least twice. Each failed run counts once, here or under a pattern higher in this list. The test loop on Work counts every test run after a failure instead.
- Example: `bun test` ran 4 times in a row and failed 3 times.
- Why:
  - {count} failed runs came from a step that kept failing in its task.
  - A step that keeps failing usually fails the same way until the approach changes.
  - Each failed run cost its time again, and the agent's replies around it cost tokens.
  - The repeats end only when the model changes its approach or someone stops it.
  - A rule that stops after two failures forces that change earlier.
- Hand-check: not yet checked

## 7. Redone work (rework)

- Id: `rework`
- Rule: The work went back to a stage it had already been in before the next commit. A new piece of work after a commit starting the stages again is not rework.
- Example: The Specs stage was entered again after the Plan stage.
- Why:
  - The run went back to an earlier stage {count} times.
  - A stage is finished when its output is accepted; going back means the output was not accepted or was wrong.
  - Each return repeats steps that were already paid for.
  - The cause is usually a gap in the earlier stage's output that only showed up later.
  - Checking the output before leaving a stage moves the discovery earlier, when it is cheaper.
- Hand-check: not yet checked

## Priority, rebuild and unclassified

- Priority order: syntax_edit, permission_denial, hook_block, tool_error, wrong_file, loop, rework. A step in several findings gets the first mode in this order.
- One mode per step: each step holds one `failure_mode_id`. A step that matches no rule keeps an empty id and shows as "Unclassified".
- Rebuild: a step keeps the mode it was given. After a rule changes, delete and rebuild the database (task 04 restore) and run the assignment again.

## Spend

Spend is not a failure mode. A task that used more than the token or time limit with no commit, stage move or accepted edit is listed as spend, with its tokens and time. The list shows the twenty costliest tasks in the report. The steps keep no mode for spend, so it does not count against a failure mode.
