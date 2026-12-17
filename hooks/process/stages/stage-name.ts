const MAX = 40

/** A stage name that came from a file in a project. It can end up in a suggested rule, so it is kept plain. */
export class StageName {
  static clean(value: unknown): string {
    if (typeof value !== 'string') return ''
    const plain = value.replace(/\s+/g, ' ').replace(/[^\p{L}\p{M}\p{N} ._()&+'/-]/gu, '')
    return Array.from(plain.replace(/ +/g, ' ').trim()).slice(0, MAX).join('').trim()
  }
}
