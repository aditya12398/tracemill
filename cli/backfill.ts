import { CommitMatch } from '../hooks/process/commit-match'
import { basename, join, resolve } from 'node:path'

import { GitLog } from './git-log'
import { NodeFileStore } from './node-file-store'
import { TranscriptFolder } from './transcript-folder'
import type { SessionEntry } from './transcript-folder'
import { AgentRunReader } from '../hooks/process/agent-run-reader'
import { AgentLinker } from '../hooks/process/agent-linker'
import type { ProcessConfig } from '../hooks/process/config'
import { EventEnricher } from '../hooks/process/event-enricher'
import { EventLine, type ProcessEvent, type ReadEvent } from '../hooks/process/event'
import { PromptTagger } from '../hooks/process/prompt-tagger'
import { StageTimeline } from '../hooks/process/stage-timeline'
import { TranscriptReader } from '../hooks/process/transcript-reader'

export interface BackfillOptions {
  projectFolder: string
  projectsDir: string
  pipelineDir: string
  eventsRoot: string
  config: ProcessConfig
  /** epoch ms; events after it are dropped */
  until?: number
  /** case name; defaults to the basename of projectFolder */
  caseName?: string
  /** only these sessions; by default every session that ran in the folder */
  sessionIds?: string[]
}

export interface BackfillReport {
  sessions: number
  events: number
  agentRuns: number
  gaps: { agentId: string; reason: string }[]
}

interface Gap { agentId: string; reason: string }
interface Range { id: string; start: number; end: number }

const BACKFILL_SUFFIX = '.backfill.jsonl'
const REPORT = 'backfill-report.json'
/** git writes whole seconds, and the last step of a session can be the commit itself */
const COMMIT_SLACK_MS = 60_000

