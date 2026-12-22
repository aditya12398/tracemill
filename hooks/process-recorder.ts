import { ModFileStore, type FsLike } from './mod-file-store'
import { AgentRunReader } from './process/agent-run-reader'
import { ConfigLoader, DEFAULT_CONFIG, type ProcessConfig } from './process/config'
import { EventEnricher } from './process/event-enricher'
import { EventLine, type ReadEvent } from './process/event'
import { EventStore } from './process/event-store'
import { LiveWarning } from './process/live-warning'
import { PromptTagger } from './process/prompt-tagger'
import { CallNotes } from './process/signals/call-notes'
import { GitReader } from './process/signals/git-reader'
import { ThinkingProbe } from './process/signals/thinking-probe'
import { StageTimeline } from './process/stage-timeline'
import { TrackerFile } from './process/stages/tracker-file'
import { TranscriptReader } from './process/transcript-reader'

/** the host refuses to read or write more than 4 MiB at once */
const PART_BYTES = 3.5 * 1024 * 1024
const SYNC_MS = 5000

/** What the recorder needs from the engine; register.tsx builds it from `$` calls, because a mod may not hand `$` to other code. */
export interface RecorderHost {
  now(): Promise<number>
  home(): Promise<string>
  transcriptPath(): Promise<string>
  fs: FsLike
  every(ms: number, work: () => Promise<void>): void
  toast(text: string): void
}

type Verdict = { decision?: string; reason?: string; rule?: string; hook?: string }

/** Records what the transcript lacks (denials, hook blocks, stage moves, agent ids) and syncs the transcript into the log. */
export class HookRecorder {
  private config: ProcessConfig = DEFAULT_CONFIG
  private files: ModFileStore | null = null
  private store: EventStore | null = null
  private enricher: EventEnricher | null = null
  private reader: TranscriptReader | null = null
  private readonly agents = new Map<string, { reader: AgentRunReader; offset: number; done: boolean }>()
  private readonly spawnIds = new Map<string, string>()
  private pending: ReadEvent[] = []
  private moves: { ts: number; stage: string }[] = []
  private initial = ''
  /** the stage last read from the user's own stage file; '' while the project has none */
  private tracked = ''
  private offset = 0
  private busy = false
  private warned = false
  private warning: LiveWarning | null = null
  private session = ''
  private transcript = ''
  private caseFolder: () => string = () => ''
  private root = ''
  private notes: CallNotes | null = null
  private probe: ThinkingProbe | null = null
  private probePath = ''
  private probeWritten = ''

  private host!: RecorderHost

  isRunning(): boolean {
    return this.store !== null && this.files !== null
  }

  async start(host: RecorderHost, folderOf: () => string): Promise<void> {
    this.host = host
    try {
      this.caseFolder = folderOf
      const home = await host.home()
      this.root = `${home}/.claude/pipeline/events`
      this.config = await this.loadConfig(`${home}/.claude/pipeline/process-config.json`)
      this.transcript = await host.transcriptPath()
      this.session = (this.transcript.split('/').pop() ?? '').replace(/\.jsonl$/, '') || `session-${await host.now()}`
      this.files = new ModFileStore(host.fs)
      this.store = new EventStore({ files: this.files, root: this.root, config: this.config, warn: (m) => this.warn(m), partBytes: PART_BYTES })
      this.probePath = `${home}/.claude/pipeline/signal-probe/${this.session}.json`
      this.notes = new CallNotes(this.config.signals, this.config.intentMax)
      this.probe = new ThinkingProbe()
      await this.readBranch(host)
      this.reader = new TranscriptReader({
        sessionId: this.session,
        tagger: new PromptTagger(this.config.tagger),
        actor: { kind: 'main' },
        intentMax: this.config.intentMax,
        notes: this.notes,
        signals: this.config.signals,
        probe: this.probe,
      })
      if (this.config.warnings) this.warning = new LiveWarning(this.config, await host.now())
      await this.readTracker()
      host.every(SYNC_MS, async () => {
        if (this.files?.dirty()) await this.flush()
      })
    } catch (err) {
      this.warn(`process log not started: ${String(err)}`)
    }
  }

  private async readBranch(host: RecorderHost): Promise<void> {
    if (!this.config.signals.git) return
    try {
      const branch = await new GitReader(host.fs).branch(this.caseFolder())
      if (branch !== '') this.notes?.setSession({ git_branch: branch })
    } catch {
      /* no branch to note */
    }
  }

  /** Whether a run of this call is worth a timestamp (see CallNotes.awaitsRun). */
  awaitsRun(toolUseId: string | undefined): boolean {
    try {
      return this.notes?.awaitsRun(toolUseId) ?? false
    } catch {
      return false
    }
  }

