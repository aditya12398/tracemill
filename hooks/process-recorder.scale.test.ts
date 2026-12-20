import { expect, test } from 'claude-code/testing'

import { LOG, MANIFEST, TRANSCRIPT, p95, stamp, start, world } from './process/fixtures/recorder-world'

const SCALE_ON = typeof process !== 'undefined' && process.env?.TRACEMILL_SCALE === '1'

test('recorder overhead, 2,000 calls: p95 <= 10 ms, max < 100 ms', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Specs', [TRANSCRIPT]: '' }
  world(on, files, { toasts: [], denied: false })
  await $.session.start(start)
  const times: number[] = []
  for (let i = 0; i < 2000; i++) {
    const t = stamp()
    await $.tool.call({ tool: 'Read', file_path: '/x' } as any)
    times.push(stamp() - t)
  }
  const p = p95(times)
  const max = Math.max(...times)
  console.log(`SCALE recorder 2k p95=${p.toFixed(3)}ms max=${max.toFixed(3)}ms`)
  expect(p).toBeLessThanOrEqual(10)
  expect(max).toBeLessThan(100)
})

if (SCALE_ON) {
  test('X-04: recorder overhead: 100,000 calls p95 <= 10 ms', async ($, on) => {
    const files: Record<string, string> = { [MANIFEST]: 'Stage: Specs', [TRANSCRIPT]: '' }
    world(on, files, { toasts: [], denied: false })
    await $.session.start(start)
    const times: number[] = []
    for (let i = 0; i < 100_000; i++) {
      const t = stamp()
      await $.tool.call({ tool: 'Read', file_path: '/x' } as any)
      times.push(stamp() - t)
    }
    const p = p95(times)
    const max = Math.max(...times)
    const logLen = files[LOG]?.length ?? 0
    console.log(`SCALE X-04 recorder 100k p95=${p.toFixed(3)}ms max=${max.toFixed(3)}ms logBytes=${logLen}`)
    expect(p).toBeLessThanOrEqual(10)
    expect(logLen).toBeLessThan(50_000_000)
  })
}
