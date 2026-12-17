import { describe, expect, test } from 'bun:test'

import { ProblemClassifier, type TaskSignals } from './problem-classifier'

const sig = (p: Partial<TaskSignals> = {}): TaskSignals => ({ request: '', inherited: false, edited: [], commands: [], ranTests: false, ...p })
const classify = (p: Partial<TaskSignals>) => ProblemClassifier.classify(sig(p))

describe('request words', () => {
  test('bugfix', () => {
    expect(classify({ request: 'fix the login bug' })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: prompt said "fix"' })
  })

  test('refactor', () => {
    expect(classify({ request: 'refactor the parser' })).toEqual({ problem_class: 'refactor', reason: 'refactor: prompt said "refactor"' })
  })

  test('test', () => {
    expect(classify({ request: 'add tests' })).toEqual({ problem_class: 'test', reason: 'test: prompt said "tests"' })
  })

  test('docs', () => {
    expect(classify({ request: 'add a readme' })).toEqual({ problem_class: 'docs', reason: 'docs: prompt said "readme"' })
  })

  test('ops', () => {
    expect(classify({ request: 'deploy the app' })).toEqual({ problem_class: 'ops', reason: 'ops: prompt said "deploy"' })
  })

  test('feature', () => {
    expect(classify({ request: 'implement the export' })).toEqual({ problem_class: 'feature', reason: 'feature: prompt said "implement"' })
  })

  test('class order beats word position: bugfix wins over feature', () => {
    expect(classify({ request: 'fix the failing test' })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: prompt said "fix"' })
    expect(classify({ request: 'tidy the failing tax case' })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: prompt said "failing"' })
  })

  test('within a class, the first listed word is reported', () => {
    expect(classify({ request: 'there is an error, please fix it' })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: prompt said "fix"' })
  })

  test('multi-word phrases match', () => {
    expect(classify({ request: 'the page does nothing when clicked' })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: prompt said "does nothing"' })
    expect(classify({ request: 'clean up the imports' })).toEqual({ problem_class: 'refactor', reason: 'refactor: prompt said "clean up"' })
  })

  test('matches whole words only, case-insensitive', () => {
    expect(classify({ request: 'use the latest prefix' })).toEqual({ problem_class: 'general', reason: 'general: no rule matched' })
    expect(classify({ request: 'FIX THE BUG' })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: prompt said "fix"' })
  })

  test('inherited wording names an earlier request', () => {
    expect(classify({ request: 'fix the login bug', inherited: true })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: earlier request said "fix"' })
  })
})

describe('edited files', () => {
  test('test files win with more than half', () => {
    expect(classify({ edited: ['src/a.test.ts', 'src/b.spec.ts', 'src/c.ts'] })).toEqual({ problem_class: 'test', reason: 'test: 2 of 3 edited files are tests' })
  })

  test('test path shapes', () => {
    expect(classify({ edited: ['tests/x.ts'] }).problem_class).toBe('test')
    expect(classify({ edited: ['app/__tests__/x.ts'] }).problem_class).toBe('test')
    expect(classify({ edited: ['pkg/test_util.py'] }).problem_class).toBe('test')
    expect(classify({ edited: ['pkg/util_test.py'] }).problem_class).toBe('test')
    expect(classify({ edited: ['pkg/util_test.go'] }).problem_class).toBe('test')
  })

  test('half is not more than half', () => {
    expect(classify({ edited: ['a.test.ts', 'b.ts'] })).toEqual({ problem_class: 'general', reason: 'general: no rule matched' })
  })

  test('repeated paths are counted once', () => {
    expect(classify({ edited: ['a.test.ts', 'a.test.ts', 'b.ts'] })).toEqual({ problem_class: 'general', reason: 'general: no rule matched' })
  })

  test('docs files', () => {
    expect(classify({ edited: ['README.md'] })).toEqual({ problem_class: 'docs', reason: 'docs: 1 of 1 edited files are docs' })
    expect(classify({ edited: ['docs/guide.txt'] })).toEqual({ problem_class: 'docs', reason: 'docs: 1 of 1 edited files are docs' })
    expect(classify({ edited: ['site/page.mdx'] }).problem_class).toBe('docs')
    expect(classify({ edited: ['site/page.rst'] }).problem_class).toBe('docs')
    expect(classify({ edited: ['site/page.adoc'] }).problem_class).toBe('docs')
  })

  test('ops files', () => {
    expect(classify({ edited: ['.github/workflows/ci.yml'] })).toEqual({ problem_class: 'ops', reason: 'ops: 1 of 1 edited files are config' })
    expect(classify({ edited: ['Dockerfile'] }).problem_class).toBe('ops')
    expect(classify({ edited: ['svc/docker-compose.dev.yaml'] }).problem_class).toBe('ops')
    expect(classify({ edited: ['package.json'] }).problem_class).toBe('ops')
    expect(classify({ edited: ['tsconfig.json'] }).problem_class).toBe('ops')
    expect(classify({ edited: ['netlify.toml'] }).problem_class).toBe('ops')
    expect(classify({ edited: ['app/prod.env'] }).problem_class).toBe('ops')
    expect(classify({ edited: ['ci/run.ini'] }).problem_class).toBe('ops')
  })

  test('paths may be relative or absolute', () => {
    expect(classify({ edited: ['/home/u/proj/src/a.test.ts'] }).problem_class).toBe('test')
  })

  test('the file rule loses to a request word', () => {
    expect(classify({ request: 'fix it', edited: ['a.test.ts', 'b.test.ts'] })).toEqual({ problem_class: 'bugfix', reason: 'bugfix: prompt said "fix"' })
  })
})

describe('commands', () => {
  test('ops command', () => {
    expect(classify({ commands: ['git push'] })).toEqual({ problem_class: 'ops', reason: 'ops: ran git push' })
    expect(classify({ commands: ['kubectl'] })).toEqual({ problem_class: 'ops', reason: 'ops: ran kubectl' })
  })

  test('tests run and nothing edited', () => {
    expect(classify({ commands: ['npm test'], ranTests: true })).toEqual({ problem_class: 'test', reason: 'test: ran tests and edited nothing' })
  })

  test('tests run but a source file edited', () => {
    expect(classify({ commands: ['npm test'], ranTests: true, edited: ['a.ts'] })).toEqual({ problem_class: 'general', reason: 'general: no rule matched' })
  })
})

describe('fallback and edge cases', () => {
  test('nothing gives general', () => {
    expect(classify({})).toEqual({ problem_class: 'general', reason: 'general: no rule matched' })
  })

  test('regex special characters are harmless', () => {
    expect(classify({ request: 'a (b) [c] .* ++ \\ ^$' })).toEqual({ problem_class: 'general', reason: 'general: no rule matched' })
  })

  test('same input gives the same answer', () => {
    const s = sig({ request: 'add tests', edited: ['a.ts'] })
    expect(ProblemClassifier.classify(s)).toEqual(ProblemClassifier.classify(s))
  })
})
