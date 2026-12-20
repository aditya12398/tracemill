import type { FileStore } from '../../hooks/process/file-store'
import type { WorkItem, WorkItemLog } from './work-item-log'

export class JsonlWorkItemLog implements WorkItemLog {
  constructor(private readonly files: FileStore, private readonly path: string, private readonly now: () => number) {}

  open(kind: WorkItem['kind'], block: string, detail: string): Promise<WorkItem> {
    throw new Error('not implemented')
  }

  close(id: string): Promise<void> {
    throw new Error('not implemented')
  }

  list(): Promise<WorkItem[]> {
    throw new Error('not implemented')
  }
}
