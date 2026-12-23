import type { Fact, FactId } from './fact'
import { FactFormat } from './fact-format'

export type TemplatePart = { text: string } | { fact: Fact; text: string }

/**
 * Fills a sentence template such as "Thinking took {time.thinkingShare} of all time" from facts.
 * Every {id} must name a fact that exists; a missing one throws, so a page can never show a made-up figure.
 */
export class FactTemplate {
  static parts(template: string, facts: ReadonlyMap<FactId, Fact>): TemplatePart[] {
    const out: TemplatePart[] = []
    const re = /\{([a-zA-Z]+\.[a-zA-Z]+)\}/g
    let last = 0
    for (let m = re.exec(template); m !== null; m = re.exec(template)) {
      if (m.index > last) out.push({ text: template.slice(last, m.index) })
      const fact = facts.get(m[1] as FactId)
      if (!fact) throw new Error(`template names unknown fact ${m[1]}`)
      out.push({ fact, text: FactFormat.figure(fact) })
      last = m.index + m[0].length
    }
    if (last < template.length) out.push({ text: template.slice(last) })
    return out
  }

  static plain(template: string, facts: ReadonlyMap<FactId, Fact>): string {
    return FactTemplate.parts(template, facts).map((p) => p.text).join('')
  }
}
