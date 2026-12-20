import type { FailureMode } from '../failure-modes/failure-mode'

/** test helper: a mode with a 5-line template */
export class WhyFixture {
  static mode(lines?: string[]): FailureMode {
    return {
      id: 'loop', name: 'Loop', rule: 'The same step repeated with the same result.',
      why_template: lines ?? [
        'The call to {tool} ({target}) failed.',
        'It happened {count} times: {label}.',
        'Line three.', 'Line four.', 'Line five.',
      ],
      example: '', handcheck_id: 'mode:loop',
    }
  }
}
