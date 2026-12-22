import type { JudgeStatusSnapshot } from '../report-data'

export type JudgeConsent = 'not-asked' | 'yes' | 'no' | 'unknown'
export type JudgeTested = 'untested' | 'passed' | 'failed' | 'unknown'

export interface JudgeTrustState {
  consent: JudgeConsent
  tested: JudgeTested
  rubricVersion: string | null
}

export interface JudgeAnswerRow {
  answer: 'yes' | 'no' | 'unsure'
  rubricVersion?: string | null
}

export interface JudgeAnswersByVersion {
  counts: { yes: number; no: number; unsure: number }
  /** true when answers from older rule versions were left out */
  olderLeftOut: boolean
}

const CONSENTS: JudgeConsent[] = ['not-asked', 'yes', 'no']
const TESTS: JudgeTested[] = ['untested', 'passed', 'failed']
const PASS_AT = 29

/** Client-only reading of optional trust fields on the judge snapshot. Missing fields stay unknown. */
export class JudgeTrust {
  static of(judge: JudgeStatusSnapshot): JudgeTrustState {
    const raw = judge as unknown as { consent?: unknown; tested?: unknown; rubricVersion?: unknown }
    const consent = CONSENTS.find((c) => c === raw.consent) ?? 'unknown'
    let tested: JudgeTested = TESTS.find((t) => t === raw.tested) ?? 'unknown'
    if (tested === 'unknown') tested = JudgeTrust.fromActiveRow(judge)
    const rubricVersion = typeof raw.rubricVersion === 'string' && raw.rubricVersion !== '' ? raw.rubricVersion : null
    return { consent, tested, rubricVersion }
  }

  /** the real test result the snapshot already carries for the active judge, when there is one */
  private static fromActiveRow(judge: JudgeStatusSnapshot): JudgeTested {
    const row = judge.rows.find((r) => r.id === judge.active)
    if (!row || row.testedRight === null || row.testedOf === null) return 'unknown'
    return row.testedRight >= PASS_AT ? 'passed' : 'failed'
  }

  /** newest rubric version's answers only; null when no per-answer version data exists */
  static answersByVersion(judge: JudgeStatusSnapshot): JudgeAnswersByVersion | null {
    const rows = (judge as unknown as { answerRows?: unknown }).answerRows
    if (!Array.isArray(rows)) return null
    const versioned = (rows as JudgeAnswerRow[]).filter((r) => typeof r.rubricVersion === 'string' && r.rubricVersion !== '')
    if (versioned.length === 0) return null
    const versions = [...new Set(versioned.map((r) => r.rubricVersion as string))]
    if (versions.length < 2) return null
    const newest = versions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop() as string
    const counts = { yes: 0, no: 0, unsure: 0 }
    for (const r of versioned) if (r.rubricVersion === newest) counts[r.answer] += 1
    return { counts, olderLeftOut: true }
  }
}
