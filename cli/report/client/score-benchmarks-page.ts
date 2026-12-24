import { Dom } from '../../viewer/client/dom'
import type { BenchmarkInfo, BenchmarkPoint } from '../../benchmarks/benchmark-types'
import { BenchmarkMetrics } from './benchmark-metrics'
import { CopyCommandBox } from './copy-command-box'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { ScoreMethodText } from './score-method-text'
import { BENCHMARK_AREA, BENCHMARK_CAVEATS, BENCHMARK_GUIDE_STEPS, BENCHMARK_INTERPRET, SCORE_WORDS } from './words/score-words'

/** Benchmarks comparison page matching Penpot board 05 (`#score/benchmarks`). */
export class ScoreBenchmarksPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    host.appendChild(Dom.el('p', {},
      Dom.el('a', { href: ReportRouter.link('score'), class: 'tm-btn-link' }, '‹ Score')))
    host.appendChild(Dom.el('h2', { class: 'tm-page-h' }, 'How you compare with public benchmarks'))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' },
      'Public benchmarks test a model on fixed tasks. Your score comes from your own work. Read them side by side, not as one number.'))

    host.appendChild(ScoreBenchmarksPage.buildSummaryRow(ctx))
    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(ScoreBenchmarksPage.buildHowToRead())
    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))

    if (!ctx.data.benchmarks) {
      host.appendChild(Dom.el('div', { class: 'tm-banner', role: 'status' },
        'Benchmark file is missing. Rebuild after restoring cli/benchmarks/benchmarks.json.'))
    } else {
      if (ctx.data.benchmarks.points.some((p) => p.demo)) {
        host.appendChild(Dom.el('p', { class: 'tm-banner info', role: 'status' },
          Dom.el('span', {},
            Dom.el('span', { class: 'tm-dot warn', 'aria-hidden': 'true' }),
            Dom.el('strong', {}, 'Demo placeholder numbers: '),
            'the rows marked “demo values” are made-up examples, not real results.')))
      }
      host.appendChild(ScoreBenchmarksPage.buildTable(ctx.data.benchmarks.benchmarks, ctx.data.benchmarks.points, ctx))
      if (ctx.data.benchmarks.points.some((p) => p.demo)) {
        host.appendChild(Dom.el('p', { class: 'tm-muted' }, 'Public results here are demo values.'))
      }
    }

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    const bottom = Dom.el('div', { class: 'tm-grid-2' })

    const caveats = Dom.el('section', {},
      Dom.el('h3', { class: 'tm-pop-title' }, 'Read with care'))
    for (const c of BENCHMARK_CAVEATS) caveats.appendChild(Dom.el('p', { class: 'tm-muted' }, c))

    const judgeBox = Dom.el('section', {},
      Dom.el('h3', { class: 'tm-pop-title' }, 'How the AI check is tested'),
      Dom.el('p', { class: 'tm-muted' },
        'A fast judge answers yes or no: does this step serve the goal? When it is unsure, a stronger model looks and explains. We test it on public agent runs whose steps people already marked, plus 30 samples of ours.'),
      Dom.el('p', { class: 'tm-mono' }, SCORE_WORDS.benchmarkNerdLine),
      CopyCommandBox.render(ScoreMethodText.forLlm(ctx.data), 'Copy the method for an LLM'))

    bottom.appendChild(caveats)
    bottom.appendChild(judgeBox)
    host.appendChild(bottom)
  }

  private static buildHowToRead(): HTMLElement {
    const grid = Dom.el('div', { class: 'tm-grid-3' })
    for (const step of BENCHMARK_GUIDE_STEPS) {
      grid.appendChild(Dom.el('div', { class: 'tm-bench-step' },
        Dom.el('div', { class: 'tm-bench-step-head' },
          Dom.el('span', { class: 'tm-first-step-num' }, step.num),
          Dom.el('strong', {}, step.title)),
        Dom.el('p', { class: 'tm-muted', style: 'margin: 4px 0 0; font-size: 12.5px; line-height: 1.45;' }, step.body)))
    }
    return Dom.el('section', { class: 'tm-bench-guide', 'aria-label': 'How to read this comparison' },
      Dom.el('h3', { class: 'tm-pop-title' }, 'How to read and interpret this'),
      grid)
  }

  private static buildSummaryRow(ctx: PageContext): HTMLElement {
    const score = ctx.data.score
    const harnessLine = score && score.composite !== null
      ? `Score ${Math.round(score.composite)}, grade ${score.grade ?? '—'}. What your setup adds or loses.`
      : 'Not enough data yet.'
    const taskCount = score?.counts.finishedTotal ?? 0

    return Dom.el('div', { class: 'tm-grid-3' },
      Dom.el('section', {},
        Dom.el('h3', { class: 'tm-pop-title' }, 'The model'),
        Dom.el('p', {}, ScoreBenchmarksPage.models(ctx)),
        Dom.el('p', { class: 'tm-muted' }, 'What public tests say it can do.'),
        Dom.el('p', {}, Dom.el('a', { href: ReportRouter.link('score', 'benchmarks'), class: 'tm-btn-link' }, 'See public results ›'))),
      Dom.el('section', {},
        Dom.el('h3', { class: 'tm-pop-title' }, 'Your harness'),
        Dom.el('p', {}, 'Claude Code with your CLAUDE.md and hooks'),
        Dom.el('p', { class: 'tm-muted' }, harnessLine),
        Dom.el('p', {}, Dom.el('a', { href: ReportRouter.link('score'), class: 'tm-btn-link' }, 'Open the score ›'))),
      Dom.el('section', {},
        Dom.el('h3', { class: 'tm-pop-title' }, 'Both together'),
        Dom.el('p', {}, 'What happens on your own tasks'),
        Dom.el('p', { class: 'tm-muted' }, `${taskCount} finished tasks recorded, all projects together.`),
        Dom.el('p', {}, Dom.el('a', { href: ReportRouter.link('work', 'tasks'), class: 'tm-btn-link' }, 'Open the tasks ›'))))
  }

  /** the models that did the recorded work, most calls first; the judge is not one of them */
  private static models(ctx: PageContext): string {
    const calls = new Map<string, number>()
    for (const e of ctx.events) if (e.actor.model) calls.set(e.actor.model, (calls.get(e.actor.model) ?? 0) + 1)
    return calls.size === 0 ? SCORE_WORDS.modelNotRecorded : [...calls].sort((a, b) => b[1] - a[1]).map(([m]) => m).join(', ')
  }

  /** a benchmark we could not read a current result for says so; it never gets a made-up number */
  private static unpublishedRow(info: BenchmarkInfo, area: string, ctx: PageContext): HTMLElement {
    const url = SCORE_WORDS.safeHttpsUrl(info.source_url)
    const mine = BenchmarkMetrics.forBenchmark(info.id, ctx.events, ctx.data.config)
    return Dom.el('tr', {},
      Dom.el('td', {}, area),
      Dom.el('td', {}, url ? Dom.el('a', { href: url, class: 'tm-btn-link', rel: 'noopener noreferrer' }, info.name) : Dom.el('span', {}, info.name)),
      Dom.el('td', {}, Dom.el('div', {}, info.description), Dom.el('div', { class: 'tm-muted' }, info.metric)),
      Dom.el('td', { class: 'tm-muted' }, SCORE_WORDS.noCheckedResult),
      Dom.el('td', {},
        Dom.el('div', { class: 'tm-mono', style: 'font-weight: 600; color: var(--accent);' }, mine.headline),
        Dom.el('div', { class: 'tm-score-note' }, mine.detail)),
      Dom.el('td', { class: 'tm-muted', style: 'font-size: 12.5px; max-width: 240px;' }, BENCHMARK_INTERPRET[info.id] ?? ''))
  }

  private static buildTable(benchmarks: BenchmarkInfo[], points: BenchmarkPoint[], ctx: PageContext): HTMLElement {
    const tbody = Dom.el('tbody')
    for (const info of benchmarks) {
      const matching = points.filter((p) => p.benchmark === info.id)
      const area = BENCHMARK_AREA[info.id] ?? 'Other'
      if (matching.length === 0) tbody.appendChild(ScoreBenchmarksPage.unpublishedRow(info, area, ctx))
      for (const point of matching) {
        const valueStr = point.kind === 'minutes' ? `${point.value} min` : `${point.value}%`
        const safeUrl = SCORE_WORDS.safeHttpsUrl(point.source_url)
        const sourceNode = safeUrl
          ? Dom.el('a', { href: safeUrl, class: 'tm-btn-link', rel: 'noopener noreferrer' }, info.name)
          : Dom.el('span', {}, info.name)

        const metricCell = Dom.el('td', {},
          Dom.el('div', {}, info.description),
          Dom.el('div', { class: 'tm-muted' }, `${point.metric} · ${point.date}`))
        if (point.note) metricCell.appendChild(Dom.el('div', { class: 'tm-muted' }, point.note))

        const resultCell = Dom.el('td', {},
          Dom.el('div', {}, `${point.subject}: ${valueStr}`))
        if (point.demo) resultCell.appendChild(Dom.el('span', { class: 'tm-warn' }, 'demo values'))

        const yourMetric = BenchmarkMetrics.forBenchmark(info.id, ctx.events, ctx.data.config)
        const interpret = BENCHMARK_INTERPRET[info.id] ?? 'Read side by side with your own week-over-week trend.'

        tbody.appendChild(Dom.el('tr', {},
          Dom.el('td', {}, area),
          Dom.el('td', {}, sourceNode),
          metricCell,
          resultCell,
          Dom.el('td', {},
            Dom.el('div', { class: 'tm-mono', style: 'font-weight: 600; color: var(--accent);' }, yourMetric.headline),
            Dom.el('div', { class: 'tm-score-note' }, yourMetric.detail)),
          Dom.el('td', { class: 'tm-muted', style: 'font-size: 12.5px; max-width: 240px;' }, interpret)))
      }
    }

    return Dom.el('table', { class: 'tm-table' },
      Dom.el('thead', {},
        Dom.el('tr', {},
          Dom.el('th', {}, 'Area'),
          Dom.el('th', {}, 'Public benchmark'),
          Dom.el('th', {}, 'What the public test measures'),
          Dom.el('th', {}, 'Public model result'),
          Dom.el('th', {}, 'Your own work'),
          Dom.el('th', {}, 'How to interpret'))),
      tbody)
  }
}
