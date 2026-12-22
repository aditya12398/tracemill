import { expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { StatusFile } from './status-file'

/** each write takes less time than the one before, so without order the last one would lose */
class SlowStore extends MemoryFileStore {
  readonly written: string[] = []
  private delay = 40
  fail = false

  override async write(path: string, text: string): Promise<void> {
    this.delay = Math.max(0, this.delay - 20)
    await Bun.sleep(this.delay)
    if (this.fail) throw new Error('disk full')
    this.written.push(text)
    await super.write(path, text)
  }
}

test('the final write is the last one, whatever progress was still under way', async () => {
  const files = new SlowStore()
  const status = new StatusFile(files, '/s')
  for (const n of [1, 2, 3, 4]) status.progress(`running ${n}`)
  await Bun.sleep(1)
  for (const n of [5, 6]) status.progress(`running ${n}`)
  await status.write('done')
  await Bun.sleep(60)
  expect(await files.read('/s')).toBe('done')
  expect(files.written.length).toBeLessThan(4)
})

test('progress that fails is not an error; a final write that fails is', async () => {
  const files = new SlowStore()
  files.fail = true
  const status = new StatusFile(files, '/s')
  status.progress('running')
  await Bun.sleep(40)
  await expect(status.write('done')).rejects.toThrow('disk full')
  files.fail = false
  await status.write('done')
  expect(await files.read('/s')).toBe('done')
})
