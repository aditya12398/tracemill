import { Dom } from '../../viewer/client/dom'
import type { PageContext } from './page-registry'

/** Diagnostics · Evidence: findings and rules merged into one inbox (v0.9.3). Filled by the evidence agent. */
export class ProblemsEvidencePage {
  static render(host: HTMLElement, _ctx: PageContext): void {
    Dom.clear(host)
  }
}
