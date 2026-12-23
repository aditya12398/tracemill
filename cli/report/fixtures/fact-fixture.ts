import { FactStamp } from '../facts/fact-stamp'
import { ReportFacts } from '../facts/report-facts'
import type { ReportData } from '../report-data'
import { makeReportFixture } from './report-fixture'

/** The report fixture with its facts worked out, as the builder embeds them (no input stamp). */
export class FactFixture {
  static data(): ReportData {
    const data = makeReportFixture()
    data.facts = FactStamp.set(ReportFacts.compute(ReportFacts.inputOf(data, data.events)), null)
    return data
  }
}
