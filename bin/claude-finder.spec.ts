import { afterEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ClaudeFinder } from './claude-finder.mjs'

const temps: string[] = []
const makeHome = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'tm-claude-finder-'))
  temps.push(dir)
  return dir
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop()!, { recursive: true, force: true })
})

describe('ClaudeFinder', () => {
  test('prefers CLAUDE_BIN when set and file exists', () => {
    const home = makeHome()
    const custom = join(home, 'custom-claude')
    writeFileSync(custom, '#!/bin/sh\n')
    const finder = new ClaudeFinder(() => ({ status: 0 }), { home, env: { CLAUDE_BIN: custom } })
    expect(finder.find()).toEqual({ path: custom, source: 'env' })
  })

  test('uses claude on PATH when available', () => {
    const home = makeHome()
    const finder = new ClaudeFinder((bin) => ({ status: bin === 'claude' ? 0 : 1 }), { home, env: {} })
    expect(finder.find()).toEqual({ path: 'claude', source: 'path' })
  })

  test('falls back to newest VS Code extension binary when claude is not on PATH', () => {
    const home = makeHome()
    const oldBin = join(home, '.vscode', 'extensions', 'anthropic.claude-code-1.0.2', 'resources', 'native-binary', 'claude')
    const newBin = join(home, '.vscode', 'extensions', 'anthropic.claude-code-1.0.10', 'resources', 'native-binary', 'claude')
    mkdirSync(join(home, '.vscode', 'extensions', 'anthropic.claude-code-1.0.2', 'resources', 'native-binary'), { recursive: true })
    mkdirSync(join(home, '.vscode', 'extensions', 'anthropic.claude-code-1.0.10', 'resources', 'native-binary'), { recursive: true })
    writeFileSync(oldBin, '')
    writeFileSync(newBin, '')
    const finder = new ClaudeFinder(() => ({ status: 1 }), { home, env: {}, platform: 'linux' })
    expect(finder.find()).toEqual({ path: newBin, source: 'vscode-extension' })
  })

  test('detects Cursor extension binary with windows executable name', () => {
    const home = makeHome()
    const dir = join(home, '.cursor', 'extensions', 'anthropic.claude-code-2.1.0', 'resources', 'native-binary')
    mkdirSync(dir, { recursive: true })
    const exe = join(dir, 'claude.exe')
    writeFileSync(exe, '')
    const finder = new ClaudeFinder(() => ({ status: 1 }), { home, env: {}, platform: 'win32' })
    expect(finder.find()).toEqual({ path: exe, source: 'vscode-extension' })
  })

  test('returns null when neither PATH nor extension binaries exist', () => {
    const home = makeHome()
    const finder = new ClaudeFinder(() => { throw new Error('ENOENT') }, { home, env: {} })
    expect(finder.find()).toBeNull()
  })
})
