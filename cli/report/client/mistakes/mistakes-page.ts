import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import { HarnessFrame } from '../harness/harness-frame'
import { HarnessSource } from '../harness/harness-source'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { ListStoryPage } from '../ui/templates/list-story-page'
import type { ListFilter, StoryItem } from '../ui/templates/template-types'
import { OverviewWords } from '../words/overview-words'
import { TROUBLESHOOT_WORDS as W } from '../words/troubleshoot-words'
import { MistakeDetail, type MistakeContext } from './mistake-detail'
import { MistakeStory, type Mistake } from './mistake-story'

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
    const lost = mistakes.map((m) => m.lostMs).filter((ms) => ms !== null)
    const totalLostMs = lost.length ? lost.reduce((a, b) => a + b, 0) : null
    const causes = new Map(ctx.data.failureModes.map((c) => [c.id, c]))
    const detail: Omit<MistakeContext, 'cause'> = {
      harness,
      totalLostMs,
      scopeTasks: ctx.data.scopeTasks ?? null,
      eventsById: new Map(ctx.data.events.map((e) => [e.id, e])),
    }
    const query = MistakesPage.query(ctx.route.query)
    ListStoryPage.render(host, {
      scope: 'project',
      answer: {
        question: W.question,
        answer: MistakesPage.headline(mistakes, totalLostMs, ctx),
        numbers: [],
        more: { id: 'method', title: W.howFound, body: () => Dom.el('div', {}, ...W.howFoundBody.map((p) => Dom.el('p', {}, p))) },
      },
      items: shown.map((m) => MistakesPage.item(m, totalLostMs)),
      selectedId: ctx.route.id ?? null,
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
      const option = ctx.data.failureModes.find((c) => c.id === top.id)?.fixOptions[0]
      const first = option !== undefined && !option.planned ? W.firstFix[option.kind] ?? '' : ''
      const head = mistakes.length === 1 ? W.headlineOnly(top.title, Format.duration(top.lostMs)) : W.headlineLost(top.title, Format.duration(top.lostMs), Format.duration(total))
      return first ? `${head} ${first}` : head
    }
    const tested = mistakes.filter((m) => MistakesPage.keeps('tested', m)).length
    return W.headlineCount(mistakes.length, tested)
  }

  private static item(m: Mistake, total: number | null): StoryItem {
    const meta = [m.lostMs === null ? null : W.railMetaLost(Format.duration(m.lostMs)), m.tasksHit === null ? null : W.railMetaTasks(m.tasksHit)]
      .filter((x) => x !== null).join(' · ')
    const kept = m.stages.find((s) => s.name === 'kept')?.state === 'done'
    const red = m.lostMs !== null && total !== null && total > 0 && m.lostMs / total >= RED_SHARE
    return { id: m.id, title: m.title, meta: meta || W.railMetaNone, tone: kept ? 'good' : red ? 'bad' : 'muted' }
  }
}
