export type WorkClass = 'bugfix' | 'refactor' | 'test' | 'docs' | 'ops' | 'feature'

/** the words of a request that say what kind of work it asks for */
export class RequestWord {
  /** per kind, in the order kinds are tried; each list is in priority order */
  static readonly KINDS: [WorkClass, string[]][] = [
    ['bugfix', ['fix', 'bug', 'broken', 'error', 'crash', 'failing', 'fails', 'wrong', 'not working', 'does nothing']],
    ['refactor', ['refactor', 'rename', 'clean up', 'simplify', 'restructure', 'tidy']],
    ['test', ['test', 'tests', 'coverage']],
    ['docs', ['docs', 'readme', 'documentation', 'changelog']],
    ['ops', ['deploy', 'release', 'publish', 'install', 'config', 'pipeline', 'push', 'version']],
    ['feature', ['add', 'implement', 'build', 'create', 'support']],
  ]
  /** a long prompt is often a paste: words far down say little about what is asked */
  private static readonly LOOK = 1000

  static says(text: string, word: string): boolean {
    return RequestWord.at(text, word) >= 0
  }

  static kindOf(word: unknown): WorkClass | null {
    return typeof word === 'string' ? RequestWord.KINDS.find(([, words]) => words.includes(word))?.[0] ?? null : null
  }

  /** for a prompt stored only up to `kept` code points: the first word after them that names work; '' when the kept part names it itself, or nothing does */
  static beyond(text: string, kept: number): string {
    const all = Array.from(text)
    if (all.length <= kept) return ''
    const words = RequestWord.KINDS.flatMap(([, w]) => w)
    const stored = all.slice(0, kept).join('')
    if (words.some((w) => RequestWord.says(stored, w))) return ''
    const near = all.slice(0, RequestWord.LOOK).join('')
    let best = ''
    let where = Infinity
    for (const w of words) {
      const i = RequestWord.at(near, w)
      if (i >= 0 && i < where) [best, where] = [w, i]
    }
    return best
  }

  private static at(text: string, word: string): number {
    return text.search(new RegExp(`(?<![\\w@./-])${word.split(' ').join('\\s+')}(?![\\w/-]|\\.\\w)`, 'i'))
  }
}
