import { Format } from '../../viewer/client/format'
import type { Fact } from './fact'

/** The one way a fact is written as a figure. Not measured is said in words, never 0. */
export class FactFormat {
  static readonly NOT_MEASURED = 'not measured'

  static figure(fact: Fact): string {
    if (fact.value === null) return FactFormat.NOT_MEASURED
    if (fact.template === 'percent') return `${fact.value}%`
    if (fact.template === 'tokens') return Format.count(fact.value)
    return Format.thousands(fact.value)
  }
}
