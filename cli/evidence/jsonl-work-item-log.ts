import type { FileStore } from '../../hooks/process/file-store'
import { Redactor } from '../../hooks/process/redactor'
import type { WorkItem, WorkItemLog, WorkItemRequest } from './work-item-log'

const MAX = 300

/** Work items as one JSON object per line. Each change appends a line; the newest line per id wins. */
export class JsonlWorkItemLog implements WorkItemLog {
  constructor(private readonly files: FileStore, private readonly path: string, private readonly now: () => number) {}

  async open(kind: WorkItem['kind'], block: string, detail: string): Promise<WorkItem> {
    return (await this.openMany([{ kind, block, detail }]))[0]
  }

  async openMany(requests: WorkItemRequest[]): Promise<WorkItem[]> {
    const items = await this.list()
    const open = new Map<string, WorkItem>()
    for (const item of items) if (item.status === 'open') open.set(keyOf(item.kind, item.block), item)
    let count = items.length
    const out: WorkItem[] = []
    const lines: string[] = []
    for (const request of requests) {
      const block = clean(request.block)
      const key = keyOf(request.kind, block)
      const existing = open.get(key)
      if (existing) {
        out.push(existing)
        continue
      }
      const item: WorkItem = {
        id: `w${this.now().toString(36)}-${count + 1}`,
        ts: this.now(),
        kind: request.kind,
        block,
        detail: clean(request.detail),
        status: 'open',
      }
      count += 1
      open.set(key, item)
      lines.push(JSON.stringify(item) + '\n')
      out.push(item)
    }
    if (lines.length > 0) await this.files.append(this.path, lines.join(''))
    return out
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

function keyOf(kind: WorkItem['kind'], block: string): string {
  return JSON.stringify([kind, block])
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
