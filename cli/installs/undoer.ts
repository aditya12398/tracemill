import { createHash } from 'node:crypto'

import { GuardFile, type LiveGuard } from '../../hooks/process/guard/guard-file'
import type { FileStore } from '../../hooks/process/file-store'
import type { InstallHistory } from './install-history'
import type { Install, Standing } from './install-record'

type TextInstall = Extract<Install, { kind: 'text' }>
type GuardInstall = Extract<Install, { kind: 'guards' }>
/** `from` is the text the plan was made on, `to` what comes in its place (null: no file). `exact`: the file is again byte for byte what it was */
type Write = { do: 'write'; from: string; to: string | null; exact: boolean }
/** `gone`: it is not in the file, there is nothing to take back */
export type UndoPlan = Write | { do: 'gone' } | { do: 'refuse'; reason: string }

/** Takes one install back: the whole file when nothing else changed since, else only what the install put there. Where it is not certain, it changes nothing. */
export class Undoer {
  constructor(private readonly files: FileStore) {}

  static hash(text: string): string {
    return createHash('sha256').update(text).digest('hex')
  }

  async plan(s: Standing, history: InstallHistory): Promise<UndoPlan> {
    const now = await this.files.read(s.install.path)
    return s.install.kind === 'text' ? Undoer.text(s.install, s.sure, now, history) : Undoer.guards(s.install, s.sure, now)
  }

  async carryOut(path: string, plan: Write): Promise<void> {
    if ((await this.files.read(path)) !== plan.from) throw new Error(`${path} was changed just now, try again`)
    if (plan.to === null) await this.files.remove(path)
    else await (this.files.replace?.(path, plan.to) ?? this.files.write(path, plan.to))
  }

  private static text(i: TextInstall, sure: boolean, now: string | null, history: InstallHistory): UndoPlan {
    if (now === null) return Undoer.refuse(`${i.path} is not there`)
    // such a file cannot be written back as it is
    if (now.includes('\uFFFD')) return Undoer.refuse(`${i.path} is not plain UTF-8 text. Take the line out by hand`)
    if (now.endsWith(i.added)) {
      const to = now.slice(0, now.length - i.added.length)
      if (Undoer.hash(to) === i.before) return { do: 'write', from: now, to, exact: true }
    }
    const at = Undoer.line(now, i.bullet)
    if (!sure) {
      if (at === 'none' || Undoer.hash(now) === i.before) return { do: 'gone' }
      return Undoer.refuse(`an earlier run was cut off, so it is not known whether the line in ${i.path} is ours. Take it out by hand`)
    }
    if (at === 'none') return Undoer.refuse(`the line is not in ${i.path} any more as it was written, so there is nothing to take out`)
    if (at === 'many') return Undoer.refuse(`the line is in ${i.path} more than once. Take the right one out by hand`)
    if (i.twin) return Undoer.refuse(`the same line was in ${i.path} before, so the one left may be yours. Take it out by hand`)
    const to = Undoer.without(now, i, at, history)
    return { do: 'write', from: now, to, exact: history.run(i.path).some((o) => o.before === Undoer.hash(to)) }
  }

  private static without(now: string, i: TextInstall, at: number, history: InstallHistory): string {
    const after = now.slice(at + i.bullet.length + 1)
    // the empty line put before it goes too, unless it now keeps two paragraphs apart
    const from = now.slice(0, at).endsWith('\n\n') && /^(\n|$)/.test(after) ? at - 1 : at
    let to = now.slice(0, from) + after
    const run = history.run(i.path)
    if (run.some((o) => o.added.includes(`${i.heading}\n`))) to = Undoer.withoutEmpty(to, i.heading)
    // the newline that the first of them had to add
    const cut = to.slice(0, -1)
    return to.endsWith('\n') && run.some((o) => o.added.startsWith('\n\n') && o.before === Undoer.hash(cut)) ? cut : to
  }

  private static guards(i: GuardInstall, sure: boolean, now: string | null): UndoPlan {
    if (now === i.after) return { do: 'write', from: now, to: i.before, exact: true }
    if (!sure && now === i.before) return { do: 'gone' }
    if (now === null) return Undoer.refuse(`${i.path} is not there`)
    const all = GuardFile.parse(now)
    // writing it back from what we can read would lose anything else in it
    if (GuardFile.text(all) !== now) return Undoer.refuse(`${i.path} was edited by hand. Change the rule there`)
    const rule = (list: LiveGuard[]): LiveGuard | undefined => list.find((g) => g.rule.id === i.id)
    const before = rule(GuardFile.parse(i.before))
    if (!sure || JSON.stringify(rule(all)) !== JSON.stringify(rule(GuardFile.parse(i.after)))) return Undoer.refuse(`${i.id} was changed since in ${i.path}`)
    const rest = all.filter((g) => g.rule.id !== i.id)
    return { do: 'write', from: now, to: GuardFile.text(before === undefined ? rest : [...rest, before]), exact: false }
  }

  private static refuse(reason: string): UndoPlan {
    return { do: 'refuse', reason }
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
