import { gunzipSync, gzipSync } from 'node:zlib'
import * as fs from 'node:fs/promises'
import { dirname } from 'node:path'

import type { FileStore } from '../hooks/process/file-store'

const MISSING = 'ENOENT'
/** what the store creates holds prompts and commands: for its owner only */
const DIR_MODE = 0o700
const FILE_MODE = 0o600

/** FileStore over node:fs. Missing files read as null (or 0 and []). */
export class NodeFileStore implements FileStore {
  async read(path: string): Promise<string | null> {
    try {
      return await fs.readFile(path, 'utf8')
    } catch (e) {
      return NodeFileStore.absent(e) ? null : Promise.reject(e)
    }
  }

  async readFrom(path: string, byteOffset: number): Promise<string | null> {
    try {
      return (await fs.readFile(path)).subarray(byteOffset).toString('utf8')
    } catch (e) {
      return NodeFileStore.absent(e) ? null : Promise.reject(e)
    }
  }

  async append(path: string, text: string): Promise<void> {
    await fs.mkdir(dirname(path), { recursive: true, mode: DIR_MODE })
    await fs.appendFile(path, text, { encoding: 'utf8', mode: FILE_MODE })
  }

  async write(path: string, text: string): Promise<void> {
    await fs.mkdir(dirname(path), { recursive: true, mode: DIR_MODE })
    await fs.writeFile(path, text, { encoding: 'utf8', mode: FILE_MODE })
    // a file that was already there keeps its old mode unless told
    await fs.chmod(path, FILE_MODE)
  }

  async replace(path: string, text: string): Promise<void> {
    const real = await fs.realpath(path)
    // the rename below would get past a file its owner made read-only
    await fs.access(real, fs.constants.W_OK)
    const temp = `${real}.${process.pid}.tmp`
    try {
      await fs.writeFile(temp, text, { encoding: 'utf8', mode: FILE_MODE, flag: 'wx' })
      await fs.chmod(temp, (await fs.stat(real)).mode & 0o777)
      await fs.rename(temp, real)
    } catch (e) {
      await fs.rm(temp, { force: true })
      throw e
    }
  }

  async size(path: string): Promise<number> {
    try {
      return (await fs.stat(path)).size
    } catch (e) {
      return NodeFileStore.absent(e) ? 0 : Promise.reject(e)
    }
  }

  async list(dir: string): Promise<string[]> {
    try {
      return await fs.readdir(dir)
    } catch (e) {
      return NodeFileStore.absent(e) ? [] : Promise.reject(e)
    }
  }

  async rename(from: string, to: string): Promise<void> {
    await fs.rename(from, to)
  }

  async remove(path: string): Promise<void> {
    await fs.rm(path, { force: true })
  }

  async gzip(from: string, to: string): Promise<void> {
    await fs.writeFile(to, gzipSync(await fs.readFile(from)), { mode: FILE_MODE })
    await fs.unlink(from)
  }

  async readGz(path: string): Promise<string | null> {
    try {
      return gunzipSync(await fs.readFile(path)).toString('utf8')
    } catch (e) {
      return NodeFileStore.absent(e) ? null : Promise.reject(e)
    }
  }

  private static absent(e: unknown): boolean {
    return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === MISSING
  }
}
