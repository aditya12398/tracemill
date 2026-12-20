export type StatusState = 'working' | 'low-confidence' | 'no-history' | 'recorder-off'

export type RankLookup =
  | { kind: 'missing' }
  | { kind: 'unreadable' }
  | { kind: 'ok'; ranked: number; entry: { rank: number | null; low: boolean } | null } // entry null: file not in the cache

export interface StatusInput { recorderOn: boolean; friction: number | null; file: string | null; cache: RankLookup }
export interface StatusView { state: StatusState; text: string }
