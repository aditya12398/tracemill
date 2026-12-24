import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const workflow = readFileSync(join(import.meta.dir, '..', '.github', 'workflows', 'ci.yml'), 'utf8')
const scripts = (JSON.parse(readFileSync(join(import.meta.dir, '..', 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts

describe('ci workflow', () => {
  test('runs both suites on push and pull request, read-only, with no secrets or publish', () => {
    expect(workflow).toContain('push:')
    expect(workflow).toContain('pull_request:')
    expect(workflow).toContain('permissions:')
    expect(workflow).toContain('contents: read')
    expect(workflow).toContain('- run: bun run test\n')
    expect(workflow).toContain('claude plugin test .')
    expect(workflow).not.toContain('secrets.')
    expect(workflow).not.toContain('npm publish')
    expect(workflow).not.toContain('continue-on-error')
  })

  test('the test command runs every cli spec: what the parallel run leaves out runs after it', () => {
    const [all, ...after] = scripts.test!.split(' && ')
    expect(all).toStartWith('bun test cli ')
    const left = [...all!.matchAll(/--path-ignore-patterns=(\S+)/g)].map((m) => m[1])
    expect(after).toEqual(left.map((path) => `bun test ${path}`))
    // no other way to leave tests out, and a failure is never passed over
    expect(all!.replace(/ --path-ignore-patterns=\S+| --parallel=\d+/g, '')).toBe('bun test cli')
    expect(scripts.test).not.toContain('||')
  })
})
