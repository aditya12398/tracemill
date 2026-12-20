import type { FileStore } from '../../hooks/process/file-store'

export interface OldTabHit {
  name: string
  where: string                  // 'link text' or 'link target'
  context: string                // the matched element's text, cut to 80 code points
}

export class OldTabScan {
  static find(html: string): OldTabHit[] {
    throw new Error('not implemented')
  }

  static scanFile(files: FileStore, path: string): Promise<OldTabHit[]> {
    throw new Error('not implemented')
  }
}
