import type { FileStore } from '../../hooks/process/file-store'
import { Redactor } from '../../hooks/process/redactor'
import type { WorkItem, WorkItemLog } from './work-item-log'

const MAX = 300

/** Work items as one JSON object per line. Each change appends a line; the newest line per id wins. */
export class JsonlWorkItemLog implements WorkItemLog {
  constructor(private readonly files: FileStore, private readonly path: string, private readonly now: () => number) {}

  async open(kind: WorkItem['kind'], block: string, detail: string): Promise<WorkItem> {
    const name = clean(block)
    const items = await this.list()
    const found = items.find(i => i.status === 'open' && i.kind === kind && i.block === name)
    if (found) return found
    const item: WorkItem = {
      id: `w${this.now().toString(36)}-${items.length + 1}`,
      ts: this.now(),
      kind,
      block: name,
      detail: clean(detail),
      status: 'open',
    }
    await this.files.append(this.path, JSON.stringify(item) + '\n')
    return item
  }

  async close(id: string): Promise<void> {
    const item = (await this.list()).find(i => i.id === id)
    if (!item) throw new Error(`no work item ${id}`)
    await this.files.append(this.path, JSON.stringify({ ...item, status: 'done' }) + '\n')
  }

  async list(): Promise<WorkItem[]> {
    const text = (await this.files.read(this.path)) ?? ''
    const latest = new Map<string, WorkItem>()
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      const item = parse(line)
      if (item) latest.set(item.id, item)
    }
    return [...latest.values()]
  }
}

function clean(text: string): string {
  return Array.from(Redactor.text(text)).slice(0, MAX).join('')
}

function parse(line: string): WorkItem | null {
  try {
    const value = JSON.parse(line) as Partial<WorkItem>
    if (typeof value.id !== 'string' || (value.status !== 'open' && value.status !== 'done')) return null
    return value as WorkItem
  } catch {
    return null
  }
}
