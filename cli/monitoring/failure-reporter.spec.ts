import { afterEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FailureReporter } from './failure-reporter'
import { NoticeText } from './notice-text'

const dirs: string[] = []
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tm-monitor-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const d of dirs.splice(0)) {
    try { chmodSync(d, 0o700) } catch { /* ignore */ }
    rmSync(d, { recursive: true, force: true })
  }
})

describe('FailureReporter', () => {
  test('writes errors.log and notice.json with 0600 modes and dir 0700', async () => {
    const dir = join(tempDir(), 'pipeline')
    const now = () => Date.UTC(2026, 11, 20, 12, 0, 0)
    const reporter = new FailureReporter(dir, now)

    const notice = await reporter.report('ingest', new Error('disk full'))

    expect(notice).toEqual({ source: 'ingest', at: now(), message: 'disk full' })
    expect(statSync(dir).mode & 0o777).toBe(0o700)
    expect(statSync(join(dir, 'errors.log')).mode & 0o777).toBe(0o600)
    expect(statSync(join(dir, 'notice.json')).mode & 0o777).toBe(0o600)

    const log = readFileSync(join(dir, 'errors.log'), 'utf8')
    expect(log).toBe('2026-12-20T12:00:00.000Z | ingest | disk full\n')
    expect(await FailureReporter.read(dir)).toEqual([notice])
  })

  test('second report of same source replaces notice and appends log line', async () => {
    const dir = tempDir()
    let t = 1000
    const reporter = new FailureReporter(dir, () => t)

    await reporter.report('ingest', new Error('first failure'))
    t = 2000
    await reporter.report('ingest', 'second failure')

    const lines = readFileSync(join(dir, 'errors.log'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('first failure')
    expect(lines[1]).toContain('second failure')
    expect(await FailureReporter.read(dir)).toEqual([
      { source: 'ingest', at: 2000, message: 'second failure' },
    ])
  })

  test('clear removes only that source notice', async () => {
    const dir = tempDir()
    const reporter = new FailureReporter(dir, () => 5000)

    await reporter.report('ingest', new Error('db locked'))
    await reporter.report('judge', new Error('timeout'))
    expect(await FailureReporter.read(dir)).toHaveLength(2)

    await reporter.clear('ingest')
    expect(await FailureReporter.read(dir)).toEqual([
      { source: 'judge', at: 5000, message: 'timeout' },
    ])

    await reporter.clear('judge')
    expect(await FailureReporter.read(dir)).toEqual([])
  })

  test('redacts secrets, strips newlines, and cuts message to 300 chars', async () => {
    const dir = tempDir()
    const reporter = new FailureReporter(dir, () => 10)
    const secret = 'sk-ant-api03-1234567890abcdefghijklmnop'
    const raw = `line1\nline2 with ${secret} and ${'x'.repeat(350)}`

    const notice = await reporter.report('ingest', new Error(raw))

    expect(notice.message).not.toContain(secret)
    expect(notice.message).toContain('[redacted]')
    expect(notice.message).not.toContain('\n')
    expect(notice.message).not.toContain('\r')
    expect(Array.from(notice.message).length).toBe(300)

    const log = readFileSync(join(dir, 'errors.log'), 'utf8')
    expect(log).not.toContain(secret)
    expect(log).toContain('[redacted]')
  })

  test('rotates errors.log at 1 MB and keeps only errors.log.1', async () => {
    const dir = tempDir()
    const logPath = join(dir, 'errors.log')
    const rotatedPath = join(dir, 'errors.log.1')
    writeFileSync(logPath, 'A'.repeat(1024 * 1024), { mode: 0o600 })
    const reporter = new FailureReporter(dir, () => 1234)

    await reporter.report('judge', new Error('after rotate'))

    expect(existsSync(rotatedPath)).toBe(true)
    expect(statSync(rotatedPath).size).toBe(1024 * 1024)
    expect(statSync(rotatedPath).mode & 0o777).toBe(0o600)
    const current = readFileSync(logPath, 'utf8')
    expect(current).toContain('after rotate')
    expect(current.length).toBeLessThan(200)
    expect(statSync(logPath).mode & 0o777).toBe(0o600)
  })

  test('never throws when directory is read-only', async () => {
    const parent = tempDir()
    const roDir = join(parent, 'readonly')
    const reporter = new FailureReporter(roDir, () => 999)
    chmodSync(parent, 0o500)

    const notice = await reporter.report('ingest', new Error('cannot write'))
    expect(notice.source).toBe('ingest')
    expect(notice.message).toBe('cannot write')
    await expect(reporter.clear('ingest')).resolves.toBeUndefined()

    chmodSync(parent, 0o700)
  })

  test('read returns [] when missing or corrupt', async () => {
    const dir = tempDir()
    expect(await FailureReporter.read(dir)).toEqual([])

    writeFileSync(join(dir, 'notice.json'), '{not json')
    expect(await FailureReporter.read(dir)).toEqual([])

    writeFileSync(join(dir, 'notice.json'), JSON.stringify({ notices: [{ source: 'bad', at: 'nope', message: 123 }] }))
    expect(await FailureReporter.read(dir)).toEqual([])
  })
})

describe('NoticeText', () => {
  test('formats plain sentences for ingest and judge', () => {
    expect(NoticeText.line({ source: 'ingest', at: 1, message: 'disk full' }))
      .toBe('The last import failed: disk full. Details: ~/.claude/pipeline/errors.log')
    expect(NoticeText.line({ source: 'judge', at: 2, message: 'timeout' }))
      .toBe('The last judge run failed: timeout. Details: ~/.claude/pipeline/errors.log')
  })

  test('formats status line suffixes without errors', () => {
    expect(NoticeText.statusSuffix([])).toBe('')
    expect(NoticeText.statusSuffix([{ source: 'ingest', at: 1, message: 'x' }]))
      .toBe(' · import failed, see errors.log')
    expect(NoticeText.statusSuffix([{ source: 'judge', at: 1, message: 'x' }]))
      .toBe(' · judge run failed, see errors.log')
    expect(NoticeText.statusSuffix([
      { source: 'ingest', at: 1, message: 'x' },
      { source: 'judge', at: 2, message: 'y' },
    ])).toBe(' · import failed, see errors.log · judge run failed, see errors.log')
  })
})