  onToolRun(ts: number, e: { tool_use_id?: string }): void {
    try {
      this.notes?.ran(ts, e?.tool_use_id)
    } catch {
      /* a note is never worth a fault */
    }
  }

  onToolCheck(ts: number, e: { tool: string; input: unknown; tool_use_id?: string }, verdict: Verdict): void {
    try {
      this.notes?.checked(ts, e?.tool_use_id, verdict)
    } catch {
      /* a note is never worth a fault */
    }
    if (verdict?.decision !== 'deny') return
    const input = (e.input ?? {}) as { command?: unknown }
    const head = typeof input.command === 'string' ? EventLine.commandHead(input.command) : ''
    this.push(ts, `deny:${e.tool}:${ts}`, 'friction', {
      raw_tool: e.tool,
      command_head: head,
      intent: this.cut(verdict.reason ?? ''),
      friction_kind: 'permission_denial',
      outcome: { status: 'fail' },
    })
  }

  onToolCall(ts: number, e: { tool: string }, result: unknown): void {
    const deny = (result as { deny?: unknown } | null)?.deny
    if (typeof deny !== 'string') return
    this.push(ts, `block:${e.tool}:${ts}`, 'friction', {
      raw_tool: e.tool,
      intent: this.cut(deny),
      friction_kind: 'hook_block',
      outcome: { status: 'fail' },
    })
  }

  onSpawn(ts: number, e: { tool_use_id: string; subagentType: string; description: string }, agentId: string): void {
    this.push(ts, e.tool_use_id, 'agent_spawn', {
      agent_id: agentId,
      agent_task: this.cut(e.description),
      actor: { kind: 'main', agent_type: e.subagentType },
      intent: this.cut(e.description),
    })
  }

  onReport(ts: number, e: { agentId: string; subagentType: string; status: string }): void {
    this.push(ts, `${e.agentId}:return`, 'agent_return', {
      agent_id: e.agentId,
      actor: { kind: 'agent', agent_id: e.agentId, agent_type: e.subagentType },
      outcome: { status: e.status === 'failed' ? 'fail' : 'ok' },
    })
  }

  /** The manifest's stage, seen after every refresh; `moved` when it changed. */
  onStage(name: string, ts: number, moved: boolean): void {
    if (this.tracked) return // the user's own stage file wins over the manifest
    if (!this.initial) this.initial = name
    if (moved) this.move(ts, name)
  }

  private move(ts: number, stage: string): void {
    this.moves.push({ ts, stage })
    this.pending.push(StageTimeline.moveEvent({ ts, stage }, this.session))
  }

  private async inside(folder: string, path: string): Promise<boolean> {
    const real = async (p: string): Promise<string> => (await this.host.fs.stat(p, { resolve: true })).realPath ?? ''
    const [root, file] = [await real(folder), await real(path)]
    return root !== '' && (file.startsWith(`${root}/`) || file.startsWith(`${root}\\`))
  }

  /** Records a change in the stage file the config names; the first read counts, so the session is not taken for unstaged. */
  private async readTracker(): Promise<void> {
    const tracker = this.config.stages?.tracker
    if (!tracker) return
    let stage = ''
    try {
      const path = `${this.caseFolder()}/${tracker.file}`
      // a link in a project could point at any file of the user's: only what stays inside is read
      if (!(await this.inside(this.caseFolder(), path))) return
      stage = TrackerFile.stageIn(String(await this.host.fs.read(path)), tracker.prefix)
    } catch {
      return // this project has no such file
    }
    if (!stage || stage === this.tracked) return
    if (!this.tracked) {
      // whatever the manifest said before gives way
      this.moves = []
      this.initial = stage
    }
    this.tracked = stage
    this.move(await this.host.now(), stage)
  }

  async sync(final = false): Promise<void> {
    if (this.busy || !this.store || !this.reader) return
    this.busy = true
    try {
      const fresh: ReadEvent[] = []
      await this.readMain(fresh, final)
      await this.readAgents(fresh, final)
      await this.readTracker()
      const all = [...this.pending, ...fresh]
      this.pending = []
      if (all.length) {
        const folder = this.caseFolder()
        const name = folder.split('/').filter(Boolean).pop() ?? 'unknown'
        const manifest = await this.files!.read(`${folder}/PROJECT_MANIFEST.md`)
        const stages = { stageAt: (ts: number) => new StageTimeline(this.moves, this.initial || undefined).stageAt(ts) }
        this.enricher ??= new EventEnricher({ caseName: name, manifest, stages, source: 'live', approximate: false })
        const done = this.enricher.completeAll(all)
        await this.store.append(name, this.session, done)
        for (const text of this.warning?.feed(done) ?? []) this.host.toast(text)
      }
      await this.flush()
      await this.writeProbe()
    } catch (err) {
      this.warn(`process log sync failed: ${String(err)}`)
    } finally {
      this.busy = false
    }
  }

