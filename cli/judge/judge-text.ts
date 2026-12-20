import { Redactor } from '../../hooks/process/redactor'

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g
const INPUT_CAP = 100_000

/** Makes outside text safe to put in a prompt, a reason or a message: no secrets, tags or control characters, cut short. Never throws. */
export class JudgeText {
  static clean(text: string, max = 200): string {
    if (typeof text !== 'string') return ''
    try {
      return Array.from(
        Redactor.text(text.slice(0, INPUT_CAP)).replace(CONTROL, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(),
      ).slice(0, max).join('').trim()
    } catch {
      return ''
    }
  }
}
