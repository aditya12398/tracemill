const WORKTREES = '/.claude/worktrees/'

/** one name per file: relative to the project root, worktree copies folded in, files outside the project dropped */
export class PathNormalizer {
  constructor(private readonly caseName: string) {}

  norm(path: string): string | null {
    let p = path
    const w = p.indexOf(WORKTREES)
    if (w >= 0) {
      const rest = p.slice(w + WORKTREES.length)
      p = rest.slice(rest.indexOf('/') + 1)
    } else if (p.startsWith('/')) {
      const marker = `/${this.caseName}/`
      const i = p.indexOf(marker)
      if (i < 0) return null
      p = p.slice(i + marker.length)
    }
    while (p.startsWith('./')) p = p.slice(2)
    if (p === '' || p.startsWith('/')) return null
    return p
  }
}
