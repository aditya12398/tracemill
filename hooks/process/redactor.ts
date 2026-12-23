const MARK = '[redacted]'

/** key shapes that name themselves by their prefix */
const SHAPES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsk-[A-Za-z0-9_-]{8,}/g,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\b(?:npm|hf)_[A-Za-z0-9]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bglpat-[A-Za-z0-9_-]{20,}/g,
  /\bwhsec_[A-Za-z0-9+/=]{16,}/g,
  /\bhttps:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
]
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/g
const BASIC = /\b(Authorization:\s*Basic\s+)[A-Za-z0-9+/=]{6,}/gi
/** `--password x`, `--api-key "x y"`; each word is looked at once, so long text takes no longer than its length */
const OPTION = /((?<![\w-])(?=[\w-]*-(?:\w*_)?(?:api[-_]?key|secret|token|password|passwd|pass)(?:=|\s))[\w-]+(?:=|\s+))(?![=:]\s)("[^"]*"|'[^']*'|[^\s"'-][^\s"']*)/gi
/** `DB_PASS=x`, `STRIPE_KEY="x y"`, `"STRIPE_KEY": "x"`: capitals, as in the environment */
const ENV = /((?<![A-Z0-9_])[A-Z0-9_]*_(?:KEY|PASS|PASSWORD|SECRET|TOKEN|PWD|CREDENTIALS)(?:=|["']?\s*:\s*))("[^"]*"|'[^']*'|[^\s"';&|]{4,})/g
/** a word that every pattern for a named value needs */
const NAMES = /key|secret|token|pass|pwd|credentials|basic/i
/** a named value in quotes, with its spaces */
const QUOTED = /((?:api[_-]?key|access[_-]?key|secret|token|password|passwd|pwd)["']?\s*[:=]\s*)("[^"]{4,}"|'[^']{4,}')/gi
const IN_ADDRESS = /((?<![a-z0-9+.-])[a-z0-9+.-]+:\/\/[^\s/:@]*:)[^\s/@]+(?=@)/gi
/** `API_KEY=x`, `password: "x"`; the name must end in the secret word, so `max_tokens` is not one */
const NAMED = /((?:api[_-]?key|access[_-]?key|secret|token|password|passwd|pwd)["']?\s*)([:=])(\s*["']?)([^\s"',;&]{4,})/gi

/** the few names that hold no secret, though they end in the word for one; any other name is taken for a secret */
const HARMLESS = /(?:^|[^a-z0-9])(?:cache|sort|primary|foreign|partition|max|min)[_-](?:key|token)["']?[=:\s]*$/i
const ORDINARY = /^["']?(?:[a-z]+(?:[_-][a-z]+)*|\d{1,6})["']?$/i
const PARSER_WORDS = /^.(?:unexpected|missing|invalid|expired) token.?$/i

/** Takes key and token shapes out of text before it is kept. It knows common shapes only: not every secret. */
export class Redactor {
  /** the value goes, its quotes stay */
  private static value(all: string, name: string, value: string): string {
    if (Redactor.ordinary(name, value) || /^--no-[\w-]*\s+$/i.test(name)) return all
    const quote = /^["']/.test(value) ? value[0]! : ''
    return `${name}${quote}${MARK}${quote}`
  }

  /** `CACHE_KEY=user-list`, `MAX_TOKEN=4096` */
  private static ordinary(name: string, value: string): boolean {
    return HARMLESS.test(name) && ORDINARY.test(value)
  }

  static text(text: string): string {
    let out = text
    for (const shape of SHAPES) out = out.replace(shape, MARK)
    out = out.replace(BEARER, `$1${MARK}`).replace(IN_ADDRESS, `$1${MARK}`)
    // most texts name no secret, and this runs on every event
    if (!NAMES.test(out)) return out
    return out
      .replace(BASIC, `$1${MARK}`)
      .replace(OPTION, Redactor.value)
      .replace(ENV, Redactor.value)
      .replace(QUOTED, (all, name: string, value: string) => (name.includes(':') && (/^.[A-Za-z.]+.$/.test(value) || PARSER_WORDS.test(value)) ? all : Redactor.value(all, name, value)))
      .replace(NAMED, (all, name: string, sign: string, gap: string, value: string, at: number, whole: string) =>
        // after a colon an ordinary word is prose ("token: count"); a value holds a digit or a symbol
        sign === ':' && /^[A-Za-z.]+$/.test(value) || value.startsWith('[') || (sign === '=' && Redactor.ordinary(`${/[\w-]*$/.exec(whole.slice(Math.max(0, at - 60), at))![0]}${name.trim()}=`, value)) ? all : `${name}${sign}${gap}${MARK}`)
  }
}
