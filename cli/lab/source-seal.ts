import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, readlink } from 'node:fs/promises'
import { join } from 'node:path'

/** one hash of everything in a folder: names, kinds, link targets, whether a file can run, and content; links are not followed */
export class SourceSeal {
  static async of(dir: string): Promise<string> {
    const hash = createHash('sha256')
    await SourceSeal.add(dir, '', hash)
    return hash.digest('hex')
  }

  private static async add(root: string, rel: string, hash: ReturnType<typeof createHash>): Promise<void> {
    const path = join(root, rel)
    const st = await lstat(path)
    if (st.isSymbolicLink()) hash.update(JSON.stringify(['link', rel, await readlink(path)]))
    else if (st.isDirectory()) {
      hash.update(JSON.stringify(['dir', rel]))
      for (const name of (await readdir(path)).sort()) await SourceSeal.add(root, join(rel, name), hash)
    } else if (st.isFile()) {
      hash.update(JSON.stringify(['file', rel, st.mode & 0o111, st.size]))
      hash.update(await readFile(path))
    } else hash.update(JSON.stringify(['other', rel]))
  }
}
