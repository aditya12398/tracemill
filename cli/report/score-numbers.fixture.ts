import { createHash } from 'node:crypto'

import type { ScoreResult } from '../score/score-result'
import type { ReportData } from './report-data'

type Scores = Pick<ReportData, 'score' | 'scoresByMode' | 'scoresByScope' | 'usualScore' | 'scoreExtras'>

/** every score of a report as text to compare: what the page shows and one digest over all scopes. Who decided (`settled`) is left out: it says how, not how much. */
export class ScoreNumbers {
  static of(data: Scores): { composite: number | null; success: (number | null)[]; digest: string; results: number } {
    const success = data.score?.axes.find((a) => a.axis === 'success')
    let results = 0
    const text = JSON.stringify([data.score, data.scoresByMode, data.scoresByScope, data.usualScore, data.scoreExtras], (key, value) => {
      if (key === 'settled') return undefined
      if (key === 'composite') results++
      return value
    })
    return { composite: (data.score as ScoreResult).composite, success: [success?.raw ?? null, success?.score ?? null, success?.n ?? null], digest: createHash('sha256').update(text).digest('hex').slice(0, 16), results }
  }
}
