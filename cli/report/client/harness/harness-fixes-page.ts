import type { PageContext } from '../page-registry'
import { HarnessFrame } from './harness-frame'

/** Harness · Fixes. Stub: frame only; the page agent fills it in. */
export class HarnessFixesPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    HarnessFrame.open(host, ctx)
  }
}
