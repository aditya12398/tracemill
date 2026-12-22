import { beforeEach, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { SessionEventReader } from './session-event-reader'
import { CASE, ROOT, ev, folderPath, logOf } from './task-fixture'

let files: MemoryFileStore
let reader: SessionEventReader

beforeEach(() => {
  files = new MemoryFileStore()
  reader = new SessionEventReader(files, ROOT)
})

test('sessionOf names the session of each file kind', () => {
  expect(SessionEventReader.sessionOf('a.jsonl')).toBe('a')
  expect(SessionEventReader.sessionOf('a.backfill.jsonl')).toBe('a')
  expect(SessionEventReader.sessionOf('a.2.jsonl.gz')).toBe('a')
  expect(SessionEventReader.sessionOf('x.y.jsonl')).toBe('x.y')
  expect(SessionEventReader.sessionOf('a.txt')).toBeNull()
  expect(SessionEventReader.sessionOf('a.jsonl.gz')).toBeNull()
  expect(SessionEventReader.sessionOf('')).toBeNull()
})

test('folderOf replaces characters outside the safe set', () => {
  expect(SessionEventReader.folderOf('my case/é')).toBe('my_case__')
  expect(SessionEventReader.folderOf('ok-1.2_x')).toBe('ok-1.2_x')
})

test('read merges live and backfill copies, includes gz, ignores other sessions', async () => {
  await files.write(folderPath('s1'), logOf([ev({ id: 's1:a', ts: 1, intent: '' }), ev({ id: 's1:b', ts: 2 })]))
  await files.write(folderPath('s1', 'backfill.jsonl'), logOf([ev({ id: 's1:a', ts: 1, intent: 'filled', source: 'backfill' })]))
  await files.write(folderPath('s1', '1.jsonl.gz'), logOf([ev({ id: 's1:z', ts: 0 })]))
  await files.write(folderPath('s2'), logOf([ev({ id: 's2:q', ts: 1, session_id: 's2' })]))
  const out = await reader.read(CASE, 's1')
  expect(out.map((e) => e.id)).toEqual(['s1:z', 's1:a', 's1:b'])
  expect(out[1]!.intent).toBe('filled')
})

test('read returns [] for a missing folder and never throws', async () => {
  expect(await reader.read('nope', 's1')).toEqual([])
  await files.write(folderPath('s1'), logOf([ev({ id: 's1:a', ts: 1 })]))
  files.fail(true)
  expect(await reader.read(CASE, 's1')).toEqual([])
})

test('a dotted session id is matched as plain text and malformed lines are skipped', async () => {
  const id = 'a.b(c'
  await files.write(folderPath(id), 'not json\n' + logOf([ev({ id: `${id}:1`, ts: 1, session_id: id })]))
  await files.write(folderPath('aXb(c'), logOf([ev({ id: 'x:1', ts: 1, session_id: 'aXb(c' })]))
  expect((await reader.read(CASE, id)).length).toBe(1)
})

test('a next part of a log belongs to the same session', () => {
  expect(SessionEventReader.sessionOf('s1.part2.jsonl')).toBe('s1')
  expect(SessionEventReader.sessionOf('s1.jsonl')).toBe('s1')
})
