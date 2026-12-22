import { createHash } from 'node:crypto'

import { GuardFile, type LiveGuard } from '../../hooks/process/guard/guard-file'
import type { FileStore } from '../../hooks/process/file-store'
import type { Install } from './install-record'

/** `exact`: the file is byte for byte what it was before the install */
export type UndoResult = { ok: true; exact: boolean } | { ok: false; reason: string }

/** takes one install back: the whole file when nothing else changed since, else only what the install put there */
export class Undoer {
  constructor(private readonly files: FileStore) {}

  static hash(text: string): string {
    return createHash('sha256').update(text).digest('hex')
  }

  /** `history`: every install so far; it tells whether a heading was ours */
  async undo(i: Install, history: Install[]): Promise<UndoResult> {
    return i.kind === 'text' ? this.text(i, history) : this.guards(i)
  }

  private async text(i: Extract<Install, { kind: 'text' }>, history: Install[]): Promise<UndoResult> {
    const now = await this.files.read(i.path)
    if (now === null) return { ok: false, reason: `${i.path} is not there` }
    if (now.endsWith(i.added)) {
      const back = now.slice(0, now.length - i.added.length)
      if (Undoer.hash(back) === i.before) return this.put(i.path, back, true)
    }
    const at = Undoer.line(now, i.bullet)
    if (at === 'none') return { ok: false, reason: `the line is not in ${i.path} any more, so there is nothing to take out` }
    if (at === 'many') return { ok: false, reason: `the line is in ${i.path} more than once. Take the right one out by hand` }
    // the empty line that was put before it goes too
    const from = now.slice(0, at).endsWith('\n\n') ? at - 1 : at
    let back = now.slice(0, from) + now.slice(at + i.bullet.length + 1)
    const ours = history.some((o) => o.kind === 'text' && o.path === i.path && o.added.includes(`${i.heading}\n`))
    if (ours) back = Undoer.withoutEmpty(back, i.heading)
    return this.put(i.path, back, Undoer.hash(back) === i.before)
  }

  private async guards(i: Extract<Install, { kind: 'guards' }>): Promise<UndoResult> {
    const now = await this.files.read(i.path)
    if (now === i.after) {
      if (i.before !== null) return this.put(i.path, i.before, true)
      await this.files.remove(i.path)
      return { ok: true, exact: true }
    }
    const rule = (text: string | null): LiveGuard | undefined => GuardFile.parse(text).find((g) => g.rule.id === i.id)
    const [before, after, current] = [rule(i.before), rule(i.after), rule(now)]
    if (JSON.stringify(current) !== JSON.stringify(after)) return { ok: false, reason: `${i.id} was changed since in ${i.path}` }
    const rest = GuardFile.parse(now).filter((g) => g.rule.id !== i.id)
    return this.put(i.path, GuardFile.text(before === undefined ? rest : [...rest, before]), false)
  }

  private async put(path: string, text: string, exact: boolean): Promise<UndoResult> {
    await (this.files.replace?.(path, text) ?? this.files.write(path, text))
    return { ok: true, exact }
  }

  /** where a whole line stands */
  private static line(text: string, line: string): number | 'none' | 'many' {
    const found: number[] = []
    for (let at = text.indexOf(line); at >= 0; at = text.indexOf(line, at + 1)) {
      const end = text[at + line.length]
      if ((at === 0 || text[at - 1] === '\n') && (end === undefined || end === '\n')) found.push(at)
    }
    return found.length === 0 ? 'none' : found.length > 1 ? 'many' : found[0]!
  }

  /** a heading with nothing under it goes; one that still has text stays */
  private static withoutEmpty(text: string, heading: string): string {
    const at = Undoer.line(text, heading)
    if (typeof at !== 'number') return text
    const rest = text.slice(at + heading.length)
    const next = rest.search(/\S/)
    if (next >= 0 && !/^#{1,2} /.test(rest.slice(next))) return text
    const from = text.slice(0, at).endsWith('\n\n') ? at - 1 : at
    return next < 0 ? text.slice(0, from) : text.slice(0, at) + rest.slice(next)
  }
}
