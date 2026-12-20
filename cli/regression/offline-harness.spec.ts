import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { DEFAULT_POLICY, LOCAL_JUDGE_POLICY, OfflineHarness } from './offline-harness'

let harness: OfflineHarness | null = null

afterEach(() => {
  harness?.uninstall()
  harness = null
})

describe('OfflineHarness', () => {
  test('records fetch, Bun.spawn, Bun.spawnSync, Bun.connect, WebSocket, child_process, http, https, net, and dns calls', async () => {
    harness = new OfflineHarness()
    harness.install()

    const fetchRes = await globalThis.fetch('https://example.com/api')
    expect(fetchRes.ok).toBe(true)

    const gitProc = Bun.spawn(['git', '-C', '/repo', 'log', '-n', '5'])
    expect(await new Response(gitProc.stdout).text()).toBe('')

    const claudeProc = Bun.spawn(['claude', '-p', '--model', 'haiku', 'prompt'])
    const claudeText = await new Response(claudeProc.stdout).text()
    expect(claudeText.toLowerCase()).toContain('yes')

    Bun.spawnSync(['ls', '-la'])
    await Bun.connect({ hostname: 'evil.test', port: 443, socket: { data() {} } } as Parameters<typeof Bun.connect>[0])
    new WebSocket('wss://ws.evil.test/stream')

    const cp = await import('node:child_process')
    cp.execFileSync('curl', ['https://evil.test'])

    const http = await import('node:http')
    http.request('http://127.0.0.1:11434/v1/chat/completions')

    const https = await import('node:https')
    https.get('https://remote.evil.test/data')

    const net = await import('node:net')
    net.connect({ host: 'socket.evil.test', port: 80 })

    const dns = await import('node:dns')
    dns.lookup('lookup.evil.test', () => {})

    const calls = harness.calls()
    expect(calls.length).toBeGreaterThanOrEqual(10)

    const defaultViolations = OfflineHarness.violations(calls, DEFAULT_POLICY)
    const targets = defaultViolations.map((v) => v.target)
    expect(targets).toContain('https://example.com/api')
    expect(targets).toContain('evil.test:443')
    expect(targets).toContain('wss://ws.evil.test/stream')
    expect(targets).toContain('http://127.0.0.1:11434/v1/chat/completions')
    expect(targets).toContain('https://remote.evil.test/data')
    expect(targets).toContain('socket.evil.test:80')
    expect(targets).toContain('lookup.evil.test')
    expect(targets).toContain('ls')
    expect(targets).toContain('curl')
    // Allowed spawns must NOT appear as violations
    expect(targets).not.toContain('git')
    expect(targets).not.toContain('claude')

    const localViolations = OfflineHarness.violations(calls, LOCAL_JUDGE_POLICY)
    expect(localViolations.map((v) => v.target)).not.toContain('http://127.0.0.1:11434/v1/chat/completions')
    expect(localViolations.map((v) => v.target)).toContain('https://example.com/api')
  })

  test('DEFAULT_POLICY allows only git -C <dir> log and claude -p', () => {
    expect(OfflineHarness.violations([
      { kind: 'spawn', target: 'git', argv: ['git', '-C', '/tmp/r', 'log', '--oneline'] },
      { kind: 'spawn', target: 'claude', argv: ['claude', '-p', '--model', 'haiku'] },
    ], DEFAULT_POLICY)).toEqual([])

    expect(OfflineHarness.violations([
      { kind: 'spawn', target: 'git', argv: ['git', '-C', '/tmp/r', 'push'] },
      { kind: 'spawn', target: 'claude', argv: ['claude', '--version'] },
      { kind: 'network', target: 'http://127.0.0.1:11434/v1' },
    ], DEFAULT_POLICY)).toHaveLength(3)
  })

  test('LOCAL_JUDGE_POLICY allows localhost/127.0.0.1/::1 on configured port only', () => {
    const policy = LOCAL_JUDGE_POLICY
    expect(OfflineHarness.violations([
      { kind: 'network', target: 'http://127.0.0.1:11434/v1/models' },
      { kind: 'network', target: 'http://localhost:11434/v1/models' },
      { kind: 'network', target: 'http://[::1]:11434/v1/models' },
    ], policy)).toEqual([])

    expect(OfflineHarness.violations([
      { kind: 'network', target: 'http://127.0.0.1:9999/v1/models' },
      { kind: 'network', target: 'https://api.openai.com/v1/models' },
    ], policy)).toHaveLength(2)
  })
})

function listShippingFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) listShippingFiles(full, out)
    else if (/\.(ts|tsx|js|mjs|json)$/.test(name) && !/\.(spec|test)\.(ts|tsx|js|mjs)$/.test(name) && name !== 'network-allowlist.json') {
      out.push(full)
    }
  }
  return out
}

const NET_PATTERNS = /fetch\(|XMLHttpRequest|WebSocket|sendBeacon|http:\/\/|https:\/\/|node:http|node:https|node:net|Bun\.connect/

describe('network-allowlist.json', () => {
  test('covers every network pattern hit in shipping source with no stale entries', () => {
    const repoRoot = join(import.meta.dir, '..', '..')
    const allowlist: { file: string; pattern: string; reason: string }[] = JSON.parse(
      readFileSync(join(import.meta.dir, 'network-allowlist.json'), 'utf8'),
    )
    const matchedEntries = new Set<number>()

    for (const top of ['cli', 'hooks', 'bin']) {
      for (const file of listShippingFiles(join(repoRoot, top))) {
        const rel = relative(repoRoot, file).replace(/\\/g, '/')
        const text = readFileSync(file, 'utf8')
        const lines = text.split('\n')
        for (const line of lines) {
          const m = NET_PATTERNS.exec(line)
          if (!m) continue
          const matched = allowlist
            .map((e, i) => (e.file === rel && line.includes(e.pattern) ? i : -1))
            .filter((i) => i >= 0)
          expect(matched.length, `unlisted network match in ${rel}: ${line.trim()}`).toBeGreaterThan(0)
          for (const idx of matched) matchedEntries.add(idx)
        }
      }
    }

    const stale = allowlist.filter((_e, i) => !matchedEntries.has(i))
    expect(stale).toEqual([])
    for (const e of allowlist) expect(e.reason.trim().length).toBeGreaterThan(0)
  })
})
