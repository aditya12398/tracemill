import type { ProcessEvent } from '../../../../hooks/process/event'
import { FailureEcho } from '../../../../hooks/process/failure-echo'
import type { FixOption } from '../../../fixes/fix-option'
import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import type { FailureModeSummary } from '../../report-data'
import { CliCommand } from '../cli-command'
import { CopyCommandBox } from '../copy-command-box'
import { FixGain } from '../harness/fix-gain'
import type { HarnessData, HarnessFix } from '../harness/harness-data'
import { FixStory, type TimelineRow } from '../harness/fix-story'
import { ReportRouter } from '../report-router'
import { Motion } from '../ui/motion'
import { SidePanel } from '../ui/side-panel'
import { TerminalPanel, type TerminalSegment } from '../ui/terminal-panel'
import { NumberRow } from '../ui/templates/number-row'
import type { BigNumber, Scope } from '../ui/templates/template-types'
import { HARNESS_FIXES_WORDS } from '../words/harness-fixes-words'
import { StepWords } from '../words/step-words'
import { TROUBLESHOOT_WORDS as W } from '../words/troubleshoot-words'
import { CopyButton } from './copy-button'
import { MistakePanel } from './mistake-panel'
import type { Mistake, StageName } from './mistake-story'
import { PrimaryFix } from './primary-fix'

/** What the detail needs beyond the mistake itself. */
export interface MistakeContext {
  /** the cause this mistake was told from, where it has one */
  cause: FailureModeSummary | null
  /** the harness the stories were told with, sample or recorded */
  harness: HarnessData | null
  /** all lost time over every mistake; null when none was measured */
  totalLostMs: number | null
  /** all tasks the shown mistakes come from: the project's for real data, none for the sample */
  /** all tasks of the report, the base of the tasks hit */
  loggedTasks: number | null
  eventsById: Map<string, ProcessEvent>
  caseName: string
  /** a step can count under more than one mistake */
  overlaps: boolean
}

const DONE_TONE: Record<StageName, string> = { seen: 'bad', why: 'accent', fix: 'accent', tested: 'good', kept: 'good' }
const LEVEL_OF_KIND: Record<FixOption['kind'], number> = { claude_md: 0, guard: 1, tool: 2, hook: 3 }
const LEVEL_OF_PART: Record<string, number> = { context: 0, check: 1, guard: 1, tool: 2 }
const EXT: Record<string, string> = { typescript: 'ts', javascript: 'js', python: 'py', bash: 'sh', shell: 'sh', sh: 'sh' }
const LAST_SEEN = 3
const PANEL_MAX = 200
const pct = (share: number): number => Math.round(share * 100)

/** The story of one mistake: its stages, the fix, and what it costs or changed. Three columns under the mistake's name. */
export class MistakeDetail {
  /** Registers side panel triggers, so it must run during the page's synchronous render. */
  static render(m: Mistake, ctx: MistakeContext, _scope: Scope): HTMLElement {
    // the story told the stages from this option and this harness fix: the page shows the same ones
    const option = PrimaryFix.of(ctx.cause?.fixOptions ?? [])
    const built = m.harnessFix
    return Dom.el('div', { class: 'tm-t2-cols tm-mistake', 'data-source': m.source },
      Dom.el('h2', { class: 'tm-mistake-title tm-wrap' }, m.title),
      MistakeDetail.story(m),
      MistakeDetail.fix(m, ctx, option, built),
      MistakeDetail.numbers(m, ctx, option, built))
  }

  /** the first sentence of a note; the whole text is in the side panel */
  static firstSentence(text: string): string {
    const m = /^(.+?[.!?])(\s|$)/.exec(text.trim())
    return m ? m[1] : text.trim()
  }

  private static story(m: Mistake): HTMLElement {
    const rows = m.stages.map((s): TimelineRow => ({
      name: W.stages[s.name] ?? s.name,
      tone: s.state === 'done' ? DONE_TONE[s.name] : null,
      when: s.when ?? (s.state === 'done' ? undefined : s.state === 'not-yet' ? W.notYet : W.notMeasured),
      note: s.name === 'why' ? MistakeDetail.firstSentence(s.note) : s.note,
    }))
    return Dom.el('section', { class: 'tm-mistake-col' },
      Dom.el('h3', { class: 'tm-mistake-h' }, W.storyTitle),
      FixStory.timeline(rows, W.storyTitle))
  }

