import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SessionNames } from './session-names'

const lines = (...records: object[]): string => records.map((r) => JSON.stringify(r)).join('\n')
const ai = (aiTitle: string): object => ({ type: 'ai-title', aiTitle })

describe('session names', () => {
  test('uses the latest title, a custom title over a generated one, and skips the rest', async () => {
    const root = mkdtempSync(join(tmpdir(), 'names-'))
    mkdirSync(join(root, 'proj'))
    writeFileSync(join(root, 'proj', 's1.jsonl'), lines(ai('First'), ai('Latest')))
    writeFileSync(join(root, 'proj', 's2.jsonl'), lines({ type: 'custom-title', customTitle: 'Mine' }, ai('Generated')) + '\n{"type":"ai-title" broken')
    writeFileSync(join(root, 'proj', 's3.jsonl'), lines({ type: 'user', message: 'talks about "ai-title"' }))
    expect(await new SessionNames(root).read(['s1', 's2', 's3', 'gone'])).toEqual({ s1: 'Latest', s2: 'Mine' })
    rmSync(root, { recursive: true, force: true })
  })

  test('a missing projects folder gives no names', async () => {
    expect(await new SessionNames('/no/such/folder').read(['s1'])).toEqual({})
  })
})

describe('secrets in titles', () => {
  test('a key in a title or a branch name does not reach the page', async () => {
    const root = mkdtempSync(join(tmpdir(), 'keys-'))
    mkdirSync(join(root, 'proj'))
    const key = ['sk', '-ant-', 'Ab3'.repeat(12)].join('')
    writeFileSync(join(root, 'proj', 's1.jsonl'), lines(ai(`use ${key}`), { type: 'user', gitBranch: `try/${key}` }))
    const names = new SessionNames(root)
    expect(await names.read(['s1'])).toEqual({ s1: 'use [redacted]' })
    expect(await names.branches(['s1'])).toEqual({ s1: 'try/[redacted]' })
    rmSync(root, { recursive: true, force: true })
  })
})

describe('session branches', () => {
  test('is the last named branch of each session; a detached head is not a branch', async () => {
    const root = mkdtempSync(join(tmpdir(), 'branches-'))
    mkdirSync(join(root, 'proj'))
    const on = (gitBranch: string): object => ({ type: 'user', gitBranch })
    writeFileSync(join(root, 'proj', 's1.jsonl'), lines(on('main'), on('feature/x'), on('HEAD')))
    writeFileSync(join(root, 'proj', 's2.jsonl'), lines(on('HEAD'), { type: 'user', message: 'says "gitBranch"' }))
    expect(await new SessionNames(root).branches(['s1', 's2'])).toEqual({ s1: 'feature/x' })
    rmSync(root, { recursive: true, force: true })
  })
})
