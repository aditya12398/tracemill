import type { AxisId } from '../../../score/axis-id'
import { FixedGradeRule } from '../../../score/fixed-grade-rule'
import type { Grade } from '../../../score/grade-rule'
import { MIN_FINISHED_TASKS, SMALL_SAMPLE_BELOW } from '../../../score/score-limits'
import type { TaskMode } from '../../../score/task-mode'
import type { Trust } from '../../../score/trust'
import type { JudgeStatusSnapshot } from '../../report-data'

export interface GradeBand {
  sampleComposite: number
  sampleMinAxis: number
  label: string
}

export const GRADE_BANDS: GradeBand[] = [
  { sampleComposite: 85, sampleMinAxis: 60, label: '85 or more, and no area under 60' },
  { sampleComposite: 70, sampleMinAxis: 50, label: '70 or more, and no area under 50' },
  { sampleComposite: 55, sampleMinAxis: 0, label: '55 or more' },
  { sampleComposite: 40, sampleMinAxis: 0, label: '40 or more' },
  { sampleComposite: 39, sampleMinAxis: 0, label: 'under 40' },
]

export const SCORING_MODE_OPTIONS: Array<{ id: TaskMode | 'auto'; label: string }> = [
  { id: 'auto', label: 'Pick by task (default)' },
  { id: 'build', label: 'Build features' },
  { id: 'fix', label: 'Fix bugs' },
  { id: 'research', label: 'Research' },
  { id: 'ops', label: 'Set up and ops' },
]

export const METHOD_STEPS: Array<{ num: string; title: string; body: string }> = [
  { num: '1', title: 'Measure', body: 'We count what happened: loops, failures, tokens, tests.' },
  { num: '2', title: 'Compare', body: 'Each number is compared with your own usual, so 100 means your best and 0 your worst.' },
  { num: '3', title: 'Weight', body: 'Six areas. How much each counts depends on the kind of work.' },
  { num: '4', title: 'Add up', body: 'The areas add to one score out of 100.' },
]

export const METHOD_IDEAS: Array<{ title: string; body: string }> = [
  { title: 'Lighthouse (Google)', body: 'Turns each measurement into 0 to 100 against a reference, then takes a weighted average. Its calculator lets you change the weights.' },
  { title: 'SPACE (Microsoft Research, GitHub)', body: 'Judge work on several dimensions, never one number. This is why the score comes with six areas.' },
  { title: 'DORA (Google)', body: 'Measures outcomes and reliability, not busyness. Success, Reliability and Quality follow the same idea.' },
  { title: 'Credit scores', body: 'The factors and their weights are public, so you can see what to improve first.' },
]

export const BENCHMARK_CAVEATS: string[] = [
  "A public score depends on the harness around the model, so a vendor's number is not yours.",
  'Some benchmarks have been criticised for narrow tasks and leaked answers. Treat them as reference points, not predictions.',
  'The figures ship with each Tracemill release. Nothing is fetched while you work.',
]

export const BENCHMARK_AREA: Record<string, string> = {
  'swe-bench-verified': 'Success',
  'tau-bench': 'Reliability',
  'terminal-bench-2': 'Success',
  'metr-time-horizon': 'Autonomy',
}

export const BENCHMARK_GUIDE_STEPS: Array<{ num: string; title: string; body: string }> = [
  {
    num: '1',
    title: 'They are different tests',
    body: 'Public numbers come from a fixed lab exam. Your numbers come from your own tasks — different size, repo, and tools. Do not read 91% vs 40% as beating the lab score.',
  },
  {
    num: '2',
    title: 'Use the gap to inspect your setup',
    body: 'A strong model with frequent loops or low reliability on your tasks usually points to your harness (CLAUDE.md, hooks, tests, or prompts) rather than the model itself.',
  },
  {
    num: '3',
    title: 'Judge changes by your own trend',
    body: 'Treat the public column as a rough reference only. After editing a hook or rule, compare your own score week over week to see if work actually got smoother.',
  },
]

export const BENCHMARK_INTERPRET: Record<string, string> = {
  'swe-bench-verified': 'Whether tasks pass their checks. Compare against your own usual week, not raw lab %.',
  'tau-bench': 'Whether it gets things right consistently across repeated tries — not just once by luck.',
  'terminal-bench-2': 'How smoothly shell/CLI tasks finish end to end. Your score is 0–100 (70 ≈ your usual).',
  'metr-time-horizon': 'How long a task runs alone before needing help. Low Autonomy points to frequent prompts or blocks.',
}

export const BENCHMARK_SHORT_INTERPRET: Record<string, string> = {
  'swe-bench-verified': 'Did tasks pass checks? Not a direct % match to lab tasks.',
  'tau-bench': 'Consistent across retries, not one lucky run.',
  'terminal-bench-2': '0–100 vs your usual (70 ≈ normal).',
  'metr-time-horizon': 'How long runs go without stopping for you.',
}