  private static fix(m: Mistake, ctx: MistakeContext, option: FixOption | undefined, built: HarnessFix | undefined): HTMLElement {
    const col = Dom.el('section', { class: 'tm-mistake-col tm-mistake-fix' }, Dom.el('h3', { class: 'tm-mistake-h' }, W.fixTitle))
    const working = option !== undefined && !option.planned ? option : undefined
    if (working !== undefined) col.appendChild(MistakeDetail.optionPanel(working))
    else if (built !== undefined) col.appendChild(MistakeDetail.codePanel(built))
    else col.appendChild(Dom.el('p', { class: 'tm-mistake-muted' }, m.stages.find((s) => s.name === 'fix')?.note ?? W.noFix))
    col.appendChild(SidePanel.trigger('mistake', W.more, () => ({
      title: m.title,
      body: MistakePanel.body({ mistake: m, cause: ctx.cause, caseName: ctx.caseName, overlaps: ctx.overlaps }),
    })))
    const level = working !== undefined ? LEVEL_OF_KIND[working.kind] : built !== undefined ? LEVEL_OF_PART[built.gap] : undefined
    if (level !== undefined) col.appendChild(MistakeDetail.levels(level))
    if (ctx.cause !== null) col.appendChild(MistakeDetail.lastSeen(ctx.cause, ctx.eventsById))
    return col
  }

  private static optionPanel(option: FixOption): HTMLElement {
    const main = option.kind === 'claude_md' ? option.copy_text || option.summary : option.summary
    const lines: TerminalSegment[][] = [[{ text: CliCommand.inText(main), tone: 'ink' }]]
    if (option.kind === 'hook' && option.config_text) lines.push([{ text: option.config_text, tone: 'muted' }])
    lines.push([{ text: '', tone: 'muted' }], [{ text: W.cost(option.cost), tone: 'muted' }])
    const term = TerminalPanel.render({ title: option.target || option.title, lines })
    Motion.onVisible(term.el, term.play)
    return term.el
  }

