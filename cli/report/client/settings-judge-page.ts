import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { JudgeDisplayRow, JudgeStatusSnapshot } from '../report-data'
import { CopyCommandBox } from './copy-command-box'
import { HoverNote } from './hover-note'
import { JudgeTrust } from './judge-trust'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { AnswerHeader } from './ui/answer-header'
import { DotField } from './ui/dot-field'
import { Motion } from './ui/motion'
import { NextLink } from './ui/next-link'
import { JUDGE_V093_WORDS } from './words/judge-v093-words'
import { SETTINGS_WORDS } from './words/settings-words'

const W = SETTINGS_WORDS.judge
const V = JUDGE_V093_WORDS

interface AnswerCounts {
  yes: number
  no: number
  unsure: number
}

/** Settings · AI check: is the AI check on, and is it working? (v0.9.3, board J1). */
export class SettingsJudgePage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const judge = ctx.data.judge
    const rows = judge.rows.length > 0 ? judge.rows : W.fallbackRows
    const trust = JudgeTrust.of(judge)
    const notAsked = trust.consent === 'not-asked'
    const off = !notAsked && SettingsJudgePage.isOff(judge)
    const byVersion = JudgeTrust.answersByVersion(judge)
    const answers: AnswerCounts = byVersion?.counts ?? judge.answers ?? { yes: 0, no: 0, unsure: 0 }
    const total = answers.yes + answers.no + answers.unsure
    const unsurePct = total > 0 ? Math.round((answers.unsure * 100) / total) : 0
    const unsureHigh = total > 0 && answers.unsure / total > 0.15
    const passed = trust.tested === 'passed'

    const headline = notAsked ? V.notAsked.headline
      : off ? V.off.headline
        : SettingsJudgePage.onHeadline(judge, total, unsureHigh, unsurePct, trust.tested)
    const tag = SettingsJudgePage.tag(notAsked, off, total, unsureHigh, passed)

    const notice = judge.notice
      ? [Dom.el('p', { class: 'tm-muted' }, judge.notice)]
      : []
    const olderNote = byVersion?.olderLeftOut ? [Dom.el('p', { class: 'tm-muted tm-judge-older' }, V.olderRules)] : []
    const answerBody = notAsked
      ? [SettingsJudgePage.notAskedBlock(judge, rows)]
      : off
        // the headline already says it is off; under it only what turning it on does
        ? [Dom.el('p', { class: 'tm-empty-body', role: 'status' }, V.off.body)]
        : [SettingsJudgePage.columns(judge, rows, answers, total, unsurePct), ...olderNote]

    host.appendChild(Dom.el('section', {},
      ...notice,
      tag,
      AnswerHeader.render({ question: V.question, headline }),
      ...answerBody,
      Dom.el('hr', { class: 'tm-divider' }),
      SettingsJudgePage.changeSection(ctx),
      Dom.el('hr', { class: 'tm-divider' }),
      SettingsJudgePage.otherJudges(rows, judge.active),
      NextLink.row(NextLink.render(V.nextQuestion, V.nextLabel, ReportRouter.link('problems', 'evidence')))))
  }

  private static isOff(judge: JudgeStatusSnapshot): boolean {
    return judge.active === '' || judge.active === 'off' || judge.activeLabel === 'Off'
  }

  /** the headline never says "working" unless the AI check passed the user's own marks */
  private static onHeadline(judge: JudgeStatusSnapshot, total: number, unsureHigh: boolean, unsurePct: number, tested: string): string {
    if (tested === 'passed') {
      return total === 0 ? V.noAnswers : unsureHigh ? V.unsure(unsurePct) : V.working(judge.activeLabel, total)
    }
    const base = total === 0 ? V.noAnswers : unsureHigh ? V.onUnsure(unsurePct) : V.on(judge.activeLabel, total)
    return `${base} ${tested === 'failed' ? V.failedHeadline : V.notTestedHeadline}`
  }

  /** a small coloured dot plus a word, placed above the headline */
  private static tag(notAsked: boolean, off: boolean, total: number, unsureHigh: boolean, passed: boolean): HTMLElement {
    const quiet = notAsked || off || total === 0
    const kind = quiet ? 'node' : unsureHigh ? 'warn' : passed ? 'good' : 'node'
    const word = notAsked ? V.notAsked.tag : off ? V.tagOff : total === 0 ? V.tagNoAnswers : unsureHigh ? V.tagUnsure : passed ? V.tagWorking : V.tagOn
    return Dom.el('p', { class: 'tm-judge-tag' },
      Dom.el('span', { class: `tm-judge-dot ${kind}`, 'aria-hidden': 'true' }),
      word)
  }

  private static notAskedBlock(judge: JudgeStatusSnapshot, rows: JudgeDisplayRow[]): HTMLElement {
    const active = rows.find((r) => r.id === judge.active)
    return Dom.el('div', { class: 'tm-judge-notasked' },
      Dom.el('p', {}, V.notAsked.sends),
      ...(active?.runsWhere ? [Dom.el('p', {}, V.notAsked.where(active.runsWhere))] : []),
      Dom.el('p', {}, V.notAsked.cost(Format.tokens(judge.tokensUsed))),
      Dom.el('p', { class: 'tm-muted' }, V.notAsked.ask))
  }

  private static columns(judge: JudgeStatusSnapshot, rows: JudgeDisplayRow[], answers: AnswerCounts, total: number, unsurePct: number): HTMLElement {
    const left = Dom.el('div', { class: 'tm-judge-col' },
      ...(total > 0 ? SettingsJudgePage.answersBlock(answers, total, unsurePct) : []),
      ...SettingsJudgePage.agreementBlock(judge, rows),
      Dom.el('h3', {}, V.tokensHeading),
      Dom.el('p', { class: 'tm-judge-value' }, Format.tokens(judge.tokensUsed)))
    const right = total > 0 ? SettingsJudgePage.grid(answers, total) : null
    return Dom.el('div', { class: 'tm-judge-cols' }, left, ...(right ? [right] : []))
  }

  private static answersBlock(answers: AnswerCounts, total: number, unsurePct: number): HTMLElement[] {
    const seg = (n: number, kind: string): HTMLElement =>
      Dom.el('span', { class: `tm-judge-seg ${kind}`, style: `width: ${((n * 100) / total).toFixed(2)}%` })
    const segments = ([[answers.yes, 'yes'], [answers.no, 'no'], [answers.unsure, 'unsure']] as [number, string][])
      .filter(([n]) => n > 0)
      .map(([n, kind]) => seg(n, kind))
    return [
      Dom.el('h3', {}, V.answersHeading),
      Dom.el('div', { class: 'tm-judge-bar', 'aria-hidden': 'true' }, ...segments),
      Dom.el('p', {}, V.answersTotal(answers.yes, answers.no, answers.unsure, unsurePct)),
      Dom.el('p', { class: 'tm-muted' }, V.answersNote),
    ]
  }

  private static agreementBlock(judge: JudgeStatusSnapshot, rows: JudgeDisplayRow[]): HTMLElement[] {
    const active = rows.find((r) => r.id === judge.active)
    if (!active) return []
    const tested = active.testedRight !== null && active.testedOf !== null
    const body = tested
      ? [
        Dom.el('p', { class: 'tm-judge-value' }, `${active.testedRight} of ${active.testedOf}`),
        (active.testedRight as number) >= V.passAt
          ? Dom.el('p', { class: 'tm-good' }, V.agreePass)
          : Dom.el('p', { class: 'tm-bad' }, V.agreeBelow),
      ]
      : [Dom.el('p', { class: 'tm-muted' }, V.notTested)]
    return [Dom.el('h3', {}, V.agreeHeading), ...body]
  }

  private static grid(answers: AnswerCounts, total: number): HTMLElement {
    const k = Math.max(1, Math.ceil(total / 400))
    const dots = Math.ceil(total / k)
    const yesDots = Math.round(answers.yes / k)
    const noDots = Math.round(answers.no / k)
    const field = DotField.render({
      yes: yesDots,
      no: noDots,
      unsure: Math.max(0, dots - yesDots - noDots),
      perRow: 23,
      label: V.gridLabel(total, answers.yes, answers.no, answers.unsure),
    })
    Motion.onVisible(field.el, field.play)

    return Dom.el('div', { class: 'tm-judge-col' },
      Dom.el('h3', {}, V.gridHeading),
      Dom.el('p', { class: 'tm-muted' }, k > 1 ? V.perSteps(k) : V.perStep),
      field.el,
      Dom.el('p', { class: 'tm-judge-legend' },
        Dom.el('span', { class: 'tm-judge-key' }, Dom.el('span', { class: 'tm-judge-dot good', 'aria-hidden': 'true' }), `${answers.yes} ${V.legendYes}`),
        Dom.el('span', { class: 'tm-judge-key' }, Dom.el('span', { class: 'tm-judge-dot bad', 'aria-hidden': 'true' }), `${answers.no} ${V.legendNo}`),
        Dom.el('span', { class: 'tm-judge-key' }, Dom.el('span', { class: 'tm-judge-dot node', 'aria-hidden': 'true' }), `${answers.unsure} ${V.legendUnsure}`)))
  }

  private static changeSection(ctx: PageContext): HTMLElement {
    const judge = ctx.data.judge
    const localStatus = judge.localFound
      ? `Local model ${judge.localFound} found on this machine — switch with /tracemill judge local`
      : W.noLocalModel
    return Dom.el('section', {},
      Dom.el('h3', {}, V.changeHeading),
      Dom.el('p', { class: 'tm-muted' }, localStatus),
      Dom.el('p', { class: 'tm-muted' }, V.readOnly),
      Dom.el('p', { class: 'tm-muted' }, W.inSession), CopyCommandBox.render(W.slashCommand),
      Dom.el('p', { class: 'tm-muted' }, W.inTerminal), CopyCommandBox.render(W.terminalCommand),
      Dom.el('p', { class: 'tm-muted' }, W.choicesNote),
      Dom.el('p', { class: 'tm-muted' }, W.confirmSendNote))
  }

  private static otherJudges(rows: JudgeDisplayRow[], active: string): HTMLElement {
    const thead = Dom.el('thead', {},
      Dom.el('tr', {}, ...W.columns.map((col) => Dom.el('th', { scope: 'col' }, col))))
    const tbody = Dom.el('tbody', {}, ...rows.map((row) => SettingsJudgePage.row(row, row.id === active)))
    return Dom.el('section', {},
      Dom.el('h3', {}, V.otherHeading),
      Dom.el('table', { class: 'tm-table tm-judge-table' }, thead, tbody))
  }

  private static row(row: JudgeDisplayRow, selected: boolean): HTMLElement {
    const judgeCell = Dom.el('td', {},
      Dom.el('div', {}, Dom.el('strong', selected ? { class: 'tm-judge-active' } : {}, row.name)),
      Dom.el('div', { class: 'tm-muted' }, row.subtitle))

    const tested = row.testedRight !== null && row.testedOf !== null
    const triggerLabel = tested ? `${row.testedRight} right of ${row.testedOf}` : W.notTested
    const note = HoverNote.trigger(triggerLabel, W.hoverBody, W.hoverTitle)
    const testedKids: (Node | string)[] = [note]
    if (tested) {
      const passes = (row.testedRight as number) >= W.passAt
      testedKids.push(Dom.el('div', { class: passes ? 'tm-good' : 'tm-warn' }, passes ? W.passNote : W.roughNote))
    }

    return Dom.el('tr', {
      'data-judge-id': row.id,
      ...(selected ? { class: 'selected' } : {}),
    },
      judgeCell,
      Dom.el('td', {}, row.licence),
      Dom.el('td', {}, row.runsWhere),
      Dom.el('td', {}, row.cost),
      Dom.el('td', {}, ...testedKids))
  }
}
