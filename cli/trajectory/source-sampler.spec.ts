import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, expect, test } from 'bun:test'

import { EventLine } from '../../hooks/process/event'
import { SignalFixture } from './signal-fixture'
import { SourceSampler } from './source-sampler'

let fx: SignalFixture
beforeEach(async () => { fx = await SignalFixture.create() })
afterEach(async () => { await fx.close() })

function tamper(sql: string): void {
  fx.store.close()
  const db = new Database(fx.dbPath)
  db.run(sql)
  db.close()
  fx.store.open(fx.dbPath)
}

test('H-08: 10 samples from live, backfill and gz logs give found and no mismatches', async () => {
  const events = SignalFixture.signalEvents()
  const gz = '/events/c1/old.jsonl'
  await fx.files.write(gz, events.slice(16).map((e) => EventLine.serialize(e) + '\n').join(''))
  await fx.files.gzip(gz, `${gz}.gz`)
  await fx.files.remove(gz)
  await fx.add(events.slice(0, 8))
  await fx.add(events.slice(8, 16).map((e) => ({ ...e, source: 'backfill' as const })), 's1.backfill.jsonl')
  expect(fx.store.stepsBySession('s1').some((r) => r.src_file.endsWith('.jsonl.gz'))).toBe(true)
  const results = await new SourceSampler(fx.files, fx.store).check(100, 3)
  expect(results.length).toBe(25)
  expect(results.every((r) => r.found && r.mismatches.length === 0)).toBe(true)
  expect(results.some((r) => r.src_file.endsWith('.gz'))).toBe(true)
  expect(results.every((r) => r.raw.length > 0 && Array.from(r.raw).length <= 300)).toBe(true)
})

test('a changed stored tool is reported as exactly that mismatch', async () => {
  await fx.add([SignalFixture.event(0)])
  tamper("UPDATE step SET tool = 'Edit'")
  const [r] = await new SourceSampler(fx.files, fx.store).check(1, 1)
  expect(r!.found).toBe(true)
  expect(r!.mismatches).toEqual([{ field: 'tool', stored: 'Edit', source: 'Bash' }])
})

test('a changed stored signal is reported', async () => {
  await fx.add([SignalFixture.event(0, { mcp_server: 'a' })])
  tamper("UPDATE step SET mcp_server = 'b'")
  const [r] = await new SourceSampler(fx.files, fx.store).check(1, 1)
  expect(r!.mismatches).toEqual([{ field: 'mcp_server', stored: 'b', source: 'a' }])
})

test('a deleted source file or a wrong line gives found false', async () => {
  const path = await fx.add([SignalFixture.event(0)])
  await fx.files.remove(path)
  const [r] = await new SourceSampler(fx.files, fx.store).check(1, 1)
  expect(r!.found).toBe(false)
  expect(r!.mismatches).toEqual([])
  await fx.files.write(path, 'not json\n')
  expect((await new SourceSampler(fx.files, fx.store).check(1, 1))[0]!.found).toBe(false)
})

test('a live and backfill pair where the value was filled from the other copy is not a mismatch', async () => {
  await fx.add([SignalFixture.event(0)])
  await fx.add([SignalFixture.event(0, { source: 'backfill', permission: { by: 'rule', answer: 'allow', delay_ms: 5 }, tokens: { input: 9, output: 9, cache_read: 0, cache_write: 0 } })], 's1.backfill.jsonl')
  expect(fx.store.stepsBySession('s1')[0]!.signals!.perm_answer).toBe('allow')
  const results = await new SourceSampler(fx.files, fx.store).check(5, 1)
  expect(results.length).toBe(1)
  expect(results[0]!.found).toBe(true)
  expect(results[0]!.mismatches).toEqual([])
})

test('a 3 MB source line does not crash the sampler and raw is cut', async () => {
  const path = await fx.add([SignalFixture.event(0)])
  await fx.files.append(path, 'x'.repeat(3_000_000) + '\n')
  const results = await new SourceSampler(fx.files, fx.store).check(5, 1)
  expect(results.length).toBe(1)
  await fx.files.write(path, 'x'.repeat(3_000_000) + '\n')
  const [r] = await new SourceSampler(fx.files, fx.store).check(1, 1)
  expect(r!.found).toBe(false)
  expect(Array.from(r!.raw).length).toBeLessThanOrEqual(300)
})
