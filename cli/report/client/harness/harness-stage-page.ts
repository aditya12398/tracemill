import type { PageContext } from '../page-registry'
import { HarnessFrame } from './harness-frame'

/** Harness · Stage. Stub: frame only; the page agent fills it in. */
export class HarnessStagePage {
  static render(host: HTMLElement, ctx: PageContext): void {
    HarnessFrame.open(host, ctx)
  }
}
