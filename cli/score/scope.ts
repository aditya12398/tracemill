export type ScopeKind = 'session' | 'project' | 'week' | 'task'
/** id: session id, project title, the week's Monday as YYYY-MM-DD (UTC), or `<session_id>/<task_id>` */
export interface Scope {
  kind: ScopeKind
  id: string
}
