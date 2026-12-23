import type { ReportTab } from '../report-data'
import { CompareCostPage } from './compare-cost-page'
import { CompareRunsPage } from './compare-runs-page'
import { CompareSetupsPage } from './compare-setups-page'
import { FirstRunPage } from './first-run-page'
import { HarnessFixesPage } from './harness/harness-fixes-page'
import { HarnessGapsPage } from './harness/harness-gaps-page'
import { HarnessGrowthPage } from './harness/harness-growth-page'
import { HarnessProcessPage } from './harness/harness-process-page'
import { HarnessStagePage } from './harness/harness-stage-page'
import { MistakesPage } from './mistakes/mistakes-page'
import { OverviewPage } from './overview-page'
import type { PageRegistry, PageRenderer } from './page-registry'
import { ProblemsCausesPage } from './problems-causes-page'
import { ProblemsEvidencePage } from './problems-evidence-page'
import { ProblemsFilesPage } from './problems-files-page'
import { ScoreBenchmarksPage } from './score-benchmarks-page'
import { ScoreMethodPage } from './score-method-page'
import { ScorePage } from './score-page'
import { SettingsAccessPage } from './settings-access-page'
import { SettingsJudgePage } from './settings-judge-page'
import { SettingsPrivacyPage } from './settings-privacy-page'
import { SettingsThresholdsPage } from './settings-thresholds-page'
import { WorkEventDetailPage } from './work-event-detail-page'
import { WorkFlowPage } from './work-flow-page'
import { WorkHelpersPage } from './work-helpers-page'
import { WorkPathsPage } from './work-paths-page'
import { WorkTasksPage } from './work-tasks-page'

export class DefaultPages implements PageRegistry {
  private readonly map = new Map<string, PageRenderer>()
  firstRun?: PageRenderer

  register(tab: ReportTab, section: string, renderer: PageRenderer): this {
    this.map.set(`${tab}:${section}`, renderer)
    return this
  }

  get(tab: ReportTab, section: string): PageRenderer | undefined {
    return this.map.get(`${tab}:${section}`)
  }

  static create(): DefaultPages {
    const pages = new DefaultPages()
    pages.firstRun = FirstRunPage.render
    pages
      .register('overview', 'main', OverviewPage.render)
      .register('score', 'score', ScorePage.render)
      .register('score', 'benchmarks', ScoreBenchmarksPage.render)
      .register('score', 'method', ScoreMethodPage.render)
      .register('work', 'flow', WorkFlowPage.render)
      .register('work', 'step', WorkFlowPage.render)
      .register('work', 'tasks', WorkTasksPage.render)
      .register('work', 'event', (host, ctx) => WorkEventDetailPage.render(host, ctx, ctx.route.id ?? ''))
      .register('work', 'paths', WorkPathsPage.render)
      .register('work', 'helpers', WorkHelpersPage.render)
      .register('work', 'agent', (host, ctx) => WorkHelpersPage.render(host, ctx, ctx.route.id))
      .register('problems', 'mistakes', MistakesPage.render)
      .register('problems', 'growth', HarnessGrowthPage.render)
      .register('problems', 'process', HarnessProcessPage.render)
      .register('problems', 'stage', HarnessStagePage.render)
      .register('problems', 'causes', ProblemsCausesPage.render)
      .register('problems', 'evidence', ProblemsEvidencePage.render)
      .register('problems', 'files', (host, ctx) => ProblemsFilesPage.render(host, ctx, ctx.route.id))
      .register('compare', 'setups', CompareSetupsPage.render)
      .register('compare', 'runs', CompareRunsPage.render)
      .register('compare', 'cost', CompareCostPage.render)
      .register('harness', 'growth', HarnessGrowthPage.render)
      .register('harness', 'gaps', HarnessGapsPage.render)
      .register('harness', 'fixes', HarnessFixesPage.render)
      .register('harness', 'process', HarnessProcessPage.render)
      .register('harness', 'stage', HarnessStagePage.render)
      .register('settings', 'judge', SettingsJudgePage.render)
      .register('settings', 'thresholds', SettingsThresholdsPage.render)
      .register('settings', 'privacy', SettingsPrivacyPage.render)
      .register('settings', 'access', SettingsAccessPage.render)
    return pages
  }
}
