import { ConfigLoader, type ProcessConfig } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import type { AppliedRule } from '../../hooks/process/analysis/rule-effect'
import { DemoSession } from './demo-session'

export interface Demo {
  caseName: string
  events: ProcessEvent[]
  config: ProcessConfig
  sessionNames: Record<string, string>
  sessionBranches: Record<string, string>
  applied: AppliedRule[]
}

const DAY = 86_400_000
const START = Date.UTC(2026, 11, 7, 9, 0, 0)

/** A made-up project that shows every feature of the viewer. Nothing in it comes from a real log. */
export class DemoData {
  static build(): Demo {
    const sessions = [
      DemoData.checkout(new DemoSession('demo-1', 'run-1', START)),
      DemoData.payments(new DemoSession('demo-2', 'run-1', START + DAY)),
      DemoData.rounding(new DemoSession('demo-3', 'run-2', START + 2 * DAY)),
      DemoData.release(new DemoSession('demo-4', 'run-2', START + 3 * DAY)),
    ]
    const names = ['Cart and checkout screens', 'Card payments', 'Fix rounding in totals', 'Release 1.0']
    const branches = ['feature/checkout', 'feature/checkout', 'fix/rounding', 'main']
    return {
      caseName: 'demo-shop',
      // the demo's own stages, so that going back or skipping ahead shows up as a finding
      config: ConfigLoader.merge({ stageOrder: ['Explore', 'Plan', 'Build', 'Test', 'Fix', 'Ship'], allowedSkips: ['Plan', 'Fix'], allowedLoops: [['Test', 'Fix']] }),
      events: sessions.flatMap((s) => s.events),
      sessionNames: Object.fromEntries(sessions.map((s, i) => [s.id, names[i]])),
      sessionBranches: Object.fromEntries(sessions.map((s, i) => [s.id, branches[i]])),
      applied: [{ id: 'demo-applied', text: 'Read a file before changing it.', target: '~/.claude/CLAUDE.md', kinds: ['rework'], ts: START + 2 * DAY }],
    }
  }

  private static checkout(s: DemoSession): DemoSession {
    s.prompt('add a cart page and a checkout button', 'new_request')
    s.stage('Explore').reads('src/app.ts', 'src/routes.ts', 'src/cart/store.ts', 'src/ui/button.tsx').think('Cart store exists; no page yet.')
    s.stage('Plan').ask('One page or a drawer for the cart?', ['Page', 'Drawer'], 'Page').after(25).think('Plan: route, list, total, button.')
    s.prompt('yes, go', 'approval')
    s.stage('Build').edits('src/cart/page.tsx', 'src/cart/line.tsx', 'src/routes.ts')
    s.stage('Test').tests('fail', 3, 4).stage('Fix').edits('src/cart/line.tsx').stage('Test').tests('ok', 7, 0)
    s.commit('add the cart page')
    s.after(25).prompt('no, the total should sit on the right, not under the list', 'correction')
    s.stage('Build').reads('src/cart/page.tsx').edits('src/cart/page.tsx')
    s.stage('Test').tests('ok', 7, 0).commit('move the total')
    return s
  }

  private static payments(s: DemoSession): DemoSession {
    s.prompt('take card payments at checkout, plan it first', 'new_request')
    s.stage('Explore').reads('src/cart/store.ts', 'src/server/api.ts').research('payment intents api').agent('kb-lookup', 'Find past payment work', 6_000)
    s.stage('Plan').think('Server creates the intent; the client confirms it.').prompt('looks good, build it', 'approval')
    s.stage('Build').agent('implementer', 'Payment intent endpoint', 62_000).edits('src/server/pay.ts', 'src/cart/pay.tsx')
    s.denied('Bash', 'curl to the live payment API')
    s.stage('Test').tests('fail', 5, 3).stage('Fix').edits('src/server/pay.ts')
    s.stage('Test').tests('fail', 5, 3).stage('Fix').edits('src/server/pay.ts').stage('Test').tests('fail', 6, 2).stage('Fix').edits('test/pay.test.ts', 'src/server/pay.ts')
    s.stage('Test').tests('fail', 7, 1).stage('Fix').reads('src/server/pay.ts').edits('src/server/pay.ts').stage('Test').tests('ok', 8, 0)
    s.compaction()
    s.after(140).prompt('why did you change the test instead of the code', 'correction')
    s.stage('Fix').edits('test/pay.test.ts', 'src/server/pay.ts').stage('Test').tests('ok', 9, 0).commit('take card payments')
    return s
  }

  private static rounding(s: DemoSession): DemoSession {
    s.prompt('totals are off by one cent for three items', 'new_request')
    s.stage('Explore').reads('src/cart/total.ts', 'src/server/pay.ts')
    s.stage('Build').edits('src/cart/total.ts')
    s.stage('Test').tests('fail', 8, 2).stage('Build').edits('src/cart/total.ts').stage('Test').tests('ok', 10, 0)
    s.prompt('that is still wrong on the server side, use integers', 'correction')
    s.stage('Explore').reads('src/server/pay.ts', 'src/server/api.ts').stage('Build').edits('src/server/pay.ts', 'src/cart/total.ts')
    s.toolError('Bash', 'psql: connection refused')
    s.stage('Test').tests('ok', 12, 0).commit('store money in cents')
    s.prompt('and write down why we use cents', 'new_request')
    s.reads('README.md', 'docs/money.md').bigThink(58_000)
    return s
  }

  private static release(s: DemoSession): DemoSession {
    s.prompt('release 1.0', 'new_request')
    s.stage('Test').tests('ok', 12, 0).agent('verifier', 'Check the release against the plan', 21_000)
    s.stage('Ship').git('tag').commit('release 1.0').git('push')
    s.after(45).prompt('ok, and tidy the changelog', 'approval')
    s.stage('Build').edits('CHANGELOG.md').stage('Ship').commit('changelog').git('push')
    return s
  }
}