export class Backfill {
  async run(o: BackfillOptions): Promise<BackfillReport> {
    const files = new NodeFileStore()
    const projectFolder = resolve(o.projectFolder)
    const name = o.caseName ?? basename(projectFolder)
    const dir = join(o.eventsRoot, name.replace(/[^A-Za-z0-9._-]/g, '_'))
    const until = o.until ?? Infinity
    const keep = (e: ReadEvent): boolean => e.ts <= until

    const inFolder = await new TranscriptFolder(o.projectsDir).sessionsFor(projectFolder)
    const sessions = o.sessionIds === undefined ? inFolder : inFolder.filter((s) => o.sessionIds!.includes(s.sessionId))
    const gaps: Gap[] = []
    const seenGaps = new Set<string>()
    const bySession = new Map<string, ReadEvent[]>()
    let agentRuns = 0
    for (const s of sessions) {
      const read = await this.readSession(s, o.config)
      for (const g of read.gaps) {
        if (seenGaps.has(`${g.agentId}\n${g.reason}`)) continue
        seenGaps.add(`${g.agentId}\n${g.reason}`)
        gaps.push(g)
      }
      agentRuns += read.runs
      bySession.set(s.sessionId, read.events.filter(keep))
    }

    const earlier = await this.earlier(files, dir)
    const kept = new Map<string, ProcessEvent[]>()
    for (const [id, now] of bySession) {
      if (now.length === 0) continue
      kept.set(id, Backfill.onlyBefore(earlier.get(id) ?? [], now, until))
    }
    const ranges = this.ranges(new Map([...bySession].map(([id, now]) => [id, [...now, ...(kept.get(id) ?? [])]])))
    // moves and quiet commits that an import kept from before holds already
    const held = new Set([...earlier].filter(([id]) => !ranges.some((r) => r.id === id)).flatMap(([, events]) => events.map(Backfill.fact)))
    const timeline = StageTimeline.fromPipelineRecord(await this.pipelineRecord(files, `${o.pipelineDir}/${basename(projectFolder)}.json`))
    const gitIds = new Set<string>()
    const recorded = [...bySession.values(), ...kept.values()].flat().filter((e) => e.event_type === 'commit')
    const known = new Set(recorded.map((e) => e.commit_sha.slice(0, 7)))
    const commits = GitLog.commits(projectFolder)
    for (const c of commits) {
      if (c.ts > until || known.has(c.sha.slice(0, 7))) continue
      const quiet = CommitMatch.find(c.ts, recorded)
      if (quiet >= 0) {
        recorded[quiet]!.commit_sha = c.sha
        continue
      }
      // a commit made while no session was open is the user's own
      const sid = ranges.find((r) => r.start <= c.ts && c.ts <= r.end + COMMIT_SLACK_MS)?.id
      if (sid === undefined) continue
      const e = commitEvent(sid, c.ts, c.sha, c.subject)
      if (held.has(Backfill.fact(e))) continue
      gitIds.add(e.id)
      this.add(bySession, sid, e)
    }
    for (const m of timeline.moves) {
      if (m.ts > until) continue
      const sid = this.attach(m.ts, ranges)
      if (sid === null) continue
      const e = StageTimeline.moveEvent(m, sid)
      if (!held.has(Backfill.fact(e))) this.add(bySession, sid, e)
    }
    // moves and quiet commits of before that could not be worked out again: past the end asked for, or their source is gone
    const facts = new Set([...held, ...[...bySession.values(), ...kept.values()].flat().map(Backfill.fact)])
    for (const [id, old] of kept) {
      for (const e of earlier.get(id) ?? []) {
        if (!e.approximate || facts.has(Backfill.fact(e))) continue
        if (e.event_type === 'stage_move' || e.ts > until || commits.length === 0) old.push(e)
      }
    }

    const manifest = await files.read(`${projectFolder}/PROJECT_MANIFEST.md`)
    if (sessions.length === 0 && [...bySession.values()].every((e) => e.length === 0) && (await files.list(dir)).length === 0) {
      // nothing found and nothing there: a mistyped folder must not become a project
      return { sessions: 0, events: 0, agentRuns, gaps }
    }
    const enricher = new EventEnricher({ caseName: name, manifest, stages: timeline, source: 'backfill', approximate: false })
    let events = 0
    for (const r of ranges) {
      const batch = bySession.get(r.id) ?? []
      const done = enricher.completeAll(batch).map((e) => (gitIds.has(e.id) || e.event_type === 'stage_move' ? { ...e, approximate: true } : e))
      const before = kept.get(r.id) ?? []
      const ids = new Set(before.map((e) => e.id))
      // left out only now: the steps after a call take their task from it
      const all = [...done.filter((e) => !ids.has(e.id)), ...before].sort((a, b) => a.ts - b.ts)
      // swapped in whole: what is kept from before stands nowhere else
      await files.write(join(dir, `${r.id}${BACKFILL_SUFFIX}`), all.map((e) => `${EventLine.serialize(e, o.config.intentMax)}\n`).join(''))
      events += all.length
    }

    const report: BackfillReport = { sessions: sessions.length, events, agentRuns, gaps }
    await files.write(join(dir, REPORT), JSON.stringify(report, null, 2) + '\n')
    return report
  }

  /** what earlier imports hold, by session */
  private async earlier(files: NodeFileStore, dir: string): Promise<Map<string, ProcessEvent[]>> {
    const out = new Map<string, ProcessEvent[]>()
    for (const name of await files.list(dir)) {
      if (!name.endsWith(BACKFILL_SUFFIX)) continue
      const events = ((await files.read(join(dir, name))) ?? '').split('\n').map((l) => EventLine.parse(l)).filter((e): e is ProcessEvent => e !== null)
      out.set(name.slice(0, -BACKFILL_SUFFIX.length), events)
    }
    return out
  }

  private static fact(e: Pick<ProcessEvent, 'event_type' | 'ts' | 'commit_sha'>): string {
    return e.event_type === 'commit' ? `commit ${e.commit_sha.slice(0, 7)}` : `${e.event_type} ${e.ts}`
  }

