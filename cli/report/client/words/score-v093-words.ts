import { MIN_FINISHED_TASKS } from '../../../score/score-limits'

export const SCORE_V093_WORDS = {
  question: 'How am I doing?',
  methodLink: 'How is this worked out?',
  causesLink: 'What causes it?',
  trendHeading: 'Trend over weeks',
  trendMinWeeks: 3,
  trendNote(n: number): string {
    return `Trend appears after ${this.trendMinWeeks} weeks with scores (${n} so far).`
  },
  notMeasured: 'Not measured yet',
  noDataYet: 'no data yet',
  notUsedInMode: 'not used in this mode',
  successNoEvidence: 'No commit or test result was recorded, so finishing cannot be checked.',
  successNoData: 'needs commits, recorded from 0.9.0-beta.2',
  smallSample: 'small sample',
  legendPoor: 'poor, under 50',
  legendMid: 'needs work, 50 to 69',
  legendGood: 'good, 70 and up',
  legendUsual: '| your usual',
  levelWithUsual: 'level with usual',
  pullsDownHeading: 'What pulls it down',
  nothingPullsDown(label: string): string {
    return `No single pattern pulls ${label} down.`
  },
  reliabilityPulls(failed: number, repeated: number): string | null {
    const parts = [failed > 0 ? `${failed} failed ${failed === 1 ? 'step' : 'steps'}` : '', repeated > 0 ? `${repeated} repeated after a failure` : ''].filter(Boolean)
    return parts.length === 0 ? null : `${parts.join(', ')}. See Diagnostics for the causes.`
  },
  sourceHeading(label: string, score: number): string {
    return `Where ${label} ${score} comes from:`
  },
  /** "26 steps, counted from your logs" or "… and judged by the AI check" */
  sourceLine(n: number, trustWord: string): string {
    const how = trustWord === 'counted' ? 'counted from your logs' : trustWord
    return `${n} ${n === 1 ? 'step' : 'steps'}, ${how}.`
  },
  notEnoughData: 'Not enough recorded data yet.',
  emptyTitle: 'Not scored yet.',
  emptyBody(neededTotal: number | null, finishedTotal: number | null): string {
    const needed = neededTotal ?? MIN_FINISHED_TASKS
    const start = `Scores start after ${needed} tasks with an end.`
    return finishedTotal === null ? start : `${start} You have ${finishedTotal}.`
  },
  headline(composite: number, grade: string | null, usual: number | null, weakest: string | null): string {
    const rounded = Math.round(composite)
    let text = grade !== null ? `${rounded}, a ${grade}` : `${rounded}`
    if (usual !== null) {
      const diff = rounded - Math.round(usual)
      if (diff > 0) text += `, and ${diff} ${diff === 1 ? 'point' : 'points'} above your usual ${Math.round(usual)}`
      else if (diff < 0) text += `, and ${Math.abs(diff)} ${diff === -1 ? 'point' : 'points'} below your usual ${Math.round(usual)}`
      else text += `, level with your usual ${Math.round(usual)}`
    }
    text += '.'
    if (weakest !== null) text += ` ${weakest} is holding you back.`
    return text
  },
  subLine(inScope: number, earlyEstimate: boolean): string {
    return earlyEstimate ? `Early estimate: ${inScope} tasks.` : `Based on ${inScope} tasks.`
  },
}
