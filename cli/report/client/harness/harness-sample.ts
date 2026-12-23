import type { ProcessEvent } from '../../../../hooks/process/event'
import type { HarnessData, HarnessFix, HarnessRange, HarnessRound } from './harness-data'

const TASKS = 12
const RUNS = 3
const DAY_MS = 86_400_000
const START = Date.UTC(2026, 11, 1, 9)

/** Made-up harness data for the Harness pages when no real data exists. Always shown with a "Sample data" label. */
export class HarnessSample {
  static data(): HarnessData {
    return {
      source: 'sample',
      model: 'a small model',
      harness: 'Example agent',
      baseline: { label: 'Agent with no fixes', finished: HarnessSample.range(0.18, 0.04) },
      byHand: { label: 'Built by hand', finished: HarnessSample.range(0.58, 0.05) },
      rounds: HarnessSample.rounds(),
      fixes: HarnessSample.fixes(),
      gaps: [
        { id: 'g1', failure: 'Edit left a file that does not parse', part: 'guard', basis: 'replay', occurrences: 21, tasksHit: 16, tasksLost: 14, tokensSpent: 182_000, runs: ['r2-t3', 'r2-t5', 'r2-t8', 'r3-t1', 'r3-t4', 'r3-t9', 'r3-t11', 'r4-t2', 'r4-t6'] },
        { id: 'g2', failure: 'Ran the whole test suite for one change', part: 'tool', basis: 'replay', occurrences: 31, tasksHit: 12, tasksLost: 9, tokensSpent: 96_000, runs: ['r3-t2', 'r3-t6', 'r4-t1', 'r4-t3', 'r4-t7', 'r5-t2', 'r5-t8', 'r5-t10'] },
        { id: 'g3', failure: 'Edited the wrong file after work was passed to a helper', part: 'context', basis: 'switch-off', occurrences: 8, tasksHit: 7, tasksLost: 6, tokensSpent: 41_000, runs: ['r5-t1', 'r5-t4', 'r6-t3', 'r6-t5', 'r6-t9', 'r7-t2'] },
        { id: 'g4', failure: 'Did not read the file before editing', part: 'check', basis: 'observed', occurrences: 19, tasksHit: 11, tasksLost: null, tokensSpent: null, runs: [] },
        { id: 'g5', failure: 'Could not follow a 400-line plan', part: 'model-limit', basis: 'replay', occurrences: 4, tasksHit: 4, tasksLost: 4, tokensSpent: 63_000, runs: ['r8-t4', 'r8-t7', 'r9-t2', 'r9-t11'] },
      ],
      processBefore: { events: HarnessSample.process(true) },
      processAfter: { events: HarnessSample.process(false) },
    }
  }

  private static range(mean: number, spread: number): HarnessRange {
    return { mean, lo: Math.max(0, mean - spread), hi: Math.min(1, mean + spread), tasks: TASKS, runs: RUNS }
  }

  private static rounds(): HarnessRound[] {
    const finished = [0.18, 0.2, 0.27, 0.31, 0.38, 0.36, 0.47, 0.52, 0.55, 0.61]
    const tokens = [41_000, 38_000, 33_000, 30_000, 26_000, 27_000, 20_000, 17_000, 15_000, 12_000]
    const repeat = [0.34, 0.31, 0.3, 0.24, 0.2, 0.22, 0.15, 0.12, 0.1, 0.09]
    const code = [0, 0.02, 0.06, 0.09, 0.15, 0.15, 0.22, 0.28, 0.33, 0.37]
    const fixIds: string[][] = [[], [], ['tests-hint'], ['parse-check'], ['safe-edit'], ['read-first'], ['one-test'], ['tests-locked'], ['bug-to-test', 'file-map'], []]
    return finished.map((f, i) => ({
      round: i,
      at: START + i * DAY_MS,
      finished: HarnessSample.range(f, 0.04 + i * 0.002),
      lift: HarnessSample.range(f - 0.18, 0.05),
      tokensPerFinished: tokens[i],
      repeatRate: repeat[i],
      codeShare: code[i],
      learningTokens: i === 0 ? 0 : 34_000 + i * 500,
      fixIds: fixIds[i],
    }))
  }

