import type { PageContext } from '../page-registry'
import { HarnessFrame } from './harness-frame'

/** Harness · Growth. Stub: frame only; the page agent fills it in. */
export class HarnessGrowthPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    HarnessFrame.open(host, ctx)
  }
}