export const SCORE_WORDS = {
  earlyEstimateTitle: 'Early estimate',
  smallSampleTitle: 'Small sample',
  judgeOffNote: 'The AI judge is off, so the AI-judged parts are left out.',
  selfPreferenceTitle: 'Self-preference note',
  selfPreferenceBody:
    'Using Claude judging Claude carries a self-preference risk: a model family can rate its own outputs more kindly than another judge would. We show the 30-sample tested result next to each judge so you can see how well it agrees with human labels, and you can switch to a local open model or another judge in Settings at any time.',
  nerdFormulaAxis: 'axis_i = curve(x_i, your 30-day history)   0 to 100',
  nerdFormulaScore: 'score = sum(w_i * axis_i) / sum(w_i)   w_i set by mode, axes with data only',
  nerdDraftNote: 'The curve and weights are a draft until Backend design.',
  gradesDraftNote: 'The cut-offs are our draft, not learned from data yet. We check them against your own ranking, and against pooled data once it exists.',
  weightsCaption: 'These weights are our first guess, shown openly. We check them against your own ranking of sessions.',
  benchmarkNerdLine: 'For nerds: step labels +1 / 0 / -1 (AgentProcessBench, 1,000 runs); decision judge with escalate-when-unsure (JEV style).',

  earlyEstimateBody(finishedTotal: number, neededTotal = MIN_FINISHED_TASKS): string {
    return `A normal score needs ${neededTotal} finished tasks across your projects. You have ${finishedTotal}, so this one uses typical values for the rest. It firms up as you work.`
  },

  smallSampleBody(inScope: number, neededScope = SMALL_SAMPLE_BELOW): string {
    return `This scope has fewer than ${neededScope} tasks (${inScope}). Add more tasks to make this score steadier.`
  },

  deltaText(composite: number, usual: number): string {
    const diff = Math.round(composite) - Math.round(usual)
    if (diff > 0) return `${diff} points above your usual ${Math.round(usual)}`
    if (diff < 0) return `${Math.abs(diff)} points below your usual ${Math.round(usual)}`
    return `about the same as your usual ${Math.round(usual)}`
  },

  trustWord(trust: Trust, judgeId: string | null, rough: boolean): string {
    if (trust === 'counted') return judgeId ? 'counted + AI-judged' : 'counted'
    if (trust === 'checked') return judgeId ? (rough ? 'checked + AI, rough' : 'checked + AI') : 'checked'
    return rough ? 'AI-judged, rough' : 'AI-judged'
  },

  trustHeading(trust: Trust): string {
    if (trust === 'counted') return 'Counted'
    if (trust === 'checked') return 'Checked'
    return 'AI-judged'
  },

  axisSummary(axis: AxisId): string {
    const map: Record<AxisId, string> = {
      success: 'Share of tasks finished cleanly and verified by checks or tests.',
      reliability: 'How often tool calls and repeated runs succeed without surprises.',
      focus: 'How tightly steps stayed on the task goal without loops or redone work.',
      efficiency: 'Time and token use compared with your usual pace.',
      autonomy: 'How long runs proceeded smoothly before needing a prompt or reply.',
      quality: 'Code and output quality across recorded edits and checks.',
    }
    return map[axis]
  },

  axisMissingNote(axis: AxisId): string {
    if (axis === 'autonomy') return 'Autonomy needs permission and response-time signals. Turn them on in Settings ›'
    return 'Not enough recorded data for this area yet.'
  },

  gradeRows(): Array<{ grade: Grade; label: string }> {
    const rule = new FixedGradeRule()
    return GRADE_BANDS.map((band) => ({
      grade: rule.grade(band.sampleComposite, [band.sampleMinAxis]),
      label: band.label,
    }))
  },

  judgeTestLine(judge: JudgeStatusSnapshot): string {
    const active = judge.rows.find((r) => r.id === judge.active)
    if (!active || active.testedRight === null || active.testedOf === null) return 'Not tested yet'
    return `Tested on ${active.testedOf} samples: ${active.testedRight} right (want 29)`
  },

  isJudgeRough(judge: JudgeStatusSnapshot): boolean {
    const active = judge.rows.find((r) => r.id === judge.active)
    if (!active || active.testedRight === null) return true
    return active.testedRight < 29
  },

  formatTokens(tokens: number): string {
    if (tokens >= 1000) return `${Math.round(tokens / 1000)}k`
    return String(tokens)
  },

  safeHttpsUrl(url: string): string | null {
    return url.startsWith('https://') ? url : null
  },
}
