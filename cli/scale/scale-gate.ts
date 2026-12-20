import { test } from 'bun:test'

/** Gates scale tests behind TRACEMILL_SCALE=1 so normal test runs skip them. */
export class ScaleGate {
  static enabled(): boolean {
    return process.env.TRACEMILL_SCALE === '1'
  }

  static readonly test: typeof test = (ScaleGate.enabled() ? test : test.skip) as typeof test
}
