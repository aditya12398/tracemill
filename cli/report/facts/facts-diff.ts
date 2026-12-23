import type { FactSet } from './fact'
import { FactFormat } from './fact-format'

/** What changed between two facts.json files: each changed figure, then any change in the input stamp. */
export class FactsDiff {
  static lines(a: FactSet, b: FactSet): string[] {
    const out: string[] = []
    const before = new Map(a.facts.map((f) => [f.id, f]))
    const after = new Map(b.facts.map((f) => [f.id, f]))
    const ids = [...after.keys(), ...[...before.keys()].filter((id) => !after.has(id))]
    for (const id of ids) {
      const x = before.get(id)
      const y = after.get(id)
      const left = x ? FactFormat.figure(x) : 'absent'
      const right = y ? FactFormat.figure(y) : 'absent'
      if (left !== right) out.push(`${id}: ${left} → ${right}`)
    }
    const stampA = FactsDiff.flat(a.stamp ?? {})
    const stampB = FactsDiff.flat(b.stamp ?? {})
    for (const key of [...new Set([...Object.keys(stampA), ...Object.keys(stampB)])].sort()) {
      if (stampA[key] !== stampB[key]) out.push(`stamp.${key}: ${stampA[key] ?? 'absent'} → ${stampB[key] ?? 'absent'}`)
    }
    return out
  }

  private static flat(value: object, prefix = ''): Record<string, string> {
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(value)) {
      if (v !== null && typeof v === 'object') Object.assign(out, FactsDiff.flat(v, `${prefix}${k}.`))
      else out[`${prefix}${k}`] = String(v)
    }
    return out
  }
}
