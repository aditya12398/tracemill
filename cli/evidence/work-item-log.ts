export interface WorkItem {
  id: string
  ts: number
  kind: 'no_evidence' | 'no_meaning'
  block: string
  detail: string                 // the problems joined with '; '
  status: 'open' | 'done'
}

export interface WorkItemRequest {
  kind: WorkItem['kind']
  block: string
  detail: string
}

export interface WorkItemLog {
  /** appends an open item unless an open item of the same kind and block exists; returns the item (new or existing) */
  open(kind: WorkItem['kind'], block: string, detail: string): Promise<WorkItem>
  /** the same as open for many requests: one read and at most one write; returns one item per request, in order */
  openMany(requests: WorkItemRequest[]): Promise<WorkItem[]>
  close(id: string): Promise<void>
  list(): Promise<WorkItem[]>    // newest line per id, oldest first
}
