import type { JudgeVerdict } from './judge-adapter'
import type { Candidate, CandidateSource } from './candidate-source'
import { SAMPLE_TARGET } from './judge-sample'
import type { JudgeSampleStore } from './judge-sample-store'
import { JudgeText } from './judge-text'

export interface MarkerIo { out: (s: string) => void; readLine: () => Promise<string | null>; now: () => number }

const ANSWERS: Record<string, JudgeVerdict> = { y: 'yes', n: 'no', u: 'unsure' }
const MAX_WRONG = 3

/** the interactive marking of 30 steps; every answer is saved at once */
export class JudgeMarker {
  constructor(private readonly store: JudgeSampleStore, private readonly source: CandidateSource, private readonly io: MarkerIo) {}

  async run(): Promise<number> {
    const { out } = this.io
    const ids = new Set((await this.store.load()).map((s) => s.id))
    let marked = ids.size
    if (marked >= SAMPLE_TARGET) {
      out('30 of 30 steps are already marked. Run: tracemill judge test')
      return SAMPLE_TARGET
    }
    out(`Mark 30 steps once. ${marked} of 30 marked. For each step answer: y = it served the goal, n = it did not, u = unsure, s = skip, q = save and quit. Every answer is saved at once.`)
    const skipped = new Set<string>()
    let wrong = 0
    for (;;) {
      const list = this.source.candidates(new Set([...ids, ...skipped]), 10)
      if (list.length === 0) {
        out(`No more steps to show. ${marked} of 30 marked.`)
        return marked
      }
      for (const c of list) {
        this.show(c, marked)
        for (;;) {
          const line = await this.io.readLine()
          const a = line === null ? 'q' : line.trim().toLowerCase()
          if (a === 'q') return this.stop(marked)
          if (a === 's') { skipped.add(c.step.id); wrong = 0; break }
          const verdict = ANSWERS[a]
          if (verdict === undefined) {
            out('Answer y, n, u, s or q.')
            if (++wrong >= MAX_WRONG) return this.stop(marked)
            continue
          }
          wrong = 0
          await this.store.add({
            id: c.step.id, project: c.project, prompt_head: c.prompt_head, stage: c.step.stage, goal: c.goal,
            step: c.step, expected: verdict, marked_at: this.io.now(),
          })
          ids.add(c.step.id)
          marked++
          break
        }
        if (marked >= SAMPLE_TARGET) {
          out('30 of 30 marked. Run: tracemill judge test')
          return marked
        }
      }
    }
  }

  private stop(marked: number): number {
    this.io.out(`${marked} of 30 marked. Run judge mark again to continue.`)
    return marked
  }

  private show(c: Candidate, marked: number): void {
    const t = (s: string) => JudgeText.clean(s)
    const s = c.step
    const files = s.files.length > 0 ? s.files.map(t).join(', ') : '(none)'
    this.io.out([
      `[${marked + 1}/30] project: ${t(c.project)}`,
      `task: ${t(c.prompt_head) || '(unknown)'}`,
      `goal: ${t(c.goal)}`,
      `step: ${t(s.stage)} | ${t(s.tool)} ${t(s.cmd_head)} ${t(s.cmd_sub)} | outcome ${t(s.outcome)} | files ${files}`,
      'Served the goal? [y/n/u/s/q]',
    ].join('\n'))
  }
}
