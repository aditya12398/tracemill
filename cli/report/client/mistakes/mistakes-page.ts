import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import { HarnessFrame } from '../harness/harness-frame'
import { HarnessSource } from '../harness/harness-source'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { ListStoryPage } from '../ui/templates/list-story-page'
import type { ListFilter, StoryItem } from '../ui/templates/template-types'
import { WholeProject } from '../whole-project'
import { OverviewWords } from '../words/overview-words'
import { TROUBLESHOOT_WORDS as W } from '../words/troubleshoot-words'
import { MistakeDetail, type MistakeContext } from './mistake-detail'
import { MistakeStory, type Mistake } from './mistake-story'
import { PrimaryFix } from './primary-fix'
import { ProblemSteps } from '../../facts/problem-steps'
import { FixGain } from '../harness/fix-gain'
import type { HarnessData, HarnessFix } from '../harness/harness-data'
import { HARNESS_FIXES_WORDS } from '../words/harness-fixes-words'

type State = 'all' | 'untested' | 'tested'
const STATES: State[] = ['all', 'untested', 'tested']
/** a mistake with at least this share of all lost time is marked red in the list */
const RED_SHARE = 0.1

/** Troubleshoot · Mistakes: one story per repeated mistake, from seen to kept, on the list-and-story template. */
export class MistakesPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const view = HarnessSource.of(ctx.data, ctx.route)
    const harness = view?.data ?? null
    // sample data is labelled; a real report never shows it unless asked for with ?sample=1
    if (view?.sample) host.appendChild(HarnessFrame.tag(view, ctx.data.demo === true))
    const mistakes = MistakeStory.build(ctx.data, harness)
    const state = MistakesPage.state(ctx.route.query?.state)
    const shown = mistakes.filter((m) => MistakesPage.keeps(state, m))
    // one rounding rule, as the Causes page had: each row is shown in whole seconds, and the total is the sum of the rows as shown
    const lost = mistakes.map((m) => m.lostMs).filter((ms) => ms !== null).map((ms) => Math.round(ms / 1000) * 1000)
    const totalLostMs = lost.length ? lost.reduce((a, b) => a + b, 0) : null
    const sample = mistakes.some((m) => m.source === 'sample')
    const causes = new Map(ctx.data.failureModes.map((c) => [c.id, c]))
    const detail: Omit<MistakeContext, 'cause'> = {
      harness,
      totalLostMs,
      // the sample's figures are its own: the project's task count never sits beside them
      scopeTasks: sample ? null : ctx.data.scopeTasks ?? null,
      eventsById: new Map(ctx.data.events.map((e) => [e.id, e])),
      caseName: ctx.data.caseName,
      overlaps: !sample && ProblemSteps.overlaps(ctx.data.failureModes),
    }
    const query = MistakesPage.query(ctx.route.query)
    const selected = MistakesPage.named(shown, ctx.route.id, harness) ?? shown[0]
    const kept = selected?.harnessFix !== undefined && harness !== null
    ListStoryPage.render(host, {
      scope: 'project',
      empty: W.emptyFilter[state],
      filtersLabel: W.filterLabel,
      answer: {
        question: kept ? W.keptQuestion : W.question,
        answer: kept ? MistakesPage.keptHeadline(selected.harnessFix!, harness) : MistakesPage.headline(mistakes, totalLostMs, ctx),
        note: sample ? undefined : WholeProject.note(ctx),
        numbers: [],
        more: { id: 'method', title: W.howFound, body: () => Dom.el('div', {}, ...[...W.howFoundBody, ...(sample ? [] : [W.howFoundTotal(ProblemSteps.count(ctx.data.failureModes))])].map((p) => Dom.el('p', {}, p))) },
      },
      items: shown.map((m) => MistakesPage.item(m, totalLostMs)),
      selectedId: selected?.id ?? null,
      renderDetail: (id, scope) => {
        const m = shown.find((x) => x.id === id)!
        const cause = m.source === 'recorded' ? causes.get(m.id) ?? null : null
        return MistakeDetail.render(m, { ...detail, cause }, scope)
      },
      linkFor: (id) => ReportRouter.link('problems', 'mistakes', id, query),
      filters: STATES.map((s): ListFilter => ({
        id: s,
        label: W.filters[s],
        count: mistakes.filter((m) => MistakesPage.keeps(s, m)).length,
        href: ReportRouter.link('problems', 'mistakes', undefined, { ...query, state: s }),
        active: s === state,
      })),
    })
  }

  /** a mistake by its own id, or by the id of a gap that is part of it or of a fix built for it, as the old Fixes links name it */
  private static named(mistakes: Mistake[], id: string | undefined, harness: HarnessData | null): Mistake | undefined {
    if (id === undefined) return undefined
    const own = mistakes.find((m) => m.id === id) ?? mistakes.find((m) => m.gaps?.some((g) => g.id === id)) ?? mistakes.find((m) => m.harnessFix?.id === id)
    if (own !== undefined) return own
    const gap = harness?.fixes.find((f) => f.id === id)?.gap
    return gap === undefined ? undefined : mistakes.find((m) => m.harnessFix?.gap === gap)
  }

  private static state(raw: string | undefined): State {
    return STATES.includes(raw as State) ? raw as State : 'all'
  }

  /** untested: nothing has been tried against it yet; tested: a rule or a round has been measured or tried */
  private static keeps(state: State, m: Mistake): boolean {
    if (state === 'all') return true
    const untested = m.stages.find((s) => s.name === 'tested')?.state === 'not-yet'
    return state === 'untested' ? untested : !untested
  }

  /** the route's query for the list's own links: the side panel's `more` belongs to one page only */
  private static query(q: Record<string, string> | undefined): Record<string, string> {
    const { more: _more, ...rest } = q ?? {}
    return rest
  }

  private static headline(mistakes: Mistake[], total: number | null, ctx: PageContext): string {
    if (mistakes.length === 0) return ctx.data.health?.dbUnreadable ? OverviewWords.PROBLEMS_NOT_READ : W.headlineEmpty
    const top = mistakes[0]
    if (top.lostMs !== null && total !== null) {
      const option = PrimaryFix.of(ctx.data.failureModes.find((c) => c.id === top.id)?.fixOptions ?? [])
      const first = option !== undefined && !option.planned ? W.firstFix[option.kind] ?? '' : ''
      const topMs = Math.round(top.lostMs / 1000) * 1000
      const head = mistakes.length === 1 ? W.headlineOnly(top.title, Format.duration(topMs)) : W.headlineLost(top.title, Format.duration(topMs), Format.duration(total))
      return first ? `${head} ${first}` : head
    }
    const tested = mistakes.filter((m) => MistakesPage.keeps('tested', m)).length
    return W.headlineCount(mistakes.length, tested)
  }

  /** "Safe edit tool: unseen tasks finished went from 31% to 47%.", or that it is not measured yet */
  private static keptHeadline(fix: HarnessFix, harness: HarnessData): string {
    const { before, after } = FixGain.of(harness, fix)
    if (before === null || after === null) return HARNESS_FIXES_WORDS.notMeasuredHeadline(fix.title)
    return HARNESS_FIXES_WORDS.gained(fix.title, Math.round(before * 100), Math.round(after * 100), null)
  }

  private static item(m: Mistake, total: number | null): StoryItem {
    const meta = [m.lostMs === null ? null : W.railMetaLost(Format.duration(m.lostMs)), m.tasksHit === null ? null : W.railMetaTasks(m.tasksHit)]
      .filter((x) => x !== null).join(' · ')
    const kept = m.stages.find((s) => s.name === 'kept')?.state === 'done'
    const red = m.lostMs !== null && total !== null && total > 0 && m.lostMs / total >= RED_SHARE
    return { id: m.id, title: m.title, meta: meta || W.railMetaNone, tone: kept ? 'good' : red ? 'bad' : 'muted' }
  }
}
