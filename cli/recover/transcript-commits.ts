import { ProjectFinder } from '../project-finder'
import { TranscriptFolder } from '../transcript-folder'
import type { SessionEntry } from '../transcript-folder'
import { NodeFileStore } from '../node-file-store'
import { AgentRunReader } from '../../hooks/process/agent-run-reader'
import { AgentLinker } from '../../hooks/process/agent-linker'
import type { ProcessConfig } from '../../hooks/process/config'
import type { ReadEvent } from '../../hooks/process/event'
import { PromptTagger } from '../../hooks/process/prompt-tagger'
import { TranscriptReader } from '../../hooks/process/transcript-reader'

/** the commit events in the main and agent transcripts of some sessions, read the way Backfill reads them */
export class TranscriptCommits {
  /** looked up once: finding the projects reads every transcript folder */
  private projects: ReturnType<ProjectFinder['find']> | null = null

  constructor(private readonly projectsDir: string, private readonly config: ProcessConfig) {}

  async read(sessionIds: string[]): Promise<{ events: ReadEvent[]; missing: string[] }> {
    if (sessionIds.length === 0) return { events: [], missing: [] }
    const found = await this.sessions(sessionIds)
    const events: ReadEvent[] = []
    for (const s of found.values()) events.push(...(await this.readSession(s)))
    return { events, missing: sessionIds.filter((id) => !found.has(id)) }
  }

  /** each session's transcripts, looked up in the project folder the session ran in */
  private async sessions(sessionIds: string[]): Promise<Map<string, SessionEntry>> {
    const wanted = new Set(sessionIds)
    const folders = new Set<string>()
    for (const p of await (this.projects ??= new ProjectFinder(this.projectsDir).find(0))) {
      if (p.ids.some((id) => wanted.has(id))) folders.add(p.folder)
    }
    const found = new Map<string, SessionEntry>()
    const folder = new TranscriptFolder(this.projectsDir)
    for (const f of folders) {
      for (const s of await folder.sessionsFor(f)) {
        if (wanted.has(s.sessionId) && !found.has(s.sessionId)) found.set(s.sessionId, s)
      }
    }
    return found
  }

  private async readSession(s: SessionEntry): Promise<ReadEvent[]> {
    const files = new NodeFileStore()
    const tagger = new PromptTagger(this.config.tagger)
    const reader = new TranscriptReader({ sessionId: s.sessionId, tagger, actor: { kind: 'main' }, intentMax: this.config.intentMax })
    const main = [...reader.feed(await files.read(s.file) ?? ''), ...reader.flush()]
    const spawns = main.filter((e) => e.event_type === 'agent_spawn')
    const linked = AgentLinker.link(spawns, s.agents.map((a) => a.id))
    const events = main.filter(TranscriptCommits.isCommit)
    for (const agent of s.agents) {
      if (agent.file === null || agent.meta === null) continue
      const meta = AgentRunReader.parseMeta(agent.meta)
      if (meta === null) continue
      const run = new AgentRunReader({
        sessionId: s.sessionId,
        agentId: agent.id,
        meta,
        spawnEventId: linked.linked.get(agent.id) ?? '',
        tagger,
        intentMax: this.config.intentMax,
      })
      const agentEvents = [...run.feed(await files.read(agent.file) ?? ''), ...run.finish()]
      events.push(...agentEvents.filter(TranscriptCommits.isCommit))
    }
    return events
  }

  private static isCommit(e: ReadEvent): boolean {
    return e.event_type === 'commit'
  }
}
