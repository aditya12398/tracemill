import { expect, test } from 'bun:test'
import { PathNormalizer } from './path-normalizer'

const n = new PathNormalizer('pipeline-share')
test('makes paths relative to the project', () => {
  expect(n.norm('/home/u/Desktop/pipeline-share/docs/a.md')).toBe('docs/a.md')
  expect(n.norm('/home/u/Desktop/pipeline-share/.claude/worktrees/agent-1/docs/a.md')).toBe('docs/a.md')
  expect(n.norm('./cli/a.ts')).toBe('cli/a.ts')
  expect(n.norm('cli/a.ts')).toBe('cli/a.ts')
})
test('drops absolute files outside the project, keeps ../ paths as recorded', () => {
  expect(n.norm('../orph.py')).toBe('../orph.py')
  expect(n.norm('/index.ts')).toBeNull()
  expect(n.norm('/home/u/.claude/projects/x/MEMORY.md')).toBeNull()
})
