import { expect, test } from 'bun:test'

import { ERROR_KINDS, ErrorKinds } from './error-kind'

const pad = (n: number): string => 'a'.repeat(n)

test('error kind: tests failing wins over any text in the output', () => {
  expect(ErrorKinds.of('timeout while running', true)).toBe('tests_failed')
})

test('error kind: each rule, on an invented output', () => {
  const cases: [string, string][] = [
    ['File has not been read yet. Read it first.', 'file_not_read'],
    ['File has been modified since read, either by the user or by a linter.', 'file_changed'],
    ['File has been unexpectedly modified.', 'file_changed'],
    ['String to replace not found in file.', 'text_not_found'],
    ['Found 2 matches of the string to replace, but replace_all is false.', 'text_not_unique'],
    ["The user doesn't want to proceed with this tool use.", 'cancelled'],
    ['[Request interrupted by user for tool use]', 'cancelled'],
    ['PreToolUse hook blocked this call.', 'blocked'],
    ['Permission denied: /root/x', 'permission'],
    ['Permission to use Bash has been denied.', 'permission'],
    ['Command is not allowed here.', 'permission'],
    ['EACCES: no way', 'permission'],
    ['bash: foo: command not found', 'command_not_found'],
    ["'foo' is not recognized as an internal or external command", 'command_not_found'],
    ['Error: File content (30000 tokens) exceeds maximum allowed tokens.', 'too_large'],
    ['the file is too large to show', 'too_large'],
    ['Command timed out after 120s', 'timeout'],
    ['connect ETIMEDOUT 10.0.0.1:443', 'timeout'],
    ['connect ECONNREFUSED 127.0.0.1:80', 'network'],
    ['getaddrinfo ENOTFOUND example.invalid', 'network'],
    ['fatal: could not resolve host: example.invalid', 'network'],
    ['Connection refused by peer', 'network'],
    ['connect: network is unreachable', 'network'],
    ['CONFLICT (content): Merge conflict in a.ts', 'conflict'],
    ['src/a.ts(3,5): error TS2322: Type string is not assignable', 'type_error'],
    ['SyntaxError: Unexpected token }', 'syntax'],
    ['unexpected EOF while looking for matching quote', 'syntax'],
    ['cat: a.ts: No such file or directory', 'not_found'],
    ['Error: ENOENT: no such file', 'not_found'],
    ['The path does not exist', 'not_found'],
    ["Cannot find module 'x'", 'module_not_found'],
    ["ModuleNotFoundError: No module named 'src'", 'module_not_found'],
    ['InputValidationError: unknown field', 'bad_input'],
    ['invalid option -- z', 'bad_input'],
    ['unrecognized option --foo', 'bad_input'],
    ['usage: tool [-h]', 'bad_input'],
    ['something odd happened', 'other'],
  ]
  for (const [output, kind] of cases) expect([output, ErrorKinds.of(output, false)]).toEqual([output, kind])
})

test('error kind: a hook with blocked, denied or failed is blocked, but a hook alone is not', () => {
  expect(ErrorKinds.of('hook said denied', false)).toBe('blocked')
  expect(ErrorKinds.of('the hook failed', false)).toBe('blocked')
  expect(ErrorKinds.of('a hook ran fine', false)).toBe('other')
})

test('error kind: matching ignores case', () => {
  expect(ErrorKinds.of('FILE HAS NOT BEEN READ YET', false)).toBe('file_not_read')
  expect(ErrorKinds.of('permission DENIED', false)).toBe('permission')
  expect(ErrorKinds.of('src/a.ts: error ts2322', false)).toBe('type_error')
})

test('error kind: the order of the rules decides; a test failure that also says timeout is tests_failed', () => {
  expect(ErrorKinds.of('Command timed out. File has not been read yet.', false)).toBe('file_not_read')
  expect(ErrorKinds.of('Command timed out. 3 tests failed', true)).toBe('tests_failed')
  expect(ErrorKinds.of('Permission denied and command not found', false)).toBe('permission')
})

test('error kind: only the first and last 4,000 characters are read', () => {
  const middle = `${pad(5000)}File has not been read yet${pad(5000)}`
  expect(ErrorKinds.of(middle, false)).toBe('other')
  expect(ErrorKinds.of(`File has not been read yet${pad(5000)}`, false)).toBe('file_not_read')
  expect(ErrorKinds.of(`${pad(5000)}File has not been read yet`, false)).toBe('file_not_read')
})

test('error kind: a 5 MB output returns in under 50 ms', () => {
  const big = `${pad(5_000_000)}`
  const started = performance.now()
  expect(ErrorKinds.of(big, false)).toBe('other')
  expect(performance.now() - started).toBeLessThan(50)
})

test('error kind: empty output is other', () => {
  expect(ErrorKinds.of('', false)).toBe('other')
})

test('error kind: 200 random strings always give a kind from the list', () => {
  const alphabet = 'abcdefgh ENOTFIMUR:()[]0123456789\n'
  for (let i = 0; i < 200; i++) {
    const length = Math.floor(Math.random() * 300)
    let s = ''
    for (let k = 0; k < length; k++) s += alphabet[Math.floor(Math.random() * alphabet.length)]
    expect(ERROR_KINDS).toContain(ErrorKinds.of(s, Math.random() < 0.5))
  }
})

test('error kind: the list has 19 kinds, other last', () => {
  expect(ERROR_KINDS.length).toBe(19)
  expect(ERROR_KINDS[ERROR_KINDS.length - 1]).toBe('other')
})

test('error kind: known is any kind in the list except other', () => {
  expect(ErrorKinds.known('timeout')).toBe(true)
  expect(ErrorKinds.known('other')).toBe(false)
  expect(ErrorKinds.known('made_up')).toBe(false)
  expect(ErrorKinds.known(undefined)).toBe(false)
})

test('error kind: the word timeout inside code or a command is not a timeout', () => {
  for (const text of ['page.wait_for_timeout(500)', 'model: "haiku", timeoutMs: 8000', '( timeout 150 ./gradlew test )', 'kotlinx.coroutines.withTimeout']) {
    expect(ErrorKinds.of(text, false), text).toBe('other')
  }
  for (const text of ['The operation timed out.', 'connect ETIMEDOUT 10.0.0.1', 'TimeoutError: waiting for selector', 'Timeout 30000ms exceeded.']) {
    expect(ErrorKinds.of(text, false), text).toBe('timeout')
  }
})

test('error kind: a refused, blocked or unknown tool is named', () => {
  expect(ErrorKinds.of('Permission for this action was denied by the classifier', false)).toBe('permission')
  expect(ErrorKinds.of('denied (the permission prompt timed out, or none was shown)', false)).toBe('permission')
  expect(ErrorKinds.of('<tool_use_error>Blocked: sleep followed by cat</tool_use_error>', false)).toBe('blocked')
  expect(ErrorKinds.of('<tool_use_error>Error: No such tool available: X</tool_use_error>', false)).toBe('bad_input')
})

test('error kind: tests that failed because a module was missing say so; a failed check about one does not', () => {
  expect(ErrorKinds.of("E   ModuleNotFoundError: No module named 'src'\n3 errors", true)).toBe('module_not_found')
  expect(ErrorKinds.of("AssertionError: expected 'no module named x' in output\n1 failed", true)).toBe('tests_failed')
})
