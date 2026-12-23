import type { FactSet } from './fact'
import { FactStamp } from './fact-stamp'

/** facts.json, written beside the report page: canonical JSON, so the same facts give the same bytes. */
export class FactsFile {
  static path(page: string): string {
    return `${page.replace(/\.html?$/i, '')}.facts.json`
  }

  static text(set: FactSet): string {
    return `${JSON.stringify(JSON.parse(FactStamp.canonical(set)), null, 2)}\n`
  }
}