  private static fixes(): HarnessFix[] {
    const f = (id: string, title: string, level: HarnessFix['level'], gap: HarnessFix['gap'], added: number, removed: number | null, before: number, after: number): HarnessFix => ({
      id, title, level, gap,
      status: removed !== null ? 'removed' : level >= 2 ? 'enforced' : 'proven',
      addedRound: added,
      removedRound: removed,
      predicted: removed !== null ? '+2 to +6 points on unseen tasks' : id === 'safe-edit' ? '+10 to +18 points on unseen tasks' : '+5 to +12 points on unseen tasks',
      observed: { seen: HarnessSample.range(after + 0.05, 0.04), unseen: HarnessSample.range(after, 0.04) },
      code: id === 'safe-edit' ? SAFE_EDIT : `// ${title}\nexport const ${id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())} = { level: ${level} }\n`,
      language: 'typescript',
      undoCommand: removed !== null ? null : `npx tracemill@beta harness remove ${id}`,
      evidence: [],
      story: [
        { stage: 'seen', round: Math.max(0, added - 2), note: 'seen in the logs of failed tasks' },
        { stage: 'understood', round: Math.max(0, added - 1), note: `unseen tasks finished: ${Math.round(before * 100)}% before` },
        { stage: 'built', round: added, note: 'written with its own tests' },
        ...(removed !== null
          ? [{ stage: 'removed' as const, round: removed, note: 'missed its predicted range twice' }]
          : [{ stage: 'proven' as const, round: added, note: `${Math.round(after * 100)}% after, inside the predicted range` }, ...(level >= 2 ? [{ stage: 'enforced' as const, round: added + 1, note: 'warns first, then acts' }] : [])]),
      ],
    })
    return [
      f('tests-hint', 'Hint: how tests run here', 1, 'context', 2, null, 0.2, 0.27),
      f('parse-check', 'Check: the file still parses', 2, 'check', 3, null, 0.27, 0.31),
      f('safe-edit', 'Safe edit tool', 3, 'guard', 4, null, 0.31, 0.47),
      f('read-first', 'Hint: read before editing', 1, 'context', 5, 6, 0.38, 0.36),
      f('one-test', 'Tool: run one test', 3, 'tool', 6, null, 0.36, 0.47),
      f('tests-locked', 'Guard: no edits to tests', 3, 'guard', 7, null, 0.47, 0.52),
      f('bug-to-test', 'Workflow: bug report to failing test', 4, 'tool', 8, null, 0.52, 0.55),
      f('file-map', 'Hint: map of long files', 1, 'context', 8, 9, 0.52, 0.55),
    ]
  }

  /** a few tasks walked the bare way (with test, fix, test loops) or the learned way */
  private static process(before: boolean): ProcessEvent[] {
    const out: ProcessEvent[] = []
    let n = 0
    const add = (task: string, tool: string, head = '', sub = '', ok = true, stage = 'Build'): void => {
      n += 1
      out.push({
        v: 1, run_id: before ? 'round-0' : 'round-9', session_id: `${before ? 'b' : 'a'}-${task}`, task_id: task,
        case: 'sample', stage, event_type: 'tool_call', raw_tool: tool, command_head: head, command_sub: sub,
        file_paths: tool === 'Bash' ? [] : ['src/app.ts'], actor: { kind: 'main', model: 'a small model', agent_type: 'main' },
        intent: '', outcome: { status: ok ? 'ok' : 'fail' }, tokens: { input: 0, output: 400, cache_read: 0, cache_write: 0 },
        duration_ms: 4000, commit_sha: '', source: 'live', approximate: false, ts: START + n * 5000, id: `s${before ? 'b' : 'a'}${n}`,
      } as ProcessEvent)
    }
    for (let t = 0; t < 6; t++) {
      const task = `t${t}`
      add(task, 'Read')
      add(task, 'Edit')
      const loops = before ? 3 : (t % 3 === 0 ? 1 : 0)
      for (let i = 0; i < loops; i++) {
        add(task, 'Bash', 'pytest', '', false, 'Test')
        add(task, 'Edit', '', '', true, 'Fix')
      }
      add(task, 'Bash', 'pytest', '', true, 'Test')
      add(task, 'Bash', 'git', 'commit', true, 'Ship')
    }
    return out
  }
}

const SAFE_EDIT = `// Refuse an edit that leaves the file unparseable.
export class SafeEdit implements Guard {
  readonly level = 3
  check(call: ToolCall): Verdict {
    if (call.tool !== 'edit') return Verdict.pass()
    const after = call.preview()
    const parsed = Parser.for(call.path).parse(after)
    if (parsed.ok) return Verdict.pass()
    return Verdict.refuse(
      \`\${call.path} would not parse: \${parsed.error}\`)
  }
}
`
