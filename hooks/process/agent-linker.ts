import type { ReadEvent } from './event'

export interface LinkResult { linked: Map<string, string>; orphans: string[]; missing: string[] }

export class AgentLinker {
  static link(spawns: ReadEvent[], agentIds: string[]): LinkResult {
    const bySpawn = new Map<string, string>()
    for (const s of spawns) {
      if (s.agent_id && !bySpawn.has(s.agent_id)) bySpawn.set(s.agent_id, s.id)
    }
    const present = new Set(agentIds)
    const linked = new Map<string, string>()
    const orphans: string[] = []
    for (const id of agentIds) {
      const spawnId = bySpawn.get(id)
      if (spawnId === undefined) orphans.push(id)
      else linked.set(id, spawnId)
    }
    const missing = [...bySpawn.keys()].filter((id) => !present.has(id))
    return { linked, orphans, missing }
  }
}
