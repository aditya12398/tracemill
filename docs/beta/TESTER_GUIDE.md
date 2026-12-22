# Testing Tracemill 1.0.0 beta

Tracemill records how Claude Code works on your machine and shows where it loses time: loops, repeated failures, files that keep causing trouble. Recording and viewing call no model and cost 0 tokens. Your logs stay in `~/.claude/pipeline`.

You need Node 18 or newer, Claude Code, and bun for the report (the installer offers to add it).

## 1. Install (5 minutes)

```
npx tracemill@beta
```

Say yes when it offers to read your past sessions. You then have a report right away. Start a new Claude Code session afterwards, so new work is recorded.

## 2. Look at your report

The installer prints where the program is. From that folder:

```
bun cli/main.ts report <project>    # writes the page and prints where it is
bun cli/main.ts gaps <project>      # the mistakes that keep coming back
```

`<project>` is the name of the folder you work in. A wrong name lists the right ones.

## 3. Use it for a week

Work as usual. If you want to go further:

- `guards <project>` shows checks that fit your mistakes. `--watch <guard>` only counts and changes nothing.
- `undo` lists what you installed; `undo <id>` takes one back.
- The AI check is off. It sends step data to a model only after you say yes.

## 4. Tell us

Open an issue at https://github.com/ytann/tracemill/issues, or reply to whoever invited you. Leave out private text; screenshots of the page can show file names and requests.

1. In your own words, what does Tracemill do?
2. Which number did you not believe, and why?
3. Did the score feel fair for your work?
4. Was a suggested fix sensible? Would you use it?
5. Did it show a problem you did not know about?
6. Which words were unclear?
7. What was slow, broken or ugly? What did you do just before?
8. What would make you use it every week, or remove it?

If something breaks, run `bun cli/main.ts doctor`, read the output, and include it.

## Known limits

- Sessions recorded before this version show why steps failed only after `bun cli/main.ts backfill <project folder>`.
- A score from fewer than 20 finished tasks is an early estimate.
- `prove` and `lab` run your agent many times and cost tokens. They are for people who want to test a guard properly.
- Tested on Linux. macOS and Windows are less tried.

## Remove it

`bun cli/main.ts forget <project>` shows what it would delete for one project; add `--yes` to delete it. `npx tracemill@beta uninstall` removes the program. See [uninstall](https://github.com/ytann/tracemill/blob/v1.0.0-beta.1/docs/uninstall.md).
