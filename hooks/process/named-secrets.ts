const MARK = '[redacted]'

interface Rule { /** the name with its sign */ name: RegExp; /** what stands right after it */ value: RegExp; /** true when this value is no secret */ keep: (name: string, value: string) => boolean }

const LETTERS = /^["']?[A-Za-z.]+["']?$/
const PARSER_WORDS = /^.(?:unexpected|missing|invalid|expired) token.?$/i
/** the few names that hold no secret, though they end in the word for one; any other name is taken for a secret */
const HARMLESS = /(?:^|[^a-z0-9])(?:cache|sort|primary|foreign|partition|max|min)[_-](?:key|token)["']?[=:\s]*["']?$/i
const ORDINARY = /^["']?(?:[a-z]+(?:[_-][a-z]+)*|\d{1,6})["']?$/i

const RULES: Rule[] = [
  // `--password x`, `--api-key "x y"`; a flag that begins with no- takes no value
  { name: /(?<![\w-])(?=[\w-]*-(?:\w*_)?(?:api[-_]?key|secret|token|password|passwd|pass)(?:=|\s))[\w-]+(?:=|\s+)/gi, value: /(?![=:]\s)(?:"[^"]*"|'[^']*'|[^\s"'-][^\s"']*)/y, keep: (name) => /^--no-[\w-]*\s+$/i.test(name) },
  // `DB_PASS=x`: capitals, as in the environment
  { name: /(?<![A-Z0-9_])[A-Z0-9_]*_(?:KEY|PASS|PASSWORD|SECRET|TOKEN|PWD|CREDENTIALS)=/g, value: /"[^"]*"|'[^']*'|[^\s"';&|]{4,}/y, keep: () => false },
  // `"STRIPE_KEY": "x"`, on one line
  { name: /(?<![A-Z0-9_])[A-Z0-9_]*_(?:KEY|PASS|PASSWORD|SECRET|TOKEN|PWD|CREDENTIALS)["']?[ \t]*:[ \t]*/g, value: /"[^"\n]*"|'[^'\n]*'|[^\s"';,&|{}[\]]{4,}/y, keep: (_name, value) => LETTERS.test(value) },
  // `password: "x y"`; after a colon an ordinary word is prose
  { name: /(?:api[_-]?key|access[_-]?key|secret|token|password|passwd|pwd)["']?\s*[:=]\s*/gi, value: /"[^"]{4,}"|'[^']{4,}'/y, keep: (name, value) => name.includes(':') && (LETTERS.test(value) || PARSER_WORDS.test(value)) },
  // `api_key=x`; the name must end in the secret word, so `max_tokens` is not one
  { name: /(?:api[_-]?key|access[_-]?key|secret|token|password|passwd|pwd)["']?\s*[:=]\s*["']?/gi, value: /[^\s"',;&]{4,}/y, keep: (name, value) => value.startsWith('[') || (name.includes(':') && LETTERS.test(value)) },
]

/**
 * Finds the values that follow the name of a secret. Every name is looked at, also one that stands inside the value
 * of another, and all values go at once: so no rule can hide a secret from the next.
 */
export class NamedSecrets {
  static hide(text: string): string {
    const spans = RULES.flatMap((r) => NamedSecrets.spans(text, r)).sort((a, b) => a[0] - b[0])
    let out = ''
    let at = 0
    for (let i = 0; i < spans.length;) {
      const start = spans[i]![0]
      let end = spans[i]![1]
      while (++i < spans.length && spans[i]![0] <= end) end = Math.max(end, spans[i]![1])
      out += text.slice(at, start) + MARK
      at = end
    }
    return out + text.slice(at)
  }

  private static spans(text: string, r: Rule): [number, number][] {
    const out: [number, number][] = []
    let bare = 0
    for (const m of text.matchAll(r.name)) {
      const start = m.index + m[0].length
      const quoted = /["']/.test(text[start] ?? '')
      // inside a value without quotes that goes already: it ends at the same place
      if (!quoted && start < bare) continue
      r.value.lastIndex = start
      const value = r.value.exec(text)?.[0]
      if (value === undefined) continue
      const name = /[\w-]*$/.exec(text.slice(Math.max(0, m.index - 60), m.index))![0] + m[0]
      if (r.keep(m[0], value) || (HARMLESS.test(name) && ORDINARY.test(value))) continue
      if (!quoted) bare = start + value.length
      if (value.length > (quoted ? 2 : 0)) out.push(quoted ? [start + 1, start + value.length - 1] : [start, start + value.length])
    }
    return out
  }
}
