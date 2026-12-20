export interface WorkItem {
  id: string
  ts: number
  kind: 'no_evidence' | 'no_meaning'
  block: string
  detail: string                 // the problems joined with '; '
  status: 'open' | 'done'
}

export interface WorkItemLog {
  /** appends an open item unless an open item of the same kind and block exists; returns the item (new or existing) */
  open(kind: WorkItem['kind'], block: string, detail: string): Promise<WorkItem>
  close(id: string): Promise<void>
  list(): Promise<WorkItem[]>    // newest line per id, oldest first
}
