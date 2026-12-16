import { execFileSync } from 'node:child_process'

export interface GitCommit { sha: string; ts: number; subject: string }

export class GitLog {
  static commits(folder: string): GitCommit[] {
    try {
      const out = execFileSync('git', ['-C', folder, 'log', '--format=%H%x09%ct%x09%s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      return out
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => {
          const [sha, seconds, ...rest] = line.split('\t')
          return { sha, ts: Number(seconds) * 1000, subject: rest.join('\t') }
        })
    } catch {
      return []
    }
  }
}
