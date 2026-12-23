import { afterEach, beforeEach, spyOn } from 'bun:test'

import { DefaultPages } from '../client/default-pages'
import { HarnessFixesPage } from '../client/harness/harness-fixes-page'
import { HarnessGapsPage } from '../client/harness/harness-gaps-page'
import { HarnessGrowthPage } from '../client/harness/harness-growth-page'
import { HarnessProcessPage } from '../client/harness/harness-process-page'
import { HarnessStagePage } from '../client/harness/harness-stage-page'
import { RouteRedirects } from '../client/route-redirects'

/** Specs only: opens a page at its old address, past the redirect, so the page's own checks still run. */
export class RetiredRoute {
  /** for every test in the calling spec file */
  static open(): void {
    let spy: { mockRestore(): void }
    beforeEach(() => { spy = spyOn(RouteRedirects, 'apply').mockImplementation((route) => route) })
    afterEach(() => spy.mockRestore())
  }

  /** the report's pages plus the old Harness tab's */
  static harnessPages(): DefaultPages {
    return DefaultPages.create()
      .register('harness', 'growth', HarnessGrowthPage.render)
      .register('harness', 'gaps', HarnessGapsPage.render)
      .register('harness', 'fixes', HarnessFixesPage.render)
      .register('harness', 'process', HarnessProcessPage.render)
      .register('harness', 'stage', HarnessStagePage.render)
  }
}
