import { Dom } from '../../../viewer/client/dom'
import { ReportRouter } from '../report-router'
import { NumberRow } from '../ui/templates/number-row'
import type { BigNumber } from '../ui/templates/template-types'
import { HARNESS_GROWTH_WORDS as W } from '../words/harness-growth-words'
import { FixGain } from './fix-gain'
import type { HarnessData, HarnessFix } from './harness-data'

/** The picked fix beside the growth chart: what it changed, what was expected of it and how it got there. */
export class GrowthFix {
  /** the fix asked for, else the one still in use with the largest measured gain */
  static pick(data: HarnessData, asked: string | undefined): HarnessFix | null {
    const shown = data.fixes.filter((f) => f.addedRound !== null)
    const found = shown.find((f) => f.id === asked)
    if (found) return found
    const gain = (f: HarnessFix): number => GrowthFix.points(data, f) ?? -Infinity
    const inUse = shown.filter(GrowthFix.inUse)
    const from = inUse.length ? inUse : shown
    return from.reduce<HarnessFix | null>((best, f) => (best === null || gain(f) > gain(best) ? f : best), null)
  }

  static render(data: HarnessData, fix: HarnessFix, query: Record<string, string>): HTMLElement {
    const F = W.fix
    const gain = FixGain.of(data, fix)
    const state = GrowthFix.inUse(fix) ? F.inUse : fix.removedRound !== null ? `${W.removedIn} ${fix.removedRound}` : F.notInUse
    const share = (value: number | null, label: string, hint: string): BigNumber =>
      ({ value: value === null ? '' : `${Math.round(value * 100)}%`, missing: value === null, label, hint })
    const box = Dom.el('section', { class: 'tm-hg-fix tm-scroll-own', 'aria-label': fix.title },
      Dom.el('h3', { class: 'tm-h2' }, fix.title),
      Dom.el('p', { class: 'tm-hg-meta' }, `${F.added(fix.addedRound as number)} · ${state}`),
      NumberRow.render([share(gain.before, F.before, F.beforeHint), share(gain.after, F.after, F.afterHint)]))
    if (fix.predicted) GrowthFix.add(box, ...GrowthFix.part(F.expected, `${fix.predicted}.`))
    GrowthFix.add(box, ...GrowthFix.part(F.happened, GrowthFix.happened(data, fix)))
    if (fix.story.length) GrowthFix.add(box, Dom.el('h4', { class: 'tm-hg-h' }, F.story), GrowthFix.story(fix))
    box.appendChild(Dom.el('p', { class: 'tm-hg-code' },
      Dom.el('a', { href: ReportRouter.link('problems', 'mistakes', fix.id, query) }, F.code)))
    return box
  }

  private static add(box: HTMLElement, ...kids: HTMLElement[]): void {
    for (const kid of kids) box.appendChild(kid)
  }

  private static inUse(fix: HarnessFix): boolean {
    return fix.status === 'proven' || fix.status === 'enforced'
  }

  /** the gain in whole points, from the same rounded shares the page shows; null when either side was not measured */
  private static points(data: HarnessData, fix: HarnessFix): number | null {
    const { before, after } = FixGain.of(data, fix)
    return before === null || after === null ? null : Math.round(after * 100) - Math.round(before * 100)
  }

  private static part(title: string, text: string): HTMLElement[] {
    return [Dom.el('h4', { class: 'tm-hg-h' }, title), Dom.el('p', { class: 'tm-hg-text' }, text)]
  }

  private static happened(data: HarnessData, fix: HarnessFix): string {
    const points = GrowthFix.points(data, fix)
    if (points === null) return W.fix.notMeasured
    const said = /([+−-]?\d+) to ([+−-]?\d+) points/.exec(fix.predicted)
    if (!said) return `${W.fix.change(points)}.`
    const [lo, hi] = [said[1]!, said[2]!].map((n) => Number(n.replace('−', '-')))
    const range = points < lo! ? 'below' : points > hi! ? 'above' : 'inside'
    return `${W.fix.change(points)}, ${W.fix.range[range]}.`
  }

  /** one line per round; what happened in the same round reads as one */
  private static story(fix: HarnessFix): HTMLElement {
    const rounds = new Map<number, string[]>()
    for (const s of fix.story) rounds.set(s.round, [...(rounds.get(s.round) ?? []), s.note || s.stage])
    return Dom.el('dl', { class: 'tm-hg-story' }, ...[...rounds].flatMap(([round, notes]) => [
      Dom.el('dt', { class: 'tm-hg-when' }, `${W.roundWord} ${round}`),
      Dom.el('dd', { class: 'tm-hg-note' }, notes.join(', ')),
    ]))
  }
}
