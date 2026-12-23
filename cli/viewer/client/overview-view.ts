import { Dom } from './dom'
import { EventExport } from '../../../hooks/process/analysis/event-export'
import { FindingWords } from './finding-words'
import { FlagsView } from './flags-view'
import { Format } from './format'
import type { ViewerData } from './graph-view'
import { ProposalsView } from './proposals-view'
import { ReportDigest } from './report-digest'
import { ReportSummary, type Finding } from './report-summary'
import { Router } from './router'
import { TrendView } from './trend-view'
import type { ViewState } from './state'
import type { Tag } from '../../../hooks/process/analysis/task-tags'

const ATTENTION = 5
const SHARE_NOTE = 'The report includes your prompt text and file names. Common key shapes are removed, not every secret: read it before you share it.'

/** The first screen: what happened, what went wrong, what to do about it. */
export class OverviewView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const s = ReportSummary.of(this.data)
    const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
    const headline = `${count(s.tasks, 'task')} over ${count(s.sessions, 'session')}: ${Format.duration(s.activeMs)} of active work, ${count(s.corrections.length, 'correction')}, ${count(s.findings.reduce((n, f) => n + f.times, 0), 'problem')} to look at.`
    const figure = (value: string, label: string, title: string, tag?: Tag, to = 'timeline'): HTMLElement => {
      const parts = [Dom.el('span', { class: 'figure-value num' }, value), Dom.el('span', { class: 'figure-label' }, label)]
      const link = Dom.el('a', { class: 'figure', title, href: Router.link(to), ...(tag ? { 'data-control': `show:${tag}` } : {}) }, ...parts)
      link.addEventListener('click', () => {
        if (tag) this.state.filter = { ...this.state.filter, tags: [tag] }
      })
      return link
    }
    const share = s.toolCalls === 0 ? 0 : Math.round((100 * s.failed) / s.toolCalls)
    const trend = TrendView.section(this.data)
    into.appendChild(Dom.el('section', { class: 'overview' },
      Dom.el('div', { class: 'overview-head' }, Dom.el('p', { class: 'headline' }, headline), this.handOver()),
      Dom.el('div', { class: 'figures' },
        figure(Format.duration(s.activeMs), 'active', `From your request to the next one, long pauses left out (gaps over ${Math.round(this.data.config.thresholds.idleMs / 60_000)} min: ${Format.duration(s.awayMs)} away)`),
        figure(Format.count(s.prompts), 'prompts', 'What you asked'),
        figure(Format.count(s.corrections.length), 'corrections', 'Prompts that put the agent right', 'correction'),
        figure(Format.count(s.commits), 'commits', 'Commits made', 'commit'),
        figure(`${share}%`, 'steps failed', `${s.failed} of ${s.toolCalls} tool calls`, 'failed'),
        figure(Format.count(s.outputTokens), 'output tokens', 'Tokens the model wrote', undefined, 'agents')),
      Dom.el('div', { class: 'overview-grid' },
        Dom.el('div', { class: 'overview-col' }, this.stages(s), this.next(s)),
        Dom.el('div', { class: 'overview-col' }, this.attention(s), this.journeys(s))),
      ...(trend ? [trend] : [])))
  }

  private handOver(): HTMLElement {
    const report = ReportDigest.markdown(this.data)
    const note = Dom.el('p', { class: 'muted-note' }, SHARE_NOTE)
    const copy = Dom.el('button', { type: 'button', class: 'primary', 'data-control': 'copy-report' }, 'Copy for an LLM')
    copy.addEventListener('click', () => {
      const failed = (): void => {
        note.textContent = 'The browser would not copy it. Use Download .md instead.'
      }
      try {
        navigator.clipboard.writeText(report).then(() => {
          note.textContent = `Copied. ${SHARE_NOTE}`
        }, failed)
      } catch {
        failed()
      }
    })
    const file = `${(this.data.caseName ?? 'process').replace(/[^A-Za-z0-9._-]/g, '_')}-report.md`
    const download = Dom.el('a', { class: 'link', 'data-control': 'download-report', download: file, href: `data:text/markdown;charset=utf-8,${encodeURIComponent(report)}` }, 'Download .md')
    return Dom.el('div', { class: 'hand-over' }, Dom.el('div', { class: 'hand-over-actions' }, download, this.log('csv'), this.log('xes'), copy), note)
  }

  /** the log for a process-mining tool or a spreadsheet; what was typed and run is left out */
  private log(format: 'csv' | 'xes'): HTMLElement {
    const file = `${(this.data.caseName ?? 'process').replace(/[^A-Za-z0-9._-]/g, '_')}.${format}`
    const link = Dom.el('a', { class: 'link', 'data-control': `download-${format}`, download: file, href: '#overview', title: 'The log without your prompts or commands' }, format.toUpperCase())
    // built when asked for: a long log is large, and most visits never want it
    link.addEventListener('click', () => {
      link.setAttribute('href', `data:text/${format === 'csv' ? 'csv' : 'xml'};charset=utf-8,${encodeURIComponent(EventExport[format](this.data.events, this.data.config))}`)
    })
    return link
  }

  private stages(s: ReportSummary): HTMLElement {
    const most = Math.max(1, ...s.stages.map((x) => x.ms))
    return OverviewView.part('Where the time went', ...s.stages.map((x) => {
      const row = Dom.el(x.stage === 'No stage' ? 'div' : 'a', { class: 'stage-row', title: `${x.events} events, ${x.failed} failed`, ...(x.stage === 'No stage' ? {} : { href: Router.link('timeline') }) },
        Dom.el('span', {}, x.stage),
        Dom.el('span', { class: 'stage-track' }, Dom.el('span', { class: 'stage-bar', style: `width: ${(100 * x.ms) / most}%` })),
        Dom.el('span', { class: 'num' }, Format.duration(x.ms)))
      if (x.stage !== 'No stage') row.addEventListener('click', () => {
        this.state.filter = { ...this.state.filter, stages: [x.stage] }
      })
      return row
    }), Dom.el('a', { class: 'ended-line', href: Router.link('variants') }, `${s.ended.committed} committed · ${s.ended.corrected} corrected · ${s.ended.failing} left failing ›`))
  }

  private attention(s: ReportSummary): HTMLElement {
    const positions = FlagsView.positions(this.data.log ?? this.data.events)
    const item = ({ flag, times, evidence }: Finding): HTMLElement => {
      // the same numbers, and the same four at most, as the written report
      const at = [...new Set(evidence)].map((id) => positions.get(id)).filter((n): n is number => n !== undefined).slice(0, 4)
      const colour = FlagsView.colour(flag.kind)
      const link = Dom.el('a', { class: 'attention', href: Router.link('flags') },
        Dom.el('span', { class: 'kind', style: `color: ${colour}` }, Dom.el('span', { class: 'dot', style: `background: ${colour}` }), FlagsView.kindLabel(flag.kind)),
        Dom.el('span', { class: 'attention-text' }, `${FindingWords.of(flag)}${times > 1 ? ` · ${times} like this` : ''}`),
        Dom.el('span', { class: 'attention-events muted-note' }, `${at.length === 1 ? 'event' : 'events'} ${at.join(', ')}`))
      link.addEventListener('click', () => {
        this.state.selectedFinding = flag.id
      })
      return link
    }
    const rest = s.findings.length - ATTENTION
    return OverviewView.part('What needs attention',
      ...(s.findings.length ? OverviewView.mixed(s.findings, ATTENTION).map(item) : [Dom.el('p', { class: 'empty' }, 'Nothing stands out.')]),
      ...(rest > 0 ? [Dom.el('a', { class: 'link', href: Router.link('flags') }, 'All findings on Flags')] : []))
  }

  private next(s: ReportSummary): HTMLElement {
    return OverviewView.part('What to do next',
      ...(s.proposals.length
        ? [
            ...s.proposals.map((p) => Dom.el('div', { class: 'suggestion' }, Dom.el('p', {}, p.text), Dom.el('p', { class: 'muted-note' }, p.finding))),
            Dom.el('a', { class: 'link', href: Router.link('proposals') }, 'Edit and apply on Proposals'),
          ]
        : [Dom.el('p', { class: 'empty' }, ProposalsView.hidden() ? 'Every suggestion here is dismissed. Restore them on Proposals.' : 'No suggestion yet: nothing has repeated often enough.')]),
      ...(ProposalsView.hidden() && s.proposals.length === 0 ? [Dom.el('a', { class: 'link', href: Router.link('proposals') }, 'Proposals')] : []))
  }

  private journeys(s: ReportSummary): HTMLElement {
    return OverviewView.part('How the work went', ...s.journeys.map((j) =>
      Dom.el('div', { class: 'journey' },
        Dom.el('p', { class: 'journey-name' }, this.data.sessionNames?.[j.session] ?? `Session ${j.session.slice(0, 8)}`),
        OverviewView.path(j.stages))),
      Dom.el('a', { class: 'link', href: Router.link('timeline') }, 'Read it task by task'))
  }

  /** the worst of each kind first, then the second worst of each, so that one kind cannot fill the list */
  private static mixed(findings: Finding[], take: number): Finding[] {
    const seen = new Map<string, number>()
    const turn = findings.map((f) => {
      const nth = seen.get(f.flag.kind) ?? 0
      seen.set(f.flag.kind, nth + 1)
      return { f, nth }
    })
    return turn.sort((a, b) => a.nth - b.nth).slice(0, take).map((t) => t.f)
  }

  /** a long path keeps its start and its end, and opens to show the middle */
  private static path(stages: string[]): HTMLElement {
    const all = stages.join(' → ')
    const line = Dom.el('p', { class: 'journey-stages' })
    if (stages.length <= 12) {
      line.textContent = all
      return line
    }
    const more = Dom.el('button', { type: 'button', class: 'link path-more' }, `… ${stages.length - 10} more …`)
    more.addEventListener('click', () => {
      line.textContent = all
    })
    for (const part of [`${stages.slice(0, 6).join(' → ')} → `, more, ` → ${stages.slice(-4).join(' → ')}`]) line.appendChild(typeof part === 'string' ? document.createTextNode(part) : part)
    return line
  }

  private static part(title: string, ...body: HTMLElement[]): HTMLElement {
    return Dom.el('section', { class: 'overview-part' }, Dom.el('h2', {}, title), ...body)
  }
}
