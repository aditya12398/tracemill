import { ShellChain } from './shell-chain'
import type { ShellPart } from './shell-chain'

const LINE = /\[(?:detached HEAD|[^\]\s]+)(?: \(root-commit\))? ([0-9a-f]{7,40})\]/g
const COMMIT = /^(?:\w+=\S*\s+)*git\s+(?:-[Cc]\s+\S+\s+|-\S+\s+)*commit(?:\s|$)/
const QUIET = /\s(?:-[a-zA-Z]*q[a-zA-Z]*|--quiet)(?:\s|$)/
const SHOWS_HEAD = /^(?:\w+=\S*\s+)*git\s+(?:-[Cc]\s+\S+\s+|-\S+\s+)*(?:log|rev-parse)(?:\s|$)/
const HEAD_LINE = /^([0-9a-f]{7,40})(?: |$)/m
/** git says why when it refuses a commit, also with --quiet */
const REFUSED = /nothing (?:added )?to commit|no changes added to commit|^(?:error|fatal): |Aborting commit|cd: .*(?:No such file|Not a directory)|running in (?:the )?background/m

const OPENS = /^(?:if|for|while|until|case)\b/
const CLOSES = /^(?:fi|done|esac)\b/

/** the commits a shell call made: git's own `[branch sha]` lines, and quiet commits, which print nothing */
export class CommitExtractor {
  /** one sha per commit; '' for a quiet commit whose sha the call did not show; a failed call proves no quiet commit */
  static commits(command: string, output: string, failed = false): string[] {
    if (!/\bgit\s[^\n]*?\bcommit\b/.test(command)) return []
    const printed = CommitExtractor.printed(output)
    const parts = ShellChain.parts(command)
    const ran = failed || REFUSED.test(output) ? [] : parts.flatMap((p, i) => (CommitExtractor.quietAndRan(p, i, parts) ? [i] : []))
    // a printed line that no loud commit explains belongs to a quiet one: count that commit once
    const loud = parts.filter((p) => COMMIT.test(p.text) && !QUIET.test(p.text)).length
    const quiet = ran.slice(Math.max(0, printed.length - loud))
    const last = quiet[quiet.length - 1]
    const shown = last !== undefined && parts.slice(last + 1).some((p) => SHOWS_HEAD.test(p.text)) ? HEAD_LINE.exec(output)?.[1] ?? '' : ''
    return [...printed, ...quiet.map((i) => (i === last ? shown : ''))]
  }

  /** the first sha git printed; '' when none */
  static sha(output: string): string {
    return CommitExtractor.printed(output)[0] ?? ''
  }

  private static printed(output: string): string[] {
    return [...output.matchAll(LINE)].map((m) => m[1]!)
  }

  /** the call succeeded, so a commit ran when nothing could have skipped it, or when all that follows depended on it */
  private static quietAndRan(part: ShellPart, i: number, parts: ShellPart[]): boolean {
    if (!COMMIT.test(part.text) || !QUIET.test(part.text) || part.text.includes('--dry-run')) return false
    if (CommitExtractor.insideBlock(parts.slice(0, i))) return false
    if (parts.slice(i + 1).every((p) => p.before === '&&')) return part.before !== '||'
    const free = part.before === '' || part.before === ';' || (part.before === '&&' && CommitExtractor.onlySetup(parts, i))
    return free && !part.text.includes('/dev/null')
  }

  /** inside an if or a loop a commit may be skipped or run many times */
  private static insideBlock(earlier: ShellPart[]): boolean {
    return earlier.reduce((open, p) => open + (OPENS.test(p.text) ? 1 : 0) - (CLOSES.test(p.text) ? 1 : 0), 0) > 0
  }

  /** `cd x && git add -A && git commit`: these fail loudly, so they hide no skipped commit */
  private static onlySetup(parts: ShellPart[], i: number): boolean {
    let j = i
    while (j > 0 && parts[j]!.before === '&&') {
      j -= 1
      if (!/^(?:cd|git\s+(?:-C\s+\S+\s+)?add)\s/.test(parts[j]!.text)) return false
    }
    return parts[j]!.before === '' || parts[j]!.before === ';'
  }
}
