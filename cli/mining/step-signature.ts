import type { ProcessEvent } from '../../hooks/process/event'

/** What a step is, without its paths: tool, command head, command sub and file extension. */
export class StepSignature {
  static of(e: ProcessEvent): string {
    if (e.event_type !== 'tool_call') return ''
    const part = (text: string): string => text.replace(/\|/g, '/')
    return [part(e.raw_tool), part(e.command_head), part(e.command_sub), e.command_head === '' ? StepSignature.extension(e.file_paths[0] ?? '') : ''].join('|')
  }

  /** Plain words for a signature: `Edit .ts`, `bun test`. */
  static label(sig: string): string {
    const [tool = '', head = '', sub = '', ext = ''] = sig.split('|')
    if (head !== '') return sub === '' ? head : `${head} ${sub}`
    return ext === '' ? StepSignature.tool(tool) : `${tool} .${ext}`
  }

  /** `mcp__maps__find_place` reads as `maps: find_place` */
  static tool(name: string): string {
    const m = /^mcp__(.+?)__(.+)$/.exec(name)
    return m ? `${m[1]}: ${m[2]}` : name
  }

  private static extension(path: string): string {
    const base = path.split('/').pop() ?? ''
    const dot = base.lastIndexOf('.')
    if (dot <= 0) return ''
    const ext = base.slice(dot + 1).toLowerCase()
    return /^[a-z0-9]{1,10}$/.test(ext) ? ext : ''
  }
}
