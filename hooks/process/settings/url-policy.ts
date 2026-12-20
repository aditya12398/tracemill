import { ConfigError } from './config-error'

export interface ParsedUrl { scheme: 'http' | 'https'; host: string; port: number | null; path: string; text: string }

const SHAPE = /^(https?):\/\/(localhost|127\.0\.0\.1|\[::1\]|[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?::([0-9]{1,5}))?(\/[A-Za-z0-9._~/-]*)?$/i
const BAD = 'the address must start with https:// (http:// is allowed only for localhost) and hold no password, query or spaces'
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]']

/** Which addresses may be stored: https always, http only for this machine. No credentials, query or fragment. */
export class UrlPolicy {
  static parse(text: string, options: { httpsOnly?: boolean } = {}): ParsedUrl {
    const t = text.trim()
    const m = t.length <= 300 ? SHAPE.exec(t) : null
    if (m === null) throw new ConfigError(BAD)
    const scheme = m[1].toLowerCase() as 'http' | 'https'
    const host = m[2].toLowerCase()
    const port = m[4] === undefined ? null : Number(m[4])
    if (port !== null && (port < 1 || port > 65535)) throw new ConfigError(BAD)
    const path = (m[5] ?? '').replace(/\/+$/, '')
    if (scheme === 'http') {
      if (options.httpsOnly) throw new ConfigError(BAD)
      if (!LOOPBACK.includes(host)) throw new ConfigError('http:// is allowed only for localhost; use https://')
    }
    return { scheme, host, port, path, text: `${scheme}://${host}${port === null ? '' : `:${port}`}${path}` }
  }

  static isLoopback(parsed: ParsedUrl): boolean {
    return LOOPBACK.includes(parsed.host)
  }
}
