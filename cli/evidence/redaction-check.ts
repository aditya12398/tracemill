import { Redactor } from '../../hooks/process/redactor'

/**
 * Checks that seeded secrets do not reach kept text. Uses Redactor, so it only knows the
 * shapes Redactor knows. Documented gap (E-05): an unknown secret shape is not found.
 */
export class RedactionCheck {
  static readonly SEEDS: string[] = [
    'sk-ant-api03-ABCDEFGHIJKLMNOPQRST',
    'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    'AKIAABCDEFGHIJKLMNOP',
    'Bearer abcdefghijklmnopqrstuvwxyz0123',
    'password=hunter2hunter2',
    '-----BEGIN PRIVATE KEY-----',
  ]

  /** every seed that occurs literally in the text; an empty list means clean */
  static leaks(text: string, seeds: string[] = RedactionCheck.SEEDS): string[] {
    return seeds.filter(seed => text.includes(seed))
  }

  /** true when Redactor would still change the text, so something redactable was kept unredacted */
  static residual(text: string): boolean {
    return Redactor.text(text) !== text
  }
}
