import { beforeEach, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import type { GuardRule } from '../../hooks/process/guard/guard-rule'
import { ProofBook } from './proof-book'

const rule = (over: Partial<GuardRule> = {}): GuardRule => ({
  v: 1, id: 'read-first', title: 'Read first', on: { tools: ['Edit'] }, action: 'deny', message: 'read it', fromMistakes: [],
  condition: { kind: 'needs', before: { tools: ['Read'] }, sameFile: true, since: 'session' }, ...over,
})
let files: MemoryFileStore
let book: ProofBook
beforeEach(() => {
  files = new MemoryFileStore()
  book = new ProofBook(files, '/p', 'demo', () => 7)
})

test('nothing tested: no status', async () => {
  expect(await book.status(rule())).toBeNull()
})

test('8 wins and no loss pass the first test; the rule is proven', async () => {
  const d = await book.decide(rule(), 8, 0)
  expect(d.accepted).toBe(true)
  expect(await book.status(rule())).toBe('proven')
})

test('7 wins and no loss do not pass the first test; the rule is rejected and stays so', async () => {
  const d = await book.decide(rule(), 7, 0)
  expect(d.accepted).toBe(false)
  expect(await book.status(rule())).toBe('rejected')
  await expect(book.decide(rule(), 20, 0)).rejects.toThrow()
})

test('every test of a project makes the next one harder', async () => {
  expect(await book.winsNeeded()).toBe(8)
  await book.decide(rule(), 0, 0)
  expect(await book.winsNeeded()).toBeGreaterThan(8)
  await expect(new ProofBook(files, '/p', 'other', () => 7).winsNeeded()).resolves.toBe(8)
})

test('a proof belongs to the exact rule: a changed one is not proven, a new title or new evidence is the same rule', async () => {
  await book.decide(rule(), 9, 0)
  expect(await book.status(rule({ message: 'other words' }))).toBeNull()
  expect(await book.status(rule({ on: { tools: ['Write'] } }))).toBeNull()
  expect(await book.status(rule({ title: 'New title', fromMistakes: ['x'] }))).toBe('proven')
})

test('sync: a proven rule that is on becomes enforced, and proven again when off or only watched', async () => {
  await book.decide(rule(), 9, 0)
  await book.sync([{ mode: 'on', rule: rule() }])
  expect(await book.status(rule())).toBe('enforced')
  await book.sync([{ mode: 'watch', rule: rule() }])
  expect(await book.status(rule())).toBe('proven')
  await book.sync([{ mode: 'on', rule: rule() }])
  await book.sync([])
  expect(await book.status(rule())).toBe('proven')
})

test('sync never makes an untested or rejected rule enforced, and writes nothing for it', async () => {
  await book.sync([{ mode: 'on', rule: rule() }])
  expect(await book.status(rule())).toBeNull()
  await book.decide(rule(), 1, 0)
  const before = await files.read('/p/proofs/demo.jsonl')
  await book.sync([{ mode: 'on', rule: rule() }])
  expect(await files.read('/p/proofs/demo.jsonl')).toBe(before)
})

test('a test cut off before its verdict is finished by the next call and counted once', async () => {
  await files.write('/p/proofs/demo.jsonl', `${JSON.stringify({ v: 1, fixId: ProofBook.fixId(rule()), at: 1, from: null, to: 'proposed', round: 1, note: '' })}\n`)
  expect((await book.decide(rule(), 8, 0)).accepted).toBe(true)
  const other = rule({ id: 'other' })
  expect((await book.decide(other, 8, 0)).accepted).toBe(false)
})

test('a damaged line in the record stops a new test: the number of earlier tests is not known', async () => {
  await files.write('/p/proofs/demo.jsonl', '{half\n')
  await expect(book.decide(rule(), 9, 0)).rejects.toThrow(/damaged/)
})
