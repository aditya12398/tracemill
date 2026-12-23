import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ImportBackup } from './import-backup'

const root = mkdtempSync(join(tmpdir(), 'tm-import-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('an import with a backup is reported only when a finished backup is on disk', () => {
  expect(ImportBackup.exists(root)).toBe(false)
  mkdirSync(join(root, 'backups', 'events-20261201.part'), { recursive: true })
  expect(ImportBackup.exists(root)).toBe(false)
  mkdirSync(join(root, 'backups', 'events-20261201'))
  expect(ImportBackup.exists(root)).toBe(true)
})
