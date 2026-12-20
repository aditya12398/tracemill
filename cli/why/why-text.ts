import { Redactor } from '../../hooks/process/redactor'

/** Cleans text taken from a log before it is shown or sent: control characters out, secrets redacted, cut by code points. */
export class WhyText {
  static controlToSpace(s: string): string {
    return s.replace(/[\x00-\x1f\x7f]/g, ' ')
  }

  static cut(s: string, max: number): string {
    return Array.from(s).slice(0, max).join('')
  }

  static clean(s: string, max = 200): string {
    return WhyText.cut(Redactor.text(WhyText.controlToSpace(s)), max)
  }
}
