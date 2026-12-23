import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The pages whose figures moved onto report facts read them from FactsView and never work them out
 * again from raw events. Each module lists the computations that used to make a moved figure.
 */
const CLIENT = join(import.meta.dir, '..', 'client')

const MODULES: Record<string, { forbidden: RegExp[]; uses: RegExp }> = {
  'overview-model.ts': {
    forbidden: [/new Set\([^)]*TaskTags\.key/, /outcome\?\.status === 'fail'/, /tokens\?\.output/, /failures\.total/],
    uses: /FactsView\.of\(/,
  },
  'overview-page.ts': { forbidden: [/loopBand\?*\.sharePct/], uses: /FactsView\.of\(/ },
  'overview-flow-strip.ts': { forbidden: [/band\.sharePct/], uses: /FactWords\.loopShare\(\)/ },
  'work-flow-model.ts': { forbidden: [/loopBand\.sharePct\)/, /testsStep\.failed \/ testsStep\.count/], uses: /FactWords\./ },
  'work-flow-page.ts': { forbidden: [/loopBand\.sharePct/], uses: /FactsView\.of\(/ },
  'compare-cost-page.ts': { forbidden: [/totals\.thinking, totals\.total/, /totals\.waiting, totals\.total/, /startBack/], uses: /FactsView\.of\(/ },
  'score-page.ts': { forbidden: [], uses: /FactWords\.scoreBasedOn\(/ },
  'work-paths-page.ts': { forbidden: [/summary\.committed/], uses: /FactWords\.pathsHeadline\(/ },
}

describe('moved figures are read from facts, not computed from raw events', () => {
  for (const [file, rule] of Object.entries(MODULES)) {
    test(file, () => {
      const source = readFileSync(join(CLIENT, file), 'utf8')
      expect(rule.uses.test(source)).toBe(true)
      expect(rule.forbidden.filter((re) => re.test(source)).map(String)).toEqual([])
    })
  }
})