  private static codePanel(fix: HarnessFix): HTMLElement {
    const raw = fix.code.split('\n')
    if (raw.length > 1 && raw[raw.length - 1] === '') raw.pop()
    const lines = raw.map((l): TerminalSegment[] => [{ text: l, tone: /^\s*(\/\/|#)/.test(l) ? 'muted' : 'ink' }])
    const term = TerminalPanel.render({ title: `.tracemill/fixes/${fix.id}.${EXT[fix.language] ?? fix.language}`, lines })
    Motion.onVisible(term.el, term.play)
    return term.el
  }

  private static levels(on: number): HTMLElement {
    const stops = W.levels.map((label, i) => Dom.el('span', { class: i === on ? 'tm-mistake-level on' : 'tm-mistake-level' },
      Dom.el('span', { class: 'tm-mistake-level-dot', 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-mistake-level-label' }, label)))
    return Dom.el('div', { class: 'tm-mistake-levels-wrap' },
      Dom.el('h3', { class: 'tm-mistake-h', title: W.levelHint }, W.levelTitle),
      Dom.el('div', { class: 'tm-mistake-levels', role: 'img', 'aria-label': `${W.levelTitle}: ${W.levels[on]}. ${W.levelHint}`, title: W.levelHint }, ...stops))
  }

  private static lastSeen(cause: FailureModeSummary, byId: Map<string, ProcessEvent>): HTMLElement {
    const wrap = Dom.el('div', { class: 'tm-mistake-seen' }, Dom.el('h3', { class: 'tm-mistake-h' }, W.lastSeen))
    for (const ev of cause.sampleEvents.slice(0, LAST_SEEN)) {
      const outcome = String(ev.outcome ?? '')
      wrap.appendChild(Dom.el('a', { class: 'tm-mistake-ev', href: ReportRouter.link('work', 'event', ev.id) },
        Dom.el('span', { class: 'tm-mistake-ev-time' }, String(ev.time ?? '')),
        Dom.el('span', { class: 'tm-mistake-ev-step tm-wrap' }, `${StepWords.tool(String(ev.tool ?? ''))} ${String(ev.target ?? '')}`.trim()),
        Dom.el('span', { class: outcome === 'fail' ? 'tm-mistake-ev-out bad' : 'tm-mistake-ev-out' }, outcome === 'fail' || outcome === 'ok' ? StepWords.outcome(outcome) : '')))
    }
    const steps = [...new Set((cause.stepIds ?? []).map((id) => byId.get(FailureEcho.callId(id)) ?? byId.get(id)))]
      .filter((e) => e !== undefined)
      .sort((a, b) => b.ts - a.ts)
    const tasks = ReportRouter.link('work', 'tasks', undefined, { mode: cause.id })
    if (steps.length === 0) {
      wrap.appendChild(Dom.el('a', { class: 'tm-mistake-link', href: tasks }, W.openAll(cause.count)))
      return wrap
    }
    wrap.appendChild(SidePanel.trigger('steps', W.openAll(steps.length), () => {
      const body = Dom.el('div', { class: 'tm-mistake-panel' })
      const shown = steps.slice(0, PANEL_MAX)
      if (shown.length < steps.length) body.appendChild(Dom.el('p', {}, W.allStepsCut(shown.length, steps.length)))
      for (const e of shown) {
        body.appendChild(Dom.el('a', { class: 'tm-mistake-ev', href: ReportRouter.link('work', 'event', e.id) },
          Dom.el('span', { class: 'tm-mistake-ev-time' }, Format.dayTime(e.ts)),
          Dom.el('span', { class: 'tm-mistake-ev-step tm-wrap' }, [StepWords.tool(e.raw_tool || e.event_type), e.command_head, e.command_sub].filter(Boolean).join(' ')),
          Dom.el('span', { class: e.outcome.status === 'fail' ? 'tm-mistake-ev-out bad' : 'tm-mistake-ev-out' }, e.outcome.status === 'unknown' ? '' : StepWords.outcome(e.outcome.status))))
      }
      body.appendChild(Dom.el('p', {}, Dom.el('a', { href: tasks }, W.openInTasks)))
      return { title: W.allStepsTitle, body }
    }))
    return wrap
  }

  private static numbers(m: Mistake, ctx: MistakeContext, option: FixOption | undefined, built: HarnessFix | undefined): HTMLElement {
    const changed = built !== undefined && ctx.harness !== null
    const col = Dom.el('section', { class: 'tm-mistake-col tm-mistake-nums' }, Dom.el('h3', { class: 'tm-mistake-h' }, changed ? W.changedTitle : W.costsTitle))
    const lost = MistakeDetail.lost(m, ctx.totalLostMs)
    if (changed) {
      const [gain, ...rest] = MistakeDetail.changed(built, ctx.harness!)
      col.appendChild(NumberRow.render([gain]))
      // the prediction is not a measured number, so it is a line, not a figure
      col.appendChild(Dom.el('p', { class: 'tm-mistake-pred' }, HARNESS_FIXES_WORDS.predicted(built.predicted)))
      // time lost is a main metric: it stays in the column wherever it was measured
      const tail = m.lostMs === null ? rest : [...rest, lost]
      col.appendChild(MistakeDetail.withBar(NumberRow.render(tail), m, ctx.totalLostMs, tail.indexOf(lost)))
    } else {
      col.appendChild(MistakeDetail.withBar(NumberRow.render([lost, ...MistakeDetail.costs(m, ctx)]), m, ctx.totalLostMs, 0))
    }
    if (m.fixCommand === null && built?.undoCommand) {
      col.appendChild(CopyButton.render(built.undoCommand, W.copyUndo))
      col.appendChild(Dom.el('p', { class: 'tm-mistake-note' }, W.undoNote))
    } else {
      MistakeDetail.actions(col, m, option)
    }
    return col
  }

  /** the share of all lost time, as a bar under the `at`th figure */
  private static withBar(stats: HTMLElement, m: Mistake, total: number | null, at: number): HTMLElement {
    if (m.lostMs === null || !total || at < 0) return stats
    const share = Math.min(100, Math.round((m.lostMs / total) * 100))
    ;(stats.children[at] as HTMLElement).appendChild(Dom.el('span', { class: 'tm-mistake-bar', 'aria-hidden': 'true' },
      Dom.el('span', { class: 'tm-mistake-bar-fill', style: `width: ${share}%` })))
    return stats
  }

  private static lost(m: Mistake, total: number | null): BigNumber {
    return m.lostMs === null
      ? { value: '', label: W.lostLabel, hint: W.lostHint, missing: true }
      : { value: Format.duration(m.lostMs), label: total ? W.lostLabelOf(Format.duration(total)) : W.lostLabel, hint: W.lostHint, tone: 'bad' }
  }

  private static costs(m: Mistake, ctx: MistakeContext): BigNumber[] {
    const nums: BigNumber[] = [
      m.tasksHit === null
        ? { value: '', label: W.tasksLabel, hint: W.tasksHint, missing: true }
        : { value: ctx.loggedTasks ? W.tasksOf(m.tasksHit, ctx.loggedTasks) : Format.count(m.tasksHit), label: W.tasksLabel, hint: W.tasksHint },
      m.sessions === null
        ? { value: '', label: W.sessionsLabel, hint: W.sessionsHint, missing: true }
        : { value: Format.count(m.sessions), label: W.sessionsLabel, hint: W.sessionsHint },
    ]
    const gap = ctx.cause === null
    const save = ctx.cause?.savableMs
    if (save !== undefined) nums.push({ value: Format.duration(save), label: W.saveLabel, hint: W.saveHint, tone: 'good' })
    nums.push(m.tokens === null
      ? { value: '', label: gap ? W.gapTokensLabel : W.tokensLabel, hint: gap ? W.gapTokensHint : W.tokensHint, missing: true }
      : { value: Format.count(m.tokens), label: W.gapTokensLabel, hint: W.gapTokensHint })
    return nums
  }

  /** the board's "What it changed": the measured gain, the runs it rests on, and tokens, which are not counted per fix */
  private static changed(fix: HarnessFix, harness: HarnessData): BigNumber[] {
    const gain = FixGain.of(harness, fix)
    const u = fix.observed.unseen
    return [
      gain.before === null || gain.after === null
        ? { value: '', label: W.gainLabel, hint: W.gainHint, missing: true }
        : { value: W.gainValue(pct(gain.before), pct(gain.after)), label: W.gainLabel, hint: W.gainHint, tone: gain.after >= gain.before ? 'good' : 'bad' },
      u === null
        ? { value: '', label: W.runsLabelPlain, hint: W.runsHint, missing: true }
        : { value: W.runsValue(u.tasks * u.runs), label: W.runsLabel(u.tasks, u.runs), hint: W.runsHint },
      { value: '', label: W.tokensSavedLabel, hint: W.tokensSavedHint, missing: true },
    ]
  }

  private static actions(col: HTMLElement, m: Mistake, option: FixOption | undefined): void {
    const command = m.fixCommand
    if (command === null || m.fixKind === null) {
      col.appendChild(Dom.el('p', { class: 'tm-mistake-note' }, W.noCommand))
      return
    }
    col.appendChild(CopyButton.render(command, W.copy))
    col.appendChild(Dom.el('p', { class: 'tm-mistake-note' }, W.kindNote[m.fixKind]))
    if (option === undefined || option.planned) return
    const slot = Dom.el('div', { class: 'tm-mistake-cmd' })
    const show = (cmd: string): void => {
      Dom.clear(slot)
      slot.appendChild(CopyCommandBox.render(cmd))
    }
    const edit = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.edit)
    edit.addEventListener('click', () => show(CliCommand.of(`fix edit ${option.id} --text "your wording"`)))
    const reject = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.reject)
    reject.addEventListener('click', () => show(CliCommand.of(`fix reject ${option.id}`)))
    col.appendChild(Dom.el('div', { class: 'tm-mistake-more' }, edit, reject))
    col.appendChild(slot)
  }
}
