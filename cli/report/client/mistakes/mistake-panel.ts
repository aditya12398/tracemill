import type { FixOption } from '../../../fixes/fix-option'
import { Dom } from '../../../viewer/client/dom'
import type { FailureModeSummary } from '../../report-data'
import { CliCommand } from '../cli-command'
import { CopyCommandBox } from '../copy-command-box'
import { CAUSES_V093_WORDS } from '../words/causes-v093-words'
import { MISTAKE_WORDS } from '../words/mistake-words'
import { TROUBLESHOOT_WORDS as W } from '../words/troubleshoot-words'
import type { Mistake } from './mistake-story'
import { PrimaryFix } from './primary-fix'

export interface PanelInput {
  mistake: Mistake
  cause: FailureModeSummary | null
  caseName: string
  /** a step can count under more than one mistake */
  overlaps: boolean
}

/** One mistake's side panel: why it happens in full, every fix with its copy box, and the overlap note. What the Causes page held. */
export class MistakePanel {
  static body(input: PanelInput): HTMLElement {
    const { mistake, cause, caseName, overlaps } = input
    const body = Dom.el('div', { class: 'tm-mistake-panel' })
    body.appendChild(Dom.el('h3', {}, W.whyTitle))
    if (cause !== null) {
      const ai = cause.whyTokens > 0 && cause.whySource !== 'rule template'
      body.appendChild(Dom.el('p', { class: 'tm-muted' }, ai
        ? CAUSES_V093_WORDS.llmCost.replace('{source}', cause.whySource).replace('{count}', String(cause.count)).replace('{tokens}', cause.whyTokens.toLocaleString('en-US'))
        : CAUSES_V093_WORDS.templateCost))
      for (const line of cause.why) body.appendChild(Dom.el('p', { class: 'tm-mistake-why-line' }, line))
    } else {
      body.appendChild(Dom.el('p', { class: 'tm-mistake-why-line' }, mistake.stages.find((s) => s.name === 'why')?.note ?? ''))
    }
    const ranked = PrimaryFix.ranked(cause?.fixOptions ?? [])
    const primary = ranked[0]
    if (primary !== undefined && !primary.planned) {
      body.appendChild(Dom.el('h3', {}, W.primaryTitle))
      body.appendChild(MistakePanel.option(primary, caseName))
    }
    const others = primary !== undefined && !primary.planned ? ranked.slice(1) : ranked
    if (others.length) {
      body.appendChild(Dom.el('h3', {}, W.otherTitle))
      for (const o of others) body.appendChild(MistakePanel.option(o, caseName))
    }
    if (mistake.gaps?.length) {
      body.appendChild(Dom.el('h3', {}, W.gapsTitle))
      for (const gap of mistake.gaps) body.appendChild(Dom.el('p', { class: 'tm-mistake-gap tm-wrap', 'data-gap': gap.id }, W.gapLine(gap.failure, MISTAKE_WORDS.seenTimes(gap.occurrences, gap.tasksHit))))
    }
    if (overlaps) body.appendChild(Dom.el('p', { class: 'tm-mistake-overlap' }, CAUSES_V093_WORDS.overlap))
    return body
  }

  private static option(o: FixOption, caseName: string): HTMLElement {
    const box = Dom.el('div', { class: 'tm-mistake-option', 'data-fix-kind': o.kind },
      Dom.el('p', { class: 'tm-mistake-option-title' }, o.title, o.planned ? Dom.el('span', { class: 'tm-muted' }, ` · ${W.plannedTag}`) : ''),
      Dom.el('p', { class: 'tm-muted' }, CliCommand.inText(o.summary)))
    if (!o.planned) {
      const copy = MistakePanel.copy(o)
      if (copy) box.appendChild(copy)
    }
    if (/\btracemill guards\b/.test(o.summary)) box.appendChild(CopyCommandBox.render(CliCommand.project('guards', caseName), W.copyCommand))
    return box
  }

  /** the line, the hook's settings or the install command, each with its own label, as the Causes page gave them */
  private static copy(o: FixOption): HTMLElement | null {
    if (o.kind === 'hook') {
      const text = o.config_text || o.copy_text
      return text ? CopyCommandBox.render(text, W.copyHook) : null
    }
    if (o.kind === 'claude_md') return o.copy_text ? CopyCommandBox.render(o.copy_text, W.copyLine) : null
    return o.copy_text ? CopyCommandBox.render(o.copy_text, W.copyCommand) : null
  }
}
