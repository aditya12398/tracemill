import { describe, expect, test } from 'bun:test'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'

import type { EvidenceRef } from './evidence'
import { WhyResolver } from './why-resolver'

const FILE = '/ev/case/S.jsonl'
// built in pieces so no secret scanner mistakes this made-up value for a real one
const SECRET = ['sk', '-ant-', 'api03-ABCDEFGHIJKLMNOPQRST'].join('')
const line = (id: string, extra = '') => JSON.stringify({ id, ts: 1, note: extra })
const lines = [line('s1'), line('s2', 'café ü'), line('s3')]
const text = lines.join('\n') + '\n'
const offsetOf = (n: number): number => Buffer.byteLength(lines.slice(0, n).map(l => l + '\n').join(''))

const setup = (content: string = text) => {
  const files = new MemoryFileStore()
  void files.write(FILE, content)
  return { files, resolver: new WhyResolver(files) }
}

describe('WhyResolver', () => {
  test('E-03: the link to line 2 returns exactly line 2', async () => {
    const { resolver } = setup()
    const result = await resolver.resolve({ src_file: FILE, src_offset: offsetOf(1), step_id: 's2' })
    expect(result).toEqual({ found: true, src_file: FILE, src_offset: offsetOf(1), line: lines[1] })
  })

  test('offset 0 and a last line with no trailing newline both resolve', async () => {
    const { files, resolver } = setup()
    const first = await resolver.resolve({ src_file: FILE, src_offset: 0 })
    expect(first).toMatchObject({ found: true, line: lines[0] })
    await files.write(FILE, lines.join('\n'))
    const last = await resolver.resolve({ src_file: FILE, src_offset: offsetOf(2), step_id: 's3' })
    expect(last).toMatchObject({ found: true, line: lines[2] })
  })

  test('offsets count bytes: multi-byte characters before the offset are counted in bytes', async () => {
    const { resolver } = setup()
    const after = await resolver.resolve({ src_file: FILE, src_offset: offsetOf(2) })
    expect(after).toMatchObject({ found: true, line: lines[2] })
    expect(offsetOf(2)).toBeGreaterThan(lines.slice(0, 2).join('\n').length + 1)
  })

  test('E-03: a missing file is reported as gone', async () => {
    const files = new MemoryFileStore()
    const result = await new WhyResolver(files).resolve({ src_file: FILE, src_offset: 0 })
    expect(result.found).toBe(false)
    expect(result.found === false && result.message.startsWith('raw line is gone')).toBe(true)
  })

  test('E-03: a file replaced by a shorter one is reported as gone', async () => {
    const { files, resolver } = setup()
    await files.write(FILE, 'x\n')
    const result = await resolver.resolve({ src_file: FILE, src_offset: offsetOf(2), step_id: 's3' })
    expect(result.found).toBe(false)
    expect(result.found === false && result.message.startsWith('raw line is gone')).toBe(true)
  })

  test('E-03: a same-size file that no longer holds this step is reported as gone', async () => {
    const { files, resolver } = setup()
    const replaced = [line('z1'), line('z2'), line('z3')].join('\n') + '\n'
    await files.write(FILE, replaced)
    const result = await resolver.resolve({ src_file: FILE, src_offset: offsetOf(1), step_id: 's2' })
    expect(result.found).toBe(false)
    expect(result.found === false && result.message).toBe(
      'raw line is gone: /ev/case/S.jsonl no longer holds this step at that position (rotated or replaced)',
    )
  })

  test('a gz segment resolves with an offset inside the decompressed text', async () => {
    const files = new MemoryFileStore()
    await files.write('/ev/case/S.1.jsonl', text)
    await files.gzip('/ev/case/S.1.jsonl', '/ev/case/S.1.jsonl.gz')
    const result = await new WhyResolver(files).resolve({
      src_file: '/ev/case/S.1.jsonl.gz', src_offset: offsetOf(1), step_id: 's2',
    })
    expect(result).toMatchObject({ found: true, line: lines[1] })
  })

  test('malformed links are reported without throwing', async () => {
    const { resolver } = setup()
    const bad: EvidenceRef[] = [
      { src_file: FILE, src_offset: -1 },
      { src_file: '', src_offset: 0 },
      { src_file: FILE, src_offset: NaN },
    ]
    for (const ref of bad) {
      const result = await resolver.resolve(ref)
      expect(result).toMatchObject({ found: false, message: 'link is malformed' })
    }
  })

  test('a seeded secret in the raw line comes back redacted', async () => {
    const { resolver } = setup(line('s9', SECRET) + '\n')
    const result = await resolver.resolve({ src_file: FILE, src_offset: 0, step_id: 's9' })
    expect(result.found).toBe(true)
    expect(result.found && result.line).not.toContain(SECRET)
    expect(result.found && result.line).toContain('[redacted]')
  })
})
