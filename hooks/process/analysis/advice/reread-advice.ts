import type { ProcessEvent } from '../../event'
import { ADVICE_TARGET, count, inProject, type Draft } from './draft'

const READS = 5
const SESSIONS = 2
const MOST = 2
const CHANGES = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])
const PICTURE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|pdf)$/i
const PLAIN = /^[\p{L}\p{M}\p{N} ._@+/-]+$/u

/** A file the work keeps going back to read, without ever changing it. */
export class RereadAdvice {
  static drafts(events: ProcessEvent[]): Draft[] {
    const changed = new Set(events.filter((e) => CHANGES.has(e.raw_tool)).flatMap((e) => e.file_paths))
    const reads = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      // a subagent starts with an empty context, so its reading is expected
      if (e.raw_tool !== 'Read' || e.actor.kind !== 'main') continue
      for (const path of e.file_paths) {
        if (changed.has(path) || PICTURE.test(path)) continue
        reads.set(path, [...(reads.get(path) ?? []), e])
      }
    }
    return [...reads]
      .map(([path, list]) => ({ name: path.split(/[/\\]/).filter(Boolean).slice(-2).join('/'), list, sessions: new Set(list.map((e) => e.session_id)).size }))
      .filter((f) => f.list.length >= READS && f.sessions >= SESSIONS && PLAIN.test(f.name))
      .sort((a, b) => b.list.length - a.list.length)
      .slice(0, MOST)
      .map(({ name, list, sessions }) => ({
        target: ADVICE_TARGET,
        text: `${inProject(list[0]!)}, \`${name}\` is read again and again. Keep what matters from it in CLAUDE.md, so it need not be read each time.`,
        finding: `\`${name}\` was read ${list.length} times in ${count(sessions, 'session')}.`,
        desc: `${list.length} reads of ${name}`,
        flags: [],
        evidence: list.map((e) => e.id),
      }))
  }
}
