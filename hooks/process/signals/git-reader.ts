import { EventLine } from '../event'
import type { FsLike } from '../../mod-file-store'

const BRANCH = /^ref: refs\/heads\/(.+)$/m
const GITDIR = /^gitdir:\s*(.+?)\s*$/m
const MAX = 100

/** The current branch name, read from `.git/HEAD` through the host's file access. Never runs a command, never lists a folder. */
export class GitReader {
  constructor(private readonly fs: FsLike) {}

  async branch(folder: string): Promise<string> {
    try {
      if (folder.includes('\0')) return ''
      const head = await this.head(folder)
      const name = head === null ? undefined : BRANCH.exec(head.trim())?.[1]
      return name ? EventLine.cut(name.trim(), MAX) : ''
    } catch {
      return ''
    }
  }

  private async head(folder: string): Promise<string | null> {
    try {
      return String(await this.fs.read(`${folder}/.git/HEAD`))
    } catch {
      // `.git` may be a file that points at the real folder (a worktree)
    }
    const pointer = GITDIR.exec(String(await this.fs.read(`${folder}/.git`)))?.[1]
    if (!pointer || pointer.includes('\0')) return null
    const dir = pointer.startsWith('/') ? pointer : `${folder}/${pointer}`
    return String(await this.fs.read(`${dir}/HEAD`))
  }
}
