import type { WhyResult } from './why-writer'

export class WhyCost {
  static line(results: WhyResult[]): string {
    const parts = ['Recording and counting cost 0 tokens']
    if (results.some(r => r.source === 'model')) {
      const n = results.reduce((a, r) => a + r.tokens, 0)
      const models = [...new Set(results.filter(r => r.source === 'model').map(r => r.model))].sort()
      parts.push(`Model-written why used ${n.toLocaleString('en-US')} tokens (${models.join(', ')})`)
    }
    const budget = results.filter(r => r.note === 'budget exhausted').length
    if (budget) parts.push(`${budget} used the template because the token budget was used up`)
    const off = results.filter(r => r.note.startsWith('model unavailable')).length
    if (off) parts.push(`${off} used the template because the model was unavailable`)
    const line = parts.join('. ')
    return parts.length > 1 ? line + '.' : line
  }
}
