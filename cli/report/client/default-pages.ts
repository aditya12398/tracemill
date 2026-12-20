import type { ReportTab } from '../report-data'
import type { PageRegistry, PageRenderer } from './page-registry'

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
    return new DefaultPages()
  }
}
