export type ScopeKind = 'session' | 'project' | 'week'
/** id: session id, project title, or the week's Monday as YYYY-MM-DD (UTC) */
export interface Scope {
  kind: ScopeKind
  id: string
}
