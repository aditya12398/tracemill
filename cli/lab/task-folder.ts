import { createHash } from 'node:crypto'
import { chmod, lstat, copyFile, mkdir, readdir, readFile, readlink, realpath, symlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative } from 'node:path'

interface Entry { rel: string; kind: 'dir' | 'file' | 'link' | 'other'; path: string; mode: number; to: string }
/** a real folder and the place in the copy where it goes */
interface Place { real: string; rel: string }

/** a task's folder: its hash and its copy. A link inside it stays a link inside the copy; what a link outside it points to is copied, so a run never reaches the original */
export class TaskFolder {
  /** one hash of names, kinds, link targets, whether a file can run, and content, also of linked files outside the folder */
  static async seal(dir: string): Promise<string> {
    const hash = createHash('sha256')
    for await (const e of TaskFolder.entries(dir)) {
      hash.update(JSON.stringify([e.kind, e.rel, e.to, e.kind === 'file' ? e.mode & 0o111 : 0]))
      if (e.kind === 'file') hash.update(createHash('sha256').update(await readFile(e.path)).digest())
    }
    return hash.digest('hex')
  }

  /** copies the folder, or only the part at `part`, into `target`, which stands for the folder itself */
  static async copy(dir: string, target: string, part = ''): Promise<void> {
    for await (const e of TaskFolder.entries(dir, part)) {
      const to = join(target, e.rel)
      if (e.kind === 'dir') await mkdir(to, { recursive: true })
      else if (e.kind === 'link') await symlink(e.to, to)
      else if (e.kind === 'file') {
        await copyFile(e.path, to)
        await chmod(to, (e.mode & 0o777) | 0o200)
      } else throw new Error(`${e.rel} is not a file, a folder or a link`)
    }
  }

  private static async *entries(dir: string, part = ''): AsyncGenerator<Entry> {
    const root = await realpath(dir)
    yield* TaskFolder.walk(join(root, part), part, [{ real: root, rel: '' }])
  }

  private static async *walk(path: string, rel: string, places: Place[]): AsyncGenerator<Entry> {
    const st = await lstat(path)
    if (st.isSymbolicLink()) {
      const real = await realpath(path).catch(() => null)
      if (real === null) {
        yield { rel, kind: 'link', path, mode: 0, to: await readlink(path) }
        return
      }
      const home = places.find((p) => TaskFolder.within(p.real, real))
      if (home !== undefined) {
        yield { rel, kind: 'link', path, mode: 0, to: relative(dirname(rel), join(home.rel, relative(home.real, real))) || '.' }
        return
      }
      if (TaskFolder.within(real, places[0]!.real)) throw new Error(`${rel} links to a folder that holds the task itself`)
      yield* TaskFolder.walk(real, rel, [...places, { real, rel }])
    } else if (st.isDirectory()) {
      yield { rel, kind: 'dir', path, mode: st.mode, to: '' }
      for (const name of (await readdir(path)).sort()) yield* TaskFolder.walk(join(path, name), join(rel, name), places)
    } else yield { rel, kind: st.isFile() ? 'file' : 'other', path, mode: st.mode, to: '' }
  }

  private static within(folder: string, path: string): boolean {
    const rel = relative(folder, path)
    return rel === '' || (rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel))
  }
}
