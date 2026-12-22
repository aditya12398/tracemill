import { describe, expect, test } from 'bun:test'

import { CommitExtractor } from './commit-extractor'
import { ShellChain } from './shell-chain'

const shas = (command: string, output = '') => CommitExtractor.commits(command, output)

describe('ShellChain', () => {
  test('splits on operators and newlines, and keeps the operator before each part', () => {
    expect(ShellChain.parts('a && b; c || d | e\nf')).toEqual([
      { before: '', text: 'a' }, { before: '&&', text: 'b' }, { before: ';', text: 'c' },
      { before: '||', text: 'd' }, { before: '|', text: 'e' }, { before: ';', text: 'f' },
    ])
  })

  test('operators inside quotes, substitutions and heredocs do not split, and their text is blanked', () => {
    expect(ShellChain.parts(`git commit -qm "a; b && c" && echo 'x | y'`).map((p) => p.text)).toEqual(['git commit -qm ""', "echo ''"])
    const heredoc = `git commit -q -m "$(cat <<'EOF'\nfix: a && b; c "quoted"\n\nCo-Authored-By: x\nEOF\n)" && git log --oneline -1`
    expect(ShellChain.parts(heredoc).map((p) => p.text)).toEqual(['git commit -q -m ""', 'git log --oneline -1'])
    expect(ShellChain.parts(`cat > s.sh <<'E'\ngit commit -qm x\nE\nls`).map((p) => p.text)).toEqual(['cat > s.sh', 'ls'])
  })

  test('2>&1 and &> are redirects, not operators; a broken quote does not throw', () => {
    expect(ShellChain.parts('a 2>&1 && b &> f').map((p) => p.text)).toEqual(['a 2>&1', 'b &> f'])
    expect(() => ShellChain.parts('echo "never closed')).not.toThrow()
  })
})

describe('CommitExtractor.commits', () => {
  test("reads the sha from git's own line, also for a first commit and a detached head", () => {
    expect(shas('git commit -m x', '[main 1a2b3c4] x')).toEqual(['1a2b3c4'])
    expect(shas('git commit -m x', '[main (root-commit) a34f5cf] x')).toEqual(['a34f5cf'])
    expect(shas('git commit -m x', '[detached HEAD a34f5cf] x')).toEqual(['a34f5cf'])
  })

  test('two loud commits in one call are two commits', () => {
    expect(shas('git commit -m a && git commit -m b', '[main 1a2b3c4] a\n[main 2a2b3c4] b')).toEqual(['1a2b3c4', '2a2b3c4'])
  })

  test('a quiet commit counts, with no sha', () => {
    for (const c of ['git commit -qm x', 'git add -A && git commit -q -m x', 'git commit --quiet -m x', 'git -C /repo commit -qm x', 'A=1 git -c user.name=x commit -aqm x', '(cd r && git commit -qm x)']) {
      expect(shas(c), c).toEqual([''])
    }
  })

  test('a log after the quiet commit gives its sha', () => {
    expect(shas('git add -A && git commit -qm x && git log --oneline -2', 'e532a8c feat: x\n1111111 old')).toEqual(['e532a8c'])
    expect(shas('git commit -qm x; git rev-parse HEAD', 'e532a8c0e532a8c0e532a8c0e532a8c0e532a8c0')).toEqual(['e532a8c0e532a8c0e532a8c0e532a8c0e532a8c0'])
    expect(shas('git commit -qm x; git status -s', 'e532a8c feat: x')).toEqual([''])
  })

  test('a quiet commit that still printed its line is one commit', () => {
    expect(shas('git add -A && git commit -qm x', '[main 1a2b3c4] x')).toEqual(['1a2b3c4'])
    expect(shas('git commit -m a && git commit -qm b', '[main 1a2b3c4] a')).toEqual(['1a2b3c4', ''])
  })

  test('a quiet commit that git refused does not count', () => {
    for (const out of ['On branch master\nnothing to commit, working tree clean', 'nothing added to commit but untracked files present', 'no changes added to commit', 'error: pathspec', 'fatal: not a git repository', 'Aborting commit due to empty commit message.']) {
      expect(shas('git commit -qm x; echo done', out), out).toEqual([])
    }
  })

  test('a commit that may never have run does not count', () => {
    expect(shas('bun test && git commit -qm x; echo done')).toEqual([])
    expect(shas('bun test && git commit -qm x || echo failed')).toEqual([])
    expect(shas('if a; then git commit -qm x; fi')).toEqual([])
    expect(shas('a || git commit -qm x')).toEqual([])
    expect(shas('git commit -qm x > /dev/null 2>&1; echo done')).toEqual([])
    expect(shas('git commit -q --dry-run')).toEqual([])
  })

  test('a commit in a loop, in a failed call or in the background does not count', () => {
    expect(shas('for f in a b\ndo\ngit commit -qm x\ndone')).toEqual([])
    expect(CommitExtractor.commits('git commit -qm x', '', true)).toEqual([])
    expect(CommitExtractor.commits('git commit -m x && bun test', '[main 1a2b3c4] x\n1 fail', true)).toEqual(['1a2b3c4'])
    expect(shas('git commit -qm x', 'Command running in background with ID: b1')).toEqual([])
    expect(shas('cd nowhere && git commit -qm x; ls', 'bash: cd: nowhere: No such file or directory')).toEqual([])
  })

  test('success of the whole chain proves a gated commit', () => {
    expect(shas('bun test && git commit -qm x && echo done')).toEqual([''])
    expect(shas('bun test && git commit -qm x > /dev/null')).toEqual([''])
  })

  test('two quiet commits: both count, and only the last gets the sha of the log', () => {
    expect(shas('git commit -qm a && git commit -qm b && git log --oneline -1', 'e532a8c b')).toEqual(['', 'e532a8c'])
  })

  test('a loud commit with no sha line, or the words in a file or a message, is no commit', () => {
    expect(shas('git commit -m x', '')).toEqual([])
    expect(shas(`cat > s.sh <<'E'\ngit commit -qm x\nE`)).toEqual([])
    expect(shas('echo "git commit -qm x"')).toEqual([])
    expect(shas('git log --grep commit -q')).toEqual([])
  })
})
