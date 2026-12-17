import { EventEnricher } from '../../hooks/process/event-enricher'
import { EventStore } from '../../hooks/process/event-store'
import { Harness } from '../../hooks/process/harness'
import { PromptTagger } from '../../hooks/process/prompt-tagger'
import { JsonlAdapter } from '../import/jsonl-adapter'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: import <file> --case <name> [--root <eventsRoot>]'
const CASE = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/
const MAX_BYTES = 100 * 1024 * 1024

export class ImportCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [file] = a.positional
    const name = a.flag('--case')
    if (file === undefined || a.positional.length !== 1 || name === undefined || !CASE.test(name)) {
      env.err(USAGE)
      return 2
    }
    let text: string | null
    try {
      if ((await env.files.size(file)) > MAX_BYTES) {
        env.err(`${file} is over 100 MiB`)
        return 1
      }
      text = await env.files.read(file)
    } catch {
      text = null
    }
    if (text === null) {
      env.err(`cannot read ${file}`)
      return 1
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const adapted = new JsonlAdapter(new PromptTagger(config.tagger)).read(text)
    let total = 0
    for (const events of adapted.sessions.values()) total += events.length
    if (total === 0) {
      env.err(`no events found in ${file}: ${adapted.skipped} lines skipped`)
      return 1
    }
    const warnings: string[] = []
    const store = new EventStore({ files: env.files, root: a.flag('--root') ?? env.eventsRoot, config, warn: (m) => warnings.push(m) })
    const stored = await store.readCase(name)
    const existing = new Set(stored.map((e) => e.id))
    // a crafted harness and session can spell a real session's id: what Claude Code recorded is not added to
    const own = new Set(stored.filter((e) => Harness.of(e) === Harness.DEFAULT).map((e) => e.session_id))
    const taken = [...adapted.sessions.keys()].filter((id) => own.has(id))
    if (taken.length > 0) {
      env.err(`refused: ${taken.join(', ')} is a session recorded by Claude Code`)
      return 1
    }
    let imported = 0
    let already = 0
    let sessions = 0
    for (const [sessionId, raw] of adapted.sessions) {
      const enricher = new EventEnricher({ caseName: name, manifest: null, stages: { stageAt: () => '' }, source: 'backfill', approximate: false })
      const enriched = enricher.completeAll(raw)
      const fresh = enriched.filter((e) => !existing.has(e.id))
      already += enriched.length - fresh.length
      if (fresh.length === 0) continue
      await store.append(name, sessionId, fresh)
      imported += fresh.length
      sessions++
    }
    if (warnings.length > 0) {
      for (const w of warnings) env.err(w)
      return 1
    }
    env.out(`imported ${imported} events from ${sessions} sessions into ${name}; ${adapted.skipped} lines skipped`)
    if (already > 0) env.out(`${already} events were already there`)
    return 0
  }
}
