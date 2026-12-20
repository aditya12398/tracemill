import type { ProcessEvent } from '../../../hooks/process/event'
import type { ReportData } from '../report-data'

export interface SearchHit {
  eventId: string
  kind: 'Bash' | 'Edit' | 'Prompt' | 'File'
  text: string
  sessionShort: string
  time: string
}

const MAX_HITS = 30

export class SearchPopover {
  static matches(query: string, _data: ReportData, events: ProcessEvent[]): SearchHit[] {
    const needle = query.trim().toLowerCase()
    if (!needle) return []
    const hits: SearchHit[] = []
    for (let i = events.length - 1; i >= 0 && hits.length < MAX_HITS; i--) {
      const e = events[i]
      const cmd = [e.cmd_head, e.cmd_sub].filter(Boolean).join(' ')
      const fileList = e.files ?? []
      const files = fileList.join(' ')
      const hay = `${e.intent ?? ''} ${cmd} ${files} ${e.tool ?? ''} ${e.commit_subject ?? ''}`.toLowerCase()
      if (!hay.includes(needle)) continue
      const kind = SearchPopover.kindOf(e, needle, files, fileList.length)
      const text = kind === 'Prompt'
        ? (e.intent || e.commit_subject || cmd || e.event_type)
        : kind === 'File' || kind === 'Edit'
          ? (fileList[0] || cmd || e.tool || e.event_type)
          : (cmd || e.intent || e.tool || e.event_type)
      hits.push({
        eventId: e.id,
        kind,
        text: text.slice(0, 120),
        sessionShort: e.session_id.slice(0, 8),
        time: SearchPopover.hhmm(e.ts),
      })
    }
    return hits
  }

  private static kindOf(e: ProcessEvent, needle: string, files: string, fileCount: number): SearchHit['kind'] {
    if (e.event_type === 'user_prompt') return 'Prompt'
    if (e.tool === 'Edit' || e.tool === 'Write') return 'Edit'
    if (files.toLowerCase().includes(needle) && fileCount > 0) return 'File'
    return 'Bash'
  }

  private static hhmm(ts: number): string {
    const d = new Date(ts)
    const hh = String(d.getUTCHours()).padStart(2, '0')
    const mm = String(d.getUTCMinutes()).padStart(2, '0')
    return `${hh}:${mm}`
  }
}
