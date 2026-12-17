import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

import { Backfill } from '../backfill'
import { ProjectFinder } from '../project-finder'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'
import { ViewCommand } from './view-command'

const USAGE = 'usage: backfill --recent <days> [--max <n>]'
const DAY = 86_400_000
const DEFAULT_MAX = 10
const MARKER = 'import-source.json'
const CASE = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/

type Pick = { kind: 'use' | 'there'; name: string }

/** Imports the projects used in the last N days, then builds the page for the case with the most events. */
export class ImportRecentCommand {
  static async run(args: string[], env: CliEnv, projectsDir: string, temps: string[] = []): Promise<number> {
    const a = new CliArgs(args)
    const recent = a.flag('--recent')
    const days = Number(recent)
    const max = Number(a.flag('--max') ?? DEFAULT_MAX)
    if (a.positional.length !== 0 || recent === undefined || !Number.isFinite(days) || days <= 0 || !Number.isInteger(max) || max < 1) {
      env.err(USAGE)
      return 2
    }
    const finder = new ProjectFinder(projectsDir, undefined, temps)
    const known = await finder.find(0)
    if (finder.skipped > 0) env.out(`skipped ${finder.skipped} transcripts that are damaged or cannot be read`)
    const found = known.filter((p) => p.lastUsed >= env.now() - days * DAY).slice(0, max)
    if (found.length === 0) {
      env.out(`no sessions from the last ${recent} days`)
      return 0
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)

    const folderOf = new Map(known.flatMap((p) => p.ids.map((id): [string, string] => [id, p.folder])))
    const stored = await ImportRecentCommand.stored(env)
    const recorded = new Set([...stored.values()].flatMap((ids) => [...ids]))
    env.out(`reading ${found.length} projects; this can take a minute`)
    const handled: string[] = []
    const present = new Set<string>()
    for (const project of found) {
      const base = basename(project.folder).replace(/[^A-Za-z0-9._-]/g, '_')
      if (!CASE.test(base)) {
        env.err(`skipped ${base}: folder name cannot be a case name`)
        continue
      }
      const todo = project.ids.filter((id) => !recorded.has(id))
      let pick = await ImportRecentCommand.pick(env, project.folder, base, stored, folderOf)
      // every session is recorded already, under whatever name
      if (pick.kind === 'use' && todo.length === 0) pick = { kind: 'there', name: ImportRecentCommand.holder(stored, project.ids) ?? pick.name }
      if (existsSync(project.folder)) present.add(pick.name)
      if (pick.kind === 'there') {
        env.out(`${pick.name}: already there`)
        handled.push(pick.name)
        continue
      }
      const mark = (done: boolean): Promise<void> => env.files.write(join(env.eventsRoot, pick.name, MARKER), JSON.stringify({ folder: project.folder, done }) + '\n')
      try {
        // marked before the import starts: one that stops halfway is run again, which replaces what it left
        await mark(false)
        const report = await new Backfill().run({
          projectFolder: project.folder,
          projectsDir,
          pipelineDir: env.pipelineDir,
          eventsRoot: env.eventsRoot,
          config,
          caseName: pick.name,
          sessionIds: todo,
        })
        await mark(true)
        env.out(`${pick.name}: ${report.sessions} sessions, ${report.events} events`)
        handled.push(pick.name)
      } catch (e) {
        env.err(`skipped ${pick.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    if (handled.length === 0) return 0

    const counted: { name: string; events: { ts: number }[] }[] = []
    for (const name of handled) counted.push({ name, events: await CaseData.events(env, name, config) })
    const all = counted.flatMap((c) => c.events)
    if (all.length > 0) env.out(`going back to ${new Date(Math.min(...all.map((e) => e.ts))).toISOString().slice(0, 10)}`)
    // a deleted folder has no commits to show: its page is built only when nothing else is left
    const still = counted.filter((c) => present.has(c.name))
    const best = (still.length > 0 ? still : counted).reduce((b, c) => (c.events.length > b.events.length ? c : b))
    if (best.events.length === 0) return 0

    let path = ''
    const viewEnv: CliEnv = {
      ...env,
      out: (s) => {
        if (s.startsWith('wrote ')) path = s.slice('wrote '.length)
        else if (s.startsWith('warning:')) env.out(s)
      },
    }
    const code = await ViewCommand.run([best.name], viewEnv)
    if (code !== 0 || path === '') return code
    env.out(`page: ${resolve(path)}`)
    return 0
  }

  /** The case a project imports into: its own name when free or already its own, else the next free `base-N`. */
  private static async pick(env: CliEnv, folder: string, base: string, stored: Map<string, Set<string>>, folderOf: Map<string, string>): Promise<Pick> {
    for (let n = 1; ; n++) {
      const name = n === 1 ? base : `${base}-${n}`
      const dir = join(env.eventsRoot, name)
      if ((await ImportRecentCommand.list(env, dir)).length === 0) return { kind: 'use', name }
      const source = await ImportRecentCommand.source(env, dir)
      if (source?.folder === folder) return { kind: source.done ? 'there' : 'use', name }
      // a case with no marker is recorded live, or was imported by hand. It is left alone when it is
      // this project's, or when no transcript says whose it is
      if (n === 1 && source === null) {
        const folders = [...(stored.get(name) ?? [])].flatMap((id) => folderOf.get(id) ?? [])
        if (folders.length === 0 || folders.includes(folder)) return { kind: 'there', name }
      }
    }
  }

  /** The sessions each case already holds. An import that stopped halfway is not counted: it is replaced. */
  private static async stored(env: CliEnv): Promise<Map<string, Set<string>>> {
    const cases = new Map<string, Set<string>>()
    for (const name of await env.files.list(env.eventsRoot)) {
      const dir = join(env.eventsRoot, name)
      const halfway = (await ImportRecentCommand.source(env, dir))?.done === false
      const files = (await ImportRecentCommand.list(env, dir)).filter((f) => /\.jsonl(\.gz)?$/.test(f) && !(halfway && f.endsWith('.backfill.jsonl')))
      cases.set(name, new Set(files.map((f) => f.slice(0, f.indexOf('.')))))
    }
    return cases
  }

  /** the files of a case; none when the entry is not a folder that can be read, such as a stray .DS_Store */
  private static async list(env: CliEnv, dir: string): Promise<string[]> {
    try {
      return await env.files.list(dir)
    } catch {
      return []
    }
  }

  /** the case holding most of these sessions */
  private static holder(stored: Map<string, Set<string>>, ids: string[]): string | undefined {
    const count = (held: Set<string>): number => ids.filter((id) => held.has(id)).length
    return [...stored].filter(([, held]) => count(held) > 0).sort((a, b) => count(b[1]) - count(a[1]))[0]?.[0]
  }

  /** What a case's marker says it was imported from, and whether that finished; null when there is no marker. */
  private static async source(env: CliEnv, dir: string): Promise<{ folder: string; done: boolean } | null> {
    try {
      const text = await env.files.read(join(dir, MARKER))
      if (text === null) return null
      const marker = JSON.parse(text) as { folder?: unknown; done?: unknown }
      return typeof marker.folder === 'string' ? { folder: marker.folder, done: marker.done !== false } : null
    } catch {
      return null
    }
  }
}