  /**
   * steps of an earlier import that the files no longer give: a transcript was cut, or a subagent's was removed.
   * A call whose result was cut off keeps the result it had. When nothing is missing, a mark that no longer
   * follows from a call (its error, commit or retry) is left out, as the reading of today is the better one.
   */
  private static onlyBefore(earlier: ProcessEvent[], now: ReadEvent[], until: number): ProcessEvent[] {
    const read = new Map(now.map((e) => [e.id, e.outcome.status !== 'unknown']))
    const lost = (e: ProcessEvent): boolean => !e.approximate && (read.has(e.id) ? !read.get(e.id)! && e.outcome.status !== 'unknown' : true)
    const missing = earlier.filter(lost)
    const mark = (e: ProcessEvent): boolean => e.ts <= until && !read.has(e.id) && read.get(e.id.slice(0, e.id.lastIndexOf(':'))) === true
    return missing.every(mark) ? [] : missing
  }

  private async readSession(s: SessionEntry, config: ProcessConfig): Promise<{ events: ReadEvent[]; gaps: Gap[]; runs: number }> {
    const files = new NodeFileStore()
    const tagger = new PromptTagger(config.tagger)
    const reader = new TranscriptReader({ sessionId: s.sessionId, tagger, actor: { kind: 'main' }, intentMax: config.intentMax })
    const fed = reader.feed(await files.read(s.file) ?? '')
    // counted before the flush: the last line may still be being written
    if (reader.badLines > 0) console.error(`${reader.badLines} damaged ${reader.badLines === 1 ? 'line' : 'lines'} in Claude's log of session ${s.sessionId}: skipped, so counts can be too low`)
    const main = [...fed, ...reader.flush()]
    const spawns = main.filter((e) => e.event_type === 'agent_spawn')
    const ids = s.agents.map((a) => a.id)
    const linked = AgentLinker.link(spawns, ids)
    const gaps: Gap[] = linked.missing.map((agentId) => ({ agentId, reason: 'transcript missing' }))
    const events = main
    let runs = 0
    for (const agent of s.agents) {
      if (agent.file === null) {
        gaps.push({ agentId: agent.id, reason: 'transcript missing' })
        continue
      }
      if (agent.meta === null) {
        gaps.push({ agentId: agent.id, reason: 'meta missing' })
        continue
      }
      const meta = AgentRunReader.parseMeta(agent.meta)
      if (meta === null) {
        gaps.push({ agentId: agent.id, reason: 'bad meta' })
        continue
      }
      const run = new AgentRunReader({
        sessionId: s.sessionId,
        agentId: agent.id,
        meta,
        spawnEventId: linked.linked.get(agent.id) ?? '',
        tagger,
        intentMax: config.intentMax,
      })
      events.push(...run.feed(await files.read(agent.file) ?? ''), ...run.finish())
      runs += 1
    }
    return { events, gaps, runs }
  }

  private async pipelineRecord(files: NodeFileStore, path: string): Promise<unknown> {
    const text = await files.read(path)
    if (text === null) return null
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  private ranges(bySession: Map<string, ReadEvent[]>): Range[] {
    const out: Range[] = []
    for (const [id, events] of bySession) {
      if (events.length === 0) continue
      const times = events.map((e) => e.ts)
      out.push({ id, start: Math.min(...times), end: Math.max(...times) })
    }
    return out.sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  }

  /** The session whose range holds ts, else the nearest one; null when there are no sessions. */
  private attach(ts: number, ranges: Range[]): string | null {
    if (ranges.length === 0) return null
    const inside = ranges.find((r) => r.start <= ts && ts <= r.end)
    if (inside) return inside.id
    let best = ranges[0]
    let gap = Infinity
    for (const r of ranges) {
      const d = ts < r.start ? r.start - ts : ts - r.end
      if (d < gap) {
        best = r
        gap = d
      }
    }
    return best.id
  }

  private add(bySession: Map<string, ReadEvent[]>, sid: string, e: ReadEvent): void {
    const list = bySession.get(sid) ?? []
    list.push(e)
    bySession.set(sid, list)
  }
}

function commitEvent(sid: string, ts: number, sha: string, subject: string): ReadEvent {
  return {
    id: `${sid}:commit-${sha}`,
    ts,
    session_id: sid,
    event_type: 'commit',
    raw_tool: '',
    command_head: '',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent: subject,
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: sha,
  }
}
