import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { ProcessEvent } from '../../../hooks/process/event'
import { JudgeRubric } from '../../judge/judge-rubric'
import type { Fact, FactSet, FactStampData } from './fact'
import { FactCatalogue } from './fact-catalogue'

/** Build-time only (uses node:crypto): what a fact set was made from, so two reports can be told apart by input or by version. */
export class FactStamp {
  static of(events: ProcessEvent[], reportDate: number): FactStampData {
    const hash = createHash('sha256')
    const ordered = [...events].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    for (const e of ordered) hash.update(FactStamp.canonical(e)).update('\n')
    return {
      eventsHash: hash.digest('hex'),
      eventCount: events.length,
      versions: { rules: FactCatalogue.RULES_VERSION, rubric: JudgeRubric.VERSION, schema: FactCatalogue.SCHEMA_VERSION, tool: FactStamp.toolVersion() },
      reportDate,
    }
  }

  /** the package version, read once from package.json */
  static toolVersion(): string {
    if (FactStamp.version === null) {
      try {
        const pkg = JSON.parse(readFileSync(join(import.meta.dir, '..', '..', '..', 'package.json'), 'utf8')) as { version?: unknown }
        FactStamp.version = typeof pkg.version === 'string' ? pkg.version : 'unknown'
      } catch {
        FactStamp.version = 'unknown'
      }
    }
    return FactStamp.version
  }

  private static version: string | null = null

  static set(facts: Fact[], stamp: FactStampData | null): FactSet {
    return { schema: 'tracemill.facts', version: FactCatalogue.SCHEMA_VERSION, stamp, facts }
  }

  /** JSON with sorted keys, so the same event always hashes the same */
  static canonical(value: unknown): string {
    if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
    if (Array.isArray(value)) return `[${value.map((v) => FactStamp.canonical(v)).join(',')}]`
    const obj = value as Record<string, unknown>
    const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${FactStamp.canonical(obj[k])}`).join(',')}}`
  }
}
