const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const WRITERS = new Set(['rm', 'mv', 'cp', 'truncate', 'tee', 'dd', 'shred', 'ln', 'chmod', 'chown', 'rsync', 'install', 'python', 'python3', 'node', 'bun'])
const OWN_COMMANDS = new Set(['view', 'flags', 'proposals', 'compare', 'export', 'totals', 'demo', 'migrate', 'restore', 'query', 'backfill'])
const WRAPPERS = new Set(['sudo', 'env'])
const LOG_TAIL = '/.claude/pipeline/events'

/** Collapses `.`, `..` and repeated slashes. A relative path resolves against `/`. (A hooks module cannot import node:path.) */
function normalize(path: string): string {
  const out: string[] = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return `/${out.join('/')}`
}

/** Refuses agent calls that would change Tracemill's event logs. Reading stays allowed. A text check: see the gaps in the task 05 report. */
export class LogGuard {
  private readonly root: string
  private readonly spellings: string[]

  constructor(home: string) {
    this.root = normalize(`${home}/.claude/pipeline/events`)
    this.spellings = [this.root, '~/.claude/pipeline/events', '$HOME/.claude/pipeline/events', '${HOME}/.claude/pipeline/events']
  }

  /** False when no home folder could make `check` refuse this call, so the caller need not look the home up. Never false for a call `check` would refuse. */
  static mayTouch(tool: string, input: unknown): boolean {
    if (typeof input !== 'object' || input === null) return false
    const fields = input as Record<string, unknown>
    if (EDIT_TOOLS.has(tool)) {
      const path = typeof fields.file_path === 'string' ? fields.file_path : fields.notebook_path
      return typeof path === 'string' && normalize(path).includes(LOG_TAIL)
    }
    return tool === 'Bash' && typeof fields.command === 'string' && fields.command.includes(LOG_TAIL.slice(1))
  }

  /** a reason to refuse the call, or null to allow it */
  check(tool: string, input: unknown): string | null {
    if (typeof input !== 'object' || input === null) return null
    const fields = input as Record<string, unknown>
    if (EDIT_TOOLS.has(tool)) {
      const path = typeof fields.file_path === 'string' ? fields.file_path : fields.notebook_path
      if (typeof path !== 'string' || !this.inRoot(normalize(path))) return null
      return this.refusal(tool, path)
    }
    if (tool === 'Bash' && typeof fields.command === 'string') {
      const part = fields.command.split(/;|&&|\|\||\||\n/).find((p) => this.writes(p))
      return part === undefined ? null : this.refusal(tool, part.trim())
    }
    return null
  }

  private inRoot(path: string): boolean {
    return path === this.root || path.startsWith(`${this.root}/`)
  }

  private refusal(tool: string, subject: string): string {
    const shown = subject.length > 200 ? `${subject.slice(0, 200)}...` : subject
    return `Tracemill's event log is append-only: ${tool} on ${shown} was blocked. Reading it is allowed.`
  }

  /** the protected folder or something below it, not a sibling that shares the prefix */
  private mention(): RegExp {
    const alternatives = this.spellings.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    return new RegExp(`(?:${alternatives})(?![\\w.-])`)
  }

  private writes(part: string): boolean {
    const mention = this.mention()
    if (!mention.test(part)) return false
    if (new RegExp(`>>?\\|?\\s*["']?${mention.source}`).test(part)) return true
    const words = part.trim().split(/\s+/)
    while (words.length > 0 && (WRAPPERS.has(words[0]!) || /^\w+=/.test(words[0]!))) words.shift()
    const head = words[0] ?? ''
    if (head === 'bun' && this.isOwnProgram(words)) return false
    if (WRITERS.has(head)) return true
    if (head === 'sed') return words.some((w) => w === '--in-place' || /^-\w*i/.test(w) || w.startsWith('--in-place='))
    if (head === 'perl') return words.some((w) => /^-\w*i/.test(w))
    if (head === 'find') return words.includes('-delete') || WRITERS.has(words[words.indexOf('-exec') + 1] ?? '')
    return false
  }

  /** `bun <plugin>/cli/main.ts <command>` with one of the plugin's own commands */
  private isOwnProgram(words: string[]): boolean {
    return /(^|\/)cli\/main\.ts$/.test(words[1] ?? '') && OWN_COMMANDS.has(words[2] ?? '')
  }
}
