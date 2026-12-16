export type AgentStatus = 'running' | 'completed' | 'failed' | 'stopped' | 'interrupted'

export type AgentRun = {
  id: string
  type: string
  description: string
  stage: number
  startedAt: number
  endedAt?: number
  status: AgentStatus
}

export type FlowData = {
  project: string
  stage: number
  from: number
  movedAt: number
  turnAt: number
  idleAt: number
  ticketAt: number
  isBusy: boolean
  next: string
  label: string
  events: { at: number; what: string }[]
  agents: AgentRun[]
}

export type Mood = 'working' | 'waiting' | 'delegating' | 'stuck' | 'done' | 'walking' | 'party' | 'asleep' | 'finished'

export const NAMES = [
  'Requirements', 'Visual scope', 'Specs+lookup', 'Backend', 'Proof list', 'Plan+build',
  'Test loop', 'Approvals', 'Beta', 'Release', 'Record',
]

// what a manifest's Stage line may start with, old names included
const ALIASES: [string, number][] = [
  ['look back', 0], ['requirements', 0], ['seed', 0], ['visual', 1], ['specs', 2], ['backend', 3],
  ['design', 3], ['proof', 4], ['plan', 5], ['build', 5], ['execute', 5], ['test', 6], ['approval', 7],
  ['verify', 7], ['refine', 7], ['beta', 8], ['release', 9], ['record', 10],
]

const HOP_MS = 800
const WALK_MS = 1500
const PARTY_MS = 6000
const SLEEP_MS = 10 * 60_000

export class FlowLog {
  private constructor(readonly data: FlowData) {}

  static stageOf(manifest: string): number | null {
    const line = /^Stage:\s*(.+)$/m.exec(manifest)?.[1]?.toLowerCase()
    return ALIASES.find(([name]) => line?.startsWith(name))?.[1] ?? null
  }

  /** "wave 2 · Platform": the manifest's Wave line and what follows the stage name's colon. */
  static labelOf(manifest: string): string {
    const wave = /^Wave:\s*(\d+)/m.exec(manifest)?.[1]
    const stage = /^Stage:\s*(.+)$/m.exec(manifest)?.[1] // the first Stage line, as stageOf reads it
    const sub = /^[A-Za-z+ ]+:\s*(.+)$/.exec(stage ?? '')?.[1]?.trim()
    return [wave ? `wave ${wave}` : '', sub ?? ''].filter(Boolean).join(' · ')
  }

  static nextOf(manifest: string): string {
    return /^Next step:\s*(.+)$/m.exec(manifest)?.[1]?.trim() ?? ''
  }

  /** The saved flow of this project, or a fresh one. Agents it left running are over. */
  static restore(json: string | null, project: string, now: number): FlowLog {
    const fresh: FlowData = {
      project, stage: 0, from: 0, movedAt: -PARTY_MS, turnAt: 0, idleAt: now, ticketAt: 0,
      isBusy: false, next: '', label: '', events: [], agents: [],
    }
    let saved: Partial<FlowData> | null = null
    try {
      saved = json ? (JSON.parse(json) as Partial<FlowData>) : null
    } catch {
      saved = null
    }
    if (saved?.project !== project || !Array.isArray(saved.agents) || !Array.isArray(saved.events))
      return new FlowLog(fresh)
    const agents = saved.agents.map(one =>
      one.status === 'running' ? { ...one, status: 'interrupted' as const, endedAt: now } : one,
    )
    return new FlowLog({ ...fresh, ...saved, agents, isBusy: false, idleAt: now, movedAt: -PARTY_MS, ticketAt: 0 })
  }

  setStage(stage: number, now: number): boolean {
    if (stage === this.data.stage) return false
    const verb = stage > this.data.stage ? 'moved on to' : 'went back to'
    this.data.from = this.data.stage
    this.data.stage = stage
    this.data.movedAt = now
    this.note(`${verb} ${NAMES[stage]}`, now)
    return true
  }

  turnStart(now: number): void {
    this.data.isBusy = true
    this.data.turnAt = now
  }

  turnEnd(now: number): void {
    this.data.isBusy = false
    this.data.idleAt = now
  }

  spawn(agent: { id: string; type: string; description: string }, now: number): void {
    const run: AgentRun = { ...agent, stage: this.data.stage, startedAt: now, status: 'running' }
    this.data.agents = [...this.data.agents, run].slice(-50)
    this.note(`${agent.type} started: ${agent.description}`, now)
  }

  /** A finished agent that was sent a message runs again. */
  agentResume(id: string): void {
    const run = this.data.agents.find(one => one.id === id)
    if (!run || run.status === 'running') return
    run.status = 'running'
    delete run.endedAt
  }

  agentEnd(id: string, status: AgentStatus, now: number): void {
    const run = this.data.agents.find(one => one.id === id && one.status === 'running')
    if (!run) return
    run.status = status
    run.endedAt = now
    this.note(`${run.type} ${status}`, now)
  }

  ticket(path: string, now: number): void {
    this.data.ticketAt = now
    this.note(`ticket written: ${path.split('/').pop()}`, now)
  }

  /** Record reached and the manifest's Next step says none: nothing is left for anyone to do. */
  private isFinished(): boolean {
    return this.data.stage === NAMES.length - 1 && /^none\b/i.test(this.data.next.trim())
  }

  /** Agents still running; none once the project is finished, so a missed end cannot contradict that. */
  running(): AgentRun[] {
    return this.isFinished() ? [] : this.data.agents.filter(one => one.status === 'running')
  }

  mood(now: number): Mood {
    const { movedAt, stage, from, ticketAt, turnAt, isBusy, idleAt } = this.data
    const since = now - movedAt
    if (stage === NAMES.length - 1 && from < stage && since < PARTY_MS) return 'party'
    if (since < HOP_MS) return 'done'
    if (since < HOP_MS + WALK_MS) return 'walking'
    const running = this.running()
    if (running.some(one => one.type === 'debugger') || (isBusy && ticketAt > turnAt)) return 'stuck'
    if (isBusy) return 'working'
    if (running.length) return 'delegating'
    if (this.isFinished()) return 'finished'
    return now - idleAt > SLEEP_MS ? 'asleep' : 'waiting'
  }

  private note(what: string, at: number): void {
    this.data.events = [...this.data.events, { at, what }].slice(-200)
  }
}
