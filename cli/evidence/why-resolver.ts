import type { FileStore } from '../../hooks/process/file-store'
import type { EvidenceRef } from './evidence'

export type WhyResult =
  | { found: true; src_file: string; src_offset: number; line: string }
  | { found: false; src_file: string; src_offset: number; message: string }

export class WhyResolver {
  constructor(private readonly files: FileStore) {}

  resolve(ref: EvidenceRef): Promise<WhyResult> {
    throw new Error('not implemented')
  }
}
