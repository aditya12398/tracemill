import { describe, expect, test } from 'bun:test'

import { GitReader } from './git-reader'

const reader = (files: Record<string, string>) =>
  new GitReader({
    read: async (p: string) => {
      if (!(p in files)) throw new Error('missing')
      return files[p]
    },
    write: async () => {},
    stat: async () => ({ size: 0 }),
    list: async () => [],
  })

describe('GitReader', () => {
  test('a branch', async () => {
    expect(await reader({ '/w/.git/HEAD': 'ref: refs/heads/feature/x\n' }).branch('/w')).toBe('feature/x')
  })
  test('a detached head gives empty', async () => {
    expect(await reader({ '/w/.git/HEAD': '0123456789abcdef0123456789abcdef01234567\n' }).branch('/w')).toBe('')
  })
  test('a worktree .git file with a relative gitdir', async () => {
    const r = reader({ '/w/.git': 'gitdir: ../main/.git/worktrees/w\n', '/w/../main/.git/worktrees/w/HEAD': 'ref: refs/heads/wt\n' })
    expect(await r.branch('/w')).toBe('wt')
  })
  test('a worktree .git file with an absolute gitdir', async () => {
    const r = reader({ '/w/.git': 'gitdir: /m/.git/worktrees/w', '/m/.git/worktrees/w/HEAD': 'ref: refs/heads/abs' })
    expect(await r.branch('/w')).toBe('abs')
  })
  test('hostile gitdir and missing files give empty', async () => {
    expect(await reader({ '/w/.git': 'gitdir: /etc' }).branch('/w')).toBe('')
    expect(await reader({}).branch('/w')).toBe('')
    expect(await reader({ '/w/.git': 'gitdir: /a\0b' }).branch('/w')).toBe('')
    expect(await reader({}).branch('/w\0x')).toBe('')
  })
  test('a secret in a branch is redacted', async () => {
    const out = await reader({ '/w/.git/HEAD': 'ref: refs/heads/fix-sk-abcdefghijklmnopqrstuvwxyz123456\n' }).branch('/w')
    expect(out).not.toContain('abcdefghijklmnopqrstuvwxyz123456')
  })
  test('cut to 100 code points', async () => {
    const out = await reader({ '/w/.git/HEAD': `ref: refs/heads/${'a'.repeat(300)}\n` }).branch('/w')
    expect(Array.from(out).length).toBe(100)
  })
})