  /** where thinking capture stands, for task 08's experiments table */
  private async writeProbe(): Promise<void> {
    try {
      const probe = this.probe
      if (!probe || probe.count() === 0 || !this.files) return
      const state = probe.json(0)
      if (state === this.probeWritten) return
      await this.files.write(this.probePath, probe.json(await this.host.now()))
      this.probeWritten = state
    } catch {
      /* a failed write is a log fault, and those are swallowed */
    }
  }

  async flush(): Promise<void> {
    try {
      await this.files?.flush()
    } catch (err) {
      this.warn(`process log write failed: ${String(err)}`)
    }
  }

  private async readMain(into: ReadEvent[], final: boolean): Promise<void> {
    if (!this.transcript) return
    const chunk = await this.take(this.transcript, this.offset)
    this.offset = chunk.next
    for (const e of this.reader!.feed(chunk.text)) this.noteSpawn(e, into)
    if (final) for (const e of this.reader!.flush()) this.noteSpawn(e, into)
  }

  private noteSpawn(e: ReadEvent, into: ReadEvent[]): void {
    if (e.event_type === 'agent_spawn' && e.agent_id) this.spawnIds.set(e.agent_id, e.id)
    into.push(e)
  }

  private async readAgents(into: ReadEvent[], final: boolean): Promise<void> {
    if (!this.transcript) return
    const dir = `${this.transcript.replace(/\.jsonl$/, '')}/subagents`
    const names = await this.files!.list(dir)
    for (const name of names) {
      const m = /^agent-(.+)\.jsonl$/.exec(name)
      if (!m) continue
      const id = m[1]!
      let slot = this.agents.get(id)
      if (!slot) {
        const meta = AgentRunReader.parseMeta(await this.files!.read(`${dir}/agent-${id}.meta.json`))
        if (!meta) continue
        const spawn = this.spawnIds.get(id) ?? ''
        slot = {
          reader: new AgentRunReader({
            sessionId: this.session,
            agentId: id,
            meta,
            spawnEventId: spawn,
            tagger: new PromptTagger(this.config.tagger),
            intentMax: this.config.intentMax,
            notes: this.notes ?? undefined,
            signals: this.config.signals,
          }),
          offset: 0,
          done: false,
        }
        this.agents.set(id, slot)
      }
      if (slot.done) continue
      const chunk = await this.take(`${dir}/${name}`, slot.offset)
      slot.offset = chunk.next
      into.push(...slot.reader.feed(chunk.text))
    }
    if (final) {
      for (const slot of this.agents.values()) {
        if (slot.done) continue
        slot.done = true
        into.push(...slot.reader.finish())
      }
    }
  }

  /** Reads whole lines from a byte offset on; a partial last line waits for the next call. */
  private async take(path: string, from: number): Promise<{ text: string; next: number }> {
    let at = from
    let next = from
    let text = ''
    // the start of a line whose end is not read yet: one line can be longer than one read
    let open = ''
    for (;;) {
      // a read can end inside a character; its bytes are read again with the next one
      const chunk = (await this.files!.readFrom(path, at))?.replace(/\uFFFD{1,3}$/, '')
      if (!chunk) break
      at += EventLine.bytes(chunk)
      const cut = chunk.lastIndexOf('\n') + 1
      if (cut === 0) {
        open += chunk
        continue
      }
      text += open + chunk.slice(0, cut)
      open = chunk.slice(cut)
      next = at - EventLine.bytes(open)
    }
    return { text, next }
  }

  private async loadConfig(path: string): Promise<ProcessConfig> {
    try {
      return ConfigLoader.merge(JSON.parse(String(await this.host.fs.read(path))))
    } catch {
      return DEFAULT_CONFIG
    }
  }

  private push(ts: number, sourceId: string, type: ReadEvent['event_type'], over: Partial<ReadEvent>): void {
    if (!this.session) return
    this.pending.push({
      id: `${this.session}:${sourceId}`,
      ts,
      session_id: this.session,
      event_type: type,
      raw_tool: '',
      command_head: '',
      command_sub: '',
      file_paths: [],
      actor: { kind: 'main' },
      intent: '',
      outcome: { status: 'ok' },
      tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
      duration_ms: 0,
      commit_sha: '',
      ...over,
    })
  }

  private cut(text: string): string {
    return EventLine.cut(text, this.config.intentMax)
  }

  private warn(message: string): void {
    if (this.warned) return
    this.warned = true
    try {
      this.host.toast(message)
    } catch {
      /* nothing left to tell */
    }
  }
}
