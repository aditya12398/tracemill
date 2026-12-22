import type { LabUsage, UsageReader } from './usage-reader'

type Obj = Record<string, unknown>

/** reads the JSON lines an agent prints: sums the usage of each assistant message once, lists failed tool results; other lines are skipped */
export class JsonLinesUsageReader implements UsageReader {
  read(stdout: string): LabUsage {
    const seen = new Set<string>()
    const mistakes: string[] = []
    let tokens = 0
    let modelSteps = 0
    for (const line of stdout.split('\n')) {
      const obj = JsonLinesUsageReader.parse(line)
      if (obj === null) continue
      const message = JsonLinesUsageReader.isObj(obj.message) ? obj.message : null
      const usageHolder = message ?? (obj.type === 'message_end' || obj.type === 'assistant' ? obj : null)
      if (usageHolder !== null && JsonLinesUsageReader.isObj(usageHolder.usage)) {
        const id = typeof usageHolder.id === 'string' ? usageHolder.id : null
        if (id === null || !seen.has(id)) {
          if (id !== null) seen.add(id)
          const usage = usageHolder.usage
          tokens += JsonLinesUsageReader.count(usage, 'input', 'input_tokens') + JsonLinesUsageReader.count(usage, 'output', 'output_tokens')
          modelSteps++
        }
      }
      const failed = [obj, message].find((x): x is Obj => x !== null && (x.isError === true || x.is_error === true))
      if (failed !== undefined) mistakes.push(`failed|${JsonLinesUsageReader.toolName(failed)}`)
    }
    return { tokens, modelSteps, codeSteps: 0, mistakes }
  }

  private static parse(line: string): Obj | null {
    try {
      const value: unknown = JSON.parse(line)
      return JsonLinesUsageReader.isObj(value) ? value : null
    } catch {
      return null
    }
  }

  private static count(usage: Obj, short: string, long: string): number {
    const v = usage[short] ?? usage[long]
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0
  }

  private static toolName(r: Obj): string {
    for (const key of ['toolName', 'tool_name', 'name']) {
      const v = r[key]
      if (typeof v === 'string' && v !== '') return v
    }
    return 'unknown'
  }

  private static isObj(value: unknown): value is Obj {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }
}
