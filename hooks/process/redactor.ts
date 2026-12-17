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
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
]
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/g
const IN_ADDRESS = /\b([a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/gi
/** `API_KEY=x`, `password: "x"`; the name must end in the secret word, so `max_tokens` is not one */
const NAMED = /((?:api[_-]?key|access[_-]?key|secret|token|password|passwd|pwd)["']?\s*)([:=])(\s*["']?)([^\s"',;&]{4,})/gi

/** Takes key and token shapes out of text before it is kept. It knows common shapes only: not every secret. */
export class Redactor {
  static text(text: string): string {
    let out = text
    for (const shape of SHAPES) out = out.replace(shape, MARK)
    return out
      .replace(BEARER, `$1${MARK}`)
      .replace(IN_ADDRESS, `$1${MARK}`)
      .replace(NAMED, (all, name: string, sign: string, gap: string, value: string) =>
        // after a colon an ordinary word is prose ("token: count"); a value holds a digit or a symbol
        sign === ':' && /^[A-Za-z.]+$/.test(value) || value.startsWith('[') ? all : `${name}${sign}${gap}${MARK}`)
  }
}
