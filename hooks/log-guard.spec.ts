import { describe, expect, test } from 'bun:test'

import { LogGuard } from './log-guard'

const HOME = '/home/u'
const R = `${HOME}/.claude/pipeline/events`
const LOG = `${R}/c/s.jsonl`
const guard = new LogGuard(HOME)
const bash = (command: string) => guard.check('Bash', { command })

describe('log guard: edit tools', () => {
  test('refuses edits on the log, allows other paths', () => {
    for (const tool of ['Edit', 'Write', 'MultiEdit']) {
      expect(guard.check(tool, { file_path: LOG })).toContain("Tracemill's event log is append-only")
      expect(guard.check(tool, { file_path: `${HOME}/project/x.ts` })).toBeNull()
    }
    expect(guard.check('NotebookEdit', { notebook_path: LOG })).not.toBeNull()
    expect(guard.check('NotebookEdit', { notebook_path: `${HOME}/project/n.ipynb` })).toBeNull()
    expect(guard.check('Write', { file_path: R })).not.toBeNull()
  })

  test('resolves .. into the root; a shared prefix is allowed; out-of-scope files are allowed', () => {
    expect(guard.check('Edit', { file_path: `${R}/../events/x` })).not.toBeNull()
    expect(guard.check('Edit', { file_path: `${R}-old/x` })).toBeNull()
    expect(guard.check('Edit', { file_path: `${HOME}/.claude/pipeline/backups/x` })).toBeNull()
    expect(guard.check('Edit', { file_path: `${HOME}/.claude/pipeline/trajectories.db` })).toBeNull()
    expect(guard.check('Edit', { file_path: 'events/x' })).toBeNull()
  })
})

describe('log guard: Bash', () => {
  test('refuses writes, moves and deletes of the log', () => {
    for (const command of [
      `rm -rf ${R}`,
      `mv ${LOG} /tmp`,
      `sed -i 's/a/b/' ${LOG}`,
      `echo x >> ${LOG}`,
      `truncate -s 0 ${LOG}`,
      `cp /tmp/x ${LOG}`,
      `true && rm ${LOG}`,
      'rm ~/.claude/pipeline/events/c/s.jsonl',
      'rm $HOME/.claude/pipeline/events/c/s.jsonl',
      `sudo rm ${LOG}`,
      `env X=1 rm ${LOG}`,
      `echo x > ${LOG}`,
      `ls\nrm ${LOG}`,
    ]) expect(bash(command), command).toContain("Tracemill's event log is append-only")
  })

  test('allows reads and the plugin program', () => {
    for (const command of [
      `cat ${LOG} | grep x`,
      `ls ${R}`,
      `wc -l ${LOG}`,
      `cat ${LOG} | grep x > /tmp/out`,
      'bun /plug/cli/main.ts view demo',
      'bun /plug/cli/main.ts migrate',
      `bun /plug/cli/main.ts query ${R}`,
      '',
    ]) expect(bash(command), command).toBeNull()
  })

  test('refuses bun on the log outside the plugin program', () => {
    expect(bash(`bun run /tmp/evil.ts ${LOG}`)).not.toBeNull()
    expect(bash(`bun /plug/cli/main.ts delete ${LOG}`)).not.toBeNull()
  })

  test('refusal names the tool and the command head', () => {
    expect(bash(`rm ${LOG}`)).toBe(`Tracemill's event log is append-only: Bash on rm ${LOG} was blocked. Reading it is allowed.`)
  })
})

describe('log guard: other input', () => {
  test('malformed input and other tools pass', () => {
    for (const input of [undefined, 42, {}, null, 'x']) {
      expect(guard.check('Edit', input)).toBeNull()
      expect(guard.check('Bash', input)).toBeNull()
    }
    expect(guard.check('Read', { file_path: LOG })).toBeNull()
    expect(guard.check('mcp__x__y', { file_path: LOG, command: `rm ${LOG}` })).toBeNull()
  })
})

describe('log guard: mayTouch (the cheap check before the home folder is looked up)', () => {
  const calls: [string, unknown][] = [
    ['Edit', { file_path: LOG }],
    ['Edit', { file_path: `${R}/../events/x` }],
    ['Write', { file_path: R }],
    ['NotebookEdit', { notebook_path: LOG }],
    ['Bash', { command: `rm ${LOG}` }],
    ['Bash', { command: `echo x > ${LOG}` }],
    ['Bash', { command: 'rm ~/.claude/pipeline/events/c/s.jsonl' }],
    ['Bash', { command: 'rm $HOME/.claude/pipeline/events/c/s.jsonl' }],
    ['Bash', { command: 'sed -i s/a/b/ ${HOME}/.claude/pipeline/events/c/s.jsonl' }],
    ['Edit', { file_path: `${HOME}/a/.claude/x/../pipeline/events/y` }],
    ['Edit', { file_path: `${HOME}/project/x.ts` }],
    ['Read', { file_path: LOG }],
    ['Bash', { command: 'ls' }],
    ['Bash', { command: `cat ${LOG}` }],
    ['Edit', null],
  ]

  test('is true for every call the guard refuses', () => {
    for (const [tool, input] of calls) {
      if (guard.check(tool, input) !== null) expect(LogGuard.mayTouch(tool, input)).toBe(true)
    }
  })

  test('is false for ordinary calls', () => {
    expect(LogGuard.mayTouch('Read', { file_path: '/x' })).toBe(false)
    expect(LogGuard.mayTouch('Edit', { file_path: `${HOME}/project/x.ts` })).toBe(false)
    expect(LogGuard.mayTouch('Bash', { command: 'ls -la' })).toBe(false)
    expect(LogGuard.mayTouch('Edit', null)).toBe(false)
  })
})
