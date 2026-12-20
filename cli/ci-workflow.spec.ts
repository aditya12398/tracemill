import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const workflow = readFileSync(join(import.meta.dir, '..', '.github', 'workflows', 'ci.yml'), 'utf8')

describe('ci workflow', () => {
  test('runs both suites on push and pull request, read-only, with no secrets or publish', () => {
    expect(workflow).toContain('push:')
    expect(workflow).toContain('pull_request:')
    expect(workflow).toContain('permissions:')
    expect(workflow).toContain('contents: read')
    expect(workflow).toContain('bun test cli')
    expect(workflow).toContain('claude plugin test .')
    expect(workflow).not.toContain('secrets.')
    expect(workflow).not.toContain('npm publish')
    expect(workflow).not.toContain('continue-on-error')
  })
})
