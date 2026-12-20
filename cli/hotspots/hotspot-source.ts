import type { SessionTally } from './hotspot-types'

export interface HotspotSource {
  tallies(caseName: string, sinceTs: number | null): SessionTally[]
  signalsMissing(): string[]
}
