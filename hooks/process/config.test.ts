import { expect, test } from 'claude-code/testing'

import { ConfigLoader, DEFAULT_CONFIG } from './config'
import type { MappingRule } from './config'

const same = (a: unknown, b: unknown) => expect(JSON.stringify(a)).toBe(JSON.stringify(b))
const rule = (over: Partial<MappingRule>) =>
  DEFAULT_CONFIG.mapping.find((r) => Object.entries(over).every(([k, v]) => r[k as keyof MappingRule] === v))

test('defaults hold the stage order and thresholds', () => {
  expect(DEFAULT_CONFIG.stageOrder.length).toBe(11)
  expect(DEFAULT_CONFIG.stageOrder[0]).toBe('Requirements')
  expect(DEFAULT_CONFIG.stageOrder[10]).toBe('Record')
  same(DEFAULT_CONFIG.allowedSkips, ['Beta', 'Release'])
  same(DEFAULT_CONFIG.allowedLoops, [['Test loop', 'Approvals']])
  same(DEFAULT_CONFIG.thresholds, { idleMs: 600000, awayMs: 3600000, loopCount: 3, loopFailures: 2, costTokens: 50000, costMs: 900000, tooFew: 5, stallCalls: 25 })
  same(DEFAULT_CONFIG.rotation, { maxBytes: 52428800, keep: 5 })
  expect(DEFAULT_CONFIG.intentMax).toBe(200)
  expect(DEFAULT_CONFIG.scale.maxEvents).toBe(200000)
})

test('default mapping has the test runners first', () => {
  expect(DEFAULT_CONFIG.mapping[0]?.group).toBe('Run tests')
  expect(rule({ tool: 'Bash', head: 'pytest' })?.step).toBe('pytest')
  expect(rule({ tool: 'Bash', head: 'bun', sub: 'test' })?.step).toBe('bun test')
  expect(rule({ tool: 'Bash', head: 'npm', sub: 'test' })?.step).toBe('npm test')
  expect(rule({ tool: 'Bash', head: 'npx', sub: 'vitest' })?.step).toBe('vitest')
  expect(rule({ tool: 'Bash', head: 'python3', sub: 'pytest' })?.group).toBe('Run tests')
})

test('default mapping sorts edits into test files and code', () => {
  const testEdit = rule({ tool: 'Edit', group: 'Edit test' })
  expect(testEdit?.path).toBe('\\.(test|spec)\\.[a-z]+$|/tests?/')
  expect(testEdit?.step).toBe('test file')
  expect(rule({ tool: 'Write', group: 'Edit code' })?.step).toBe('source file')
  expect(rule({ tool: 'Edit', group: 'Edit code' })?.step).toBe('source file')
})

test('default mapping uses placeholders for tool and command names', () => {
  expect(rule({ tool: 'Read' })?.step).toBe('$tool')
  expect(rule({ tool: 'Grep' })?.step).toBe('$tool')
  expect(rule({ tool: 'Glob' })?.step).toBe('$tool')
  expect(rule({ tool: 'WebSearch' })?.group).toBe('Research')
  expect(rule({ tool: 'WebFetch' })?.step).toBe('$tool')
  expect(rule({ tool: 'Bash', head: 'git', sub: 'commit' })?.step).toBe('git commit')
  expect(rule({ tool: 'Bash', head: 'git', group: 'Git' })?.step).toBe('$sub')
  expect(rule({ tool: 'Bash', group: 'Run command' })?.step).toBe('$head')
  expect(rule({ tool: 'Agent' })?.group).toBe('Spawn agent')
  expect(rule({ tool: 'AskUserQuestion' })?.group).toBe('Ask user')
})

test('default tagger rules are case-insensitive regex sources', () => {
  expect(new RegExp(DEFAULT_CONFIG.tagger.approval, 'i').test('LGTM thanks')).toBe(true)
  expect(new RegExp(DEFAULT_CONFIG.tagger.correction, 'i').test("that's not what I asked")).toBe(true)
})

test('merge of a non-object returns the defaults', () => {
  same(ConfigLoader.merge(undefined), DEFAULT_CONFIG)
  same(ConfigLoader.merge('x'), DEFAULT_CONFIG)
  same(ConfigLoader.merge([]), DEFAULT_CONFIG)
  same(ConfigLoader.merge(null), DEFAULT_CONFIG)
})

test('merge replaces only the thresholds given, key by key', () => {
  const merged = ConfigLoader.merge({ thresholds: { idleMs: 1 } })
  expect(merged.thresholds.idleMs).toBe(1)
  expect(merged.thresholds.loopCount).toBe(3)
  expect(merged.thresholds.costTokens).toBe(50000)
  expect(merged.thresholds.costMs).toBe(900000)
  same(merged.rotation, DEFAULT_CONFIG.rotation)
})

test('a value of the wrong type keeps the default', () => {
  expect(ConfigLoader.merge({ intentMax: 'x' }).intentMax).toBe(200)
})

test('a given mapping replaces the default list', () => {
  const only = { tool: 'Read', group: 'Read', step: '$tool' }
  same(ConfigLoader.merge({ mapping: [only] }).mapping, [only])
})

test('a mapping rule with an invalid regex is dropped', () => {
  const good = { path: '\\.ts$', group: 'Edit code', step: 'source file' }
  const bad = { path: '([', group: 'Broken', step: 'x' }
  same(ConfigLoader.merge({ mapping: [bad, good] }).mapping, [good])
})

test('merge never throws on odd input', () => {
  expect(ConfigLoader.merge({ thresholds: 5, stageOrder: 'x' }).stageOrder.length).toBe(11)
})

test('default mapping has prefix rules for penpot and chrome tools', () => {
  const m = DEFAULT_CONFIG.mapping
  expect(m.find((r) => r.toolPrefix === 'mcp__penpot')).toMatchObject({ group: 'Design', step: 'penpot' })
  expect(m.find((r) => r.toolPrefix === 'mcp__claude-in-chrome')).toMatchObject({ group: 'Browser', step: 'chrome' })
})
