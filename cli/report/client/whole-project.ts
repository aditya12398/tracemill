import type { PageContext } from './page-registry'
import { PAGE_WORDS } from './words/page-words'

/** Some figures are worked out once, for the whole project. When sessions, a filter or a period leave steps out, the page says so. */
export class WholeProject {
  /** true when the reader looks at part of the project */
  static narrowed(ctx: Pick<PageContext, 'data' | 'events'>): boolean {
    return ctx.events.length !== ctx.data.events.length
  }

  /** the line for a page that shows the whole project all the same; undefined when nothing is left out */
  static note(ctx: Pick<PageContext, 'data' | 'events'>): string | undefined {
    return WholeProject.narrowed(ctx) ? PAGE_WORDS.wholeProject : undefined
  }
}
