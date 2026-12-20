import { expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { ContentSwitch } from './content-switch'

async function on(text: string | null): Promise<boolean> {
  const files = new MemoryFileStore()
  if (text !== null) await files.write('/c.json', text)
  return ContentSwitch.isOn(files, '/c.json')
}

test('Q-07: true only for capture.content exactly true', async () => {
  expect(await on('{"capture":{"content":true}}')).toBe(true)
  expect(await on(null)).toBe(false)
  expect(await on('{not json')).toBe(false)
  expect(await on('{"capture":{"content":"true"}}')).toBe(false)
  expect(await on('{"capture":{"content":1}}')).toBe(false)
  expect(await on('{"capture":{}}')).toBe(false)
  expect(await on('null')).toBe(false)
})

test('an unreadable file is off', async () => {
  const files = new MemoryFileStore()
  files.fail(true)
  expect(await ContentSwitch.isOn(files, '/c.json')).toBe(false)
})
