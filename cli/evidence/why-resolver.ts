import type { FileStore } from '../../hooks/process/file-store'
import { Redactor } from '../../hooks/process/redactor'
import type { EvidenceRef } from './evidence'

export type WhyResult =
  | { found: true; src_file: string; src_offset: number; line: string }
  | { found: false; src_file: string; src_offset: number; message: string }

const MAX_BYTES = 4000
const NEWLINE = 0x0a

/** Turns an evidence link back into the raw log line. Never throws. */
export class WhyResolver {
  constructor(private readonly files: FileStore) {}

  async resolve(ref: EvidenceRef): Promise<WhyResult> {
    const { src_file: file, src_offset: offset } = ref
    const gone = (why: string): WhyResult => ({
      found: false, src_file: file, src_offset: offset, message: `raw line is gone: ${file} ${why}`,
    })
    if (file === '' || !Number.isInteger(offset) || offset < 0) {
      return { found: false, src_file: file, src_offset: offset, message: 'link is malformed' }
    }
    const text = await this.read(file)
    if (text === null) return gone('was rotated away or removed')
    const bytes = Buffer.from(text, 'utf8')
    if (offset >= bytes.length) return gone('is now shorter than the link (it was rotated or replaced)')
    const newline = bytes.indexOf(NEWLINE, offset)
    const raw = bytes.subarray(offset, newline === -1 ? bytes.length : newline).toString('utf8')
    if (ref.step_id !== undefined && !raw.includes(JSON.stringify(ref.step_id))) {
      return gone('no longer holds this step at that position (rotated or replaced)')
    }
    const line = Buffer.from(Redactor.text(raw), 'utf8').subarray(0, MAX_BYTES).toString('utf8')
    return { found: true, src_file: file, src_offset: offset, line }
  }

  private async read(file: string): Promise<string | null> {
    try {
      return file.endsWith('.gz') ? await this.files.readGz(file) : await this.files.read(file)
    } catch {
      return null
    }
  }
}
