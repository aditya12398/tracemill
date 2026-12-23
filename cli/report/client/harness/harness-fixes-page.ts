import { Dom } from '../../../viewer/client/dom'
import { CliCommand } from '../cli-command'
import { CopyCommandBox } from '../copy-command-box'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { AnswerHeader } from '../ui/answer-header'
import { EmptyState } from '../ui/empty-state'
import { Motion } from '../ui/motion'
import { NextLink } from '../ui/next-link'
import { TerminalPanel, type TerminalSegment, type TerminalTone } from '../ui/terminal-panel'
import { HARNESS_FIXES_WORDS as W } from '../words/harness-fixes-words'
import type { HarnessData, HarnessFix } from './harness-data'
import { FixStory } from './fix-story'
import { HarnessFrame } from './harness-frame'

const EXT: Record<string, string> = { typescript: 'ts', javascript: 'js', python: 'py', bash: 'sh', shell: 'sh', sh: 'sh' }
const pct = (share: number): number => Math.round(share * 100)

interface Gain { before: number | null; after: number | null }

/** Harness · Fixes: did this lesson earn its place? */
export class HarnessFixesPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const view = HarnessFrame.open(host, ctx)
    if (view === null) return
    const data = view.data
    if (data.fixes.length === 0) {
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody }))
      // commands go in the copy box every other page uses, not inline in the sentence
      host.appendChild(Dom.el('p', { class: 'tm-muted' }, W.gapsLead))
      host.appendChild(CopyCommandBox.render(CliCommand.project('gaps', ctx.data.caseName)))
      host.appendChild(Dom.el('p', { class: 'tm-muted' }, W.guardsLead))
      host.appendChild(CopyCommandBox.render(CliCommand.project('guards', ctx.data.caseName)))
      host.appendChild(HarnessFrame.sampleLink(ctx))
      return
    }
    const fixes = [...data.fixes].sort((a, b) => (a.addedRound ?? Infinity) - (b.addedRound ?? Infinity))
    const fix = HarnessFixesPage.select(data, fixes, ctx.route.id)
    const gain = HarnessFixesPage.gain(data, fix)

    host.appendChild(AnswerHeader.render({ question: W.question, headline: HarnessFixesPage.headline(fix, gain), sub: HarnessFixesPage.sub(fix) }))
    host.appendChild(Dom.el('div', { class: 'tm-fixes' },
      HarnessFixesPage.rail(fixes, fix, ctx),
      Dom.el('div', { class: 'tm-fixes-detail' },
        Dom.el('section', { class: 'tm-fixes-col' }, Dom.el('h3', { class: 'tm-fixes-h' }, W.storyTitle), FixStory.render(fix)),
        HarnessFixesPage.codeColumn(fix),
        HarnessFixesPage.measuredColumn(fix, gain))))
    host.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('harness', 'growth', undefined, ctx.route.query))))
  }

  /** the fix named by the route, else the proven or enforced fix with the largest unseen gain, else the first */
  private static select(data: HarnessData, fixes: HarnessFix[], id: string | undefined): HarnessFix {
    const named = id === undefined ? undefined : fixes.find((f) => f.id === id)
    if (named) return named
    let best: HarnessFix | null = null
    let bestGain = -Infinity
    for (const f of fixes) {
      if (f.status !== 'proven' && f.status !== 'enforced') continue
      const g = HarnessFixesPage.gain(data, f)
      const d = g.before !== null && g.after !== null ? g.after - g.before : -Infinity
      if (best === null || d > bestGain) { best = f; bestGain = d }
    }
    return best ?? fixes[0]
  }

  /** before: the finished share of the round before the fix was added; after: its unseen result */
  private static gain(data: HarnessData, fix: HarnessFix): Gain {
    const prev = fix.addedRound === null ? undefined : data.rounds.find((r) => r.round === fix.addedRound! - 1)
    const before = prev?.finished ? prev.finished.mean : null
    const after = fix.observed.unseen ? fix.observed.unseen.mean : null
    return { before, after }
  }

  /** the predicted text is free text; only "+a to +b points" can be checked, anything else makes no inside/outside claim */
  private static range(fix: HarnessFix, before: number, after: number): 'inside' | 'outside' | null {
    const m = /(\d+(?:\.\d+)?)\s*to\s*\+?\s*(\d+(?:\.\d+)?)/.exec(fix.predicted)
    if (!m) return null
    const points = (after - before) * 100
    return points >= Number(m[1]) && points <= Number(m[2]) ? 'inside' : 'outside'
  }

  private static headline(fix: HarnessFix, g: Gain): string {
    if (fix.status === 'removed') return W.removed(fix.title, fix.removedRound, fix.story.length > 0 ? fix.story[fix.story.length - 1].note : '')
    if (g.before === null || g.after === null) return W.notMeasuredHeadline(fix.title)
    return W.gained(fix.title, pct(g.before), pct(g.after), HarnessFixesPage.range(fix, g.before, g.after))
  }

  private static sub(fix: HarnessFix): string {
    const kept = fix.status === 'removed' ? W.removedIn(fix.removedRound) : W.keptSince(fix.addedRound)
    const kind = fix.level === 3 ? (fix.gap === 'tool' ? 'tool' : 'guard') : (W.kinds[fix.level] ?? W.kinds[0])
    return W.sub(kind, fix.level, kept, fix.evidence.length)
  }

  private static rail(fixes: HarnessFix[], selected: HarnessFix, ctx: PageContext): HTMLElement {
    const items = fixes.map((f) => {
      const tone = f.status === 'enforced' || f.status === 'proven' ? 'good' : f.status === 'trial' || f.status === 'proposed' ? 'warn' : 'hollow-bad'
      const attrs: Record<string, string> = { class: f.id === selected.id ? 'tm-fixes-item selected' : 'tm-fixes-item', href: ReportRouter.link('harness', 'fixes', f.id, ctx.route.query) }
      if (f.id === selected.id) attrs['aria-current'] = 'true'
      return Dom.el('a', attrs,
        Dom.el('span', { class: `tm-fixes-dot ${tone}`, 'aria-hidden': 'true' }),
        Dom.el('span', { class: 'tm-fixes-item-body' },
          Dom.el('span', { class: 'tm-fixes-item-title' }, f.title),
          Dom.el('span', { class: 'tm-fixes-item-meta' }, W.railMeta(f.level, f.addedRound))))
    })
    return Dom.el('nav', { class: 'tm-fixes-rail', 'aria-label': W.railLabel }, ...items)
  }

  private static tone(line: string): TerminalTone {
    const t = line.trim()
    if (t.startsWith('//') || t.startsWith('#')) return 'muted'
    if (/refuse|deny|throw/i.test(t)) return 'bad'
    if (/\b(pass|ok)\b/i.test(t)) return 'good'
    return 'ink'
  }

  private static codeColumn(fix: HarnessFix): HTMLElement {
    const raw = fix.code.split('\n')
    if (raw.length > 1 && raw[raw.length - 1] === '') raw.pop()
    const lines: TerminalSegment[][] = raw.map((l) => [{ text: l, tone: HarnessFixesPage.tone(l) }])
    const term = TerminalPanel.render({ title: `.tracemill/fixes/${fix.id}.${EXT[fix.language] ?? fix.language}`, lines })
    Motion.onVisible(term.el, term.play)
    return Dom.el('section', { class: 'tm-fixes-col tm-fixes-code' },
      Dom.el('h3', { class: 'tm-fixes-h' }, W.codeTitle), term.el,
      Dom.el('p', { class: 'tm-fixes-evidence' }, W.evidenceLine(fix.evidence.length, fix.predicted)))
  }

  private static measuredColumn(fix: HarnessFix, g: Gain): HTMLElement {
    const col = Dom.el('section', { class: 'tm-fixes-col tm-fixes-measured' }, Dom.el('h3', { class: 'tm-fixes-h' }, W.measuredTitle))
    col.appendChild(Dom.el('p', { class: 'tm-fixes-label' }, W.unseenLabel))
    col.appendChild(Dom.el('p', { class: 'tm-fixes-pred' }, W.predicted(fix.predicted)))
    if (g.before !== null && g.after !== null) {
      const afterDot = Dom.el('span', { class: 'tm-fixes-mark after', 'aria-hidden': 'true' })
      const place = (share: number): void => { afterDot.setAttribute('style', `left: ${share * 100}%`) }
      place(Motion.reduced() ? g.after : g.before)
      col.appendChild(Dom.el('div', { class: 'tm-fixes-track', role: 'img', 'aria-label': `${W.beforeLabel(pct(g.before))}, ${W.afterLabel(pct(g.after))}` },
        Dom.el('span', { class: 'tm-fixes-mark before', style: `left: ${g.before * 100}%`, 'aria-hidden': 'true' }), afterDot))
      col.appendChild(Dom.el('p', { class: 'tm-fixes-values' },
        Dom.el('span', { class: 'tm-fixes-before' }, W.beforeLabel(pct(g.before))),
        Dom.el('span', { class: 'tm-fixes-after' }, W.afterLabel(pct(g.after)))))
      const from = g.before
      const to = g.after
      Motion.onVisible(afterDot, () => { Motion.run(12, 600, (i) => place(from + ((to - from) * (i + 1)) / 12)) })
    }
    const u = fix.observed.unseen
    if (u) col.appendChild(Dom.el('p', { class: 'tm-fixes-sample' }, W.unseenSample(u.tasks, u.runs)))
    const s = fix.observed.seen
    if (s) col.appendChild(Dom.el('p', { class: 'tm-fixes-sample' }, W.seen(pct(s.lo), pct(s.hi), s.tasks, s.runs)))
    col.appendChild(Dom.el('hr', { class: 'tm-fixes-rule' }))
    col.appendChild(Dom.el('h3', { class: 'tm-fixes-h' }, W.undoTitle))
    col.appendChild(fix.undoCommand === null
      ? Dom.el('p', { class: 'tm-fixes-muted' }, W.noUndo)
      : CopyCommandBox.render(fix.undoCommand))
    col.appendChild(Dom.el('p', { class: 'tm-fixes-note' }, W.undoNote))
    return col
  }
}
