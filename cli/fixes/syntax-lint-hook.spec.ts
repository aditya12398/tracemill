import { describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SyntaxLintHook } from './syntax-lint-hook'

const HAS_TOOLS = Bun.which('bun') !== null && Bun.which('jq') !== null
const HAS_PYTHON = Bun.which('python3') !== null

let dir = ''

async function run(payload: string): Promise<{ code: number; err: string }> {
  const proc = Bun.spawn(['bash', '-c', SyntaxLintHook.script()], {
    stdin: new TextEncoder().encode(payload),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const err = await new Response(proc.stderr).text()
  const code = await proc.exited
  return { code, err }
}

const hookPayload = (file: string): string => JSON.stringify({ tool_input: { file_path: file } })

describe('SyntaxLintHook', () => {
  test('script has no single quote; entry matches edits; configText is the settings text', () => {
    expect(SyntaxLintHook.script().includes("'")).toBe(false)
    expect(SyntaxLintHook.entry()).toEqual({
      matcher: 'Edit|Write|MultiEdit',
      hooks: [{ type: 'command', command: SyntaxLintHook.script() }],
    })
    expect(JSON.parse(SyntaxLintHook.configText())).toEqual({ hooks: { PostToolUse: [SyntaxLintHook.entry()] } })
  })

  test.skipIf(!HAS_TOOLS)('the script exits 2 on a broken file and 0 on a good or unchecked one', async () => {
    dir = await mkdtemp(join(tmpdir(), 'lint-'))
    try {
      const badTs = join(dir, 'bad.ts')
      const goodTs = join(dir, 'good.ts')
      const badJson = join(dir, 'bad.json')
      const goodJson = join(dir, 'good.json')
      const md = join(dir, 'note.md')
      await writeFile(badTs, 'const = ;\n')
      await writeFile(goodTs, 'export const a = 1\n')
      await writeFile(badJson, '{"a": }')
      await writeFile(goodJson, '{"a": 1}')
      await writeFile(md, '# not checked\n')

      const bad = await run(hookPayload(badTs))
      expect(bad.code).toBe(2)
      expect(bad.err.length).toBeGreaterThan(0)
      expect((await run(hookPayload(goodTs))).code).toBe(0)
      expect((await run(hookPayload(badJson))).code).toBe(2)
      expect((await run(hookPayload(goodJson))).code).toBe(0)
      expect((await run(hookPayload(md))).code).toBe(0)
      expect((await run('{"tool_input":{}}')).code).toBe(0)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test.skipIf(!HAS_TOOLS || !HAS_PYTHON)('the script exits 2 on a broken python file', async () => {
    dir = await mkdtemp(join(tmpdir(), 'lint-py-'))
    try {
      const badPy = join(dir, 'bad.py')
      await writeFile(badPy, 'def f(:\n')
      expect((await run(hookPayload(badPy))).code).toBe(2)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test.skipIf(!HAS_TOOLS)('installCommand in a fresh folder writes one entry; a second run adds nothing; other keys are kept', async () => {
    dir = await mkdtemp(join(tmpdir(), 'install-'))
    try {
      const install = (): Bun.Subprocess => Bun.spawn(['bash', '-c', SyntaxLintHook.installCommand()], { cwd: dir, stdout: 'pipe', stderr: 'pipe' })
      expect(await install().exited).toBe(0)
      const settings = join(dir, '.claude', 'settings.json')
      let parsed = JSON.parse(await readFile(settings, 'utf8'))
      expect(parsed.hooks.PostToolUse).toEqual([SyntaxLintHook.entry()])
      expect(await install().exited).toBe(0)
      parsed = JSON.parse(await readFile(settings, 'utf8'))
      expect(parsed.hooks.PostToolUse).toEqual([SyntaxLintHook.entry()])

      await writeFile(settings, JSON.stringify({ model: 'x' }))
      expect(await install().exited).toBe(0)
      parsed = JSON.parse(await readFile(settings, 'utf8'))
      expect(parsed.model).toBe('x')
      expect(parsed.hooks.PostToolUse).toEqual([SyntaxLintHook.entry()])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
