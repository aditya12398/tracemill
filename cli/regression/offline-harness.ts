import { mock } from 'bun:test'
import * as realChildProcess from 'node:child_process'
import * as realDns from 'node:dns'
import { EventEmitter } from 'node:events'
import * as realHttp from 'node:http'
import * as realHttps from 'node:https'
import * as realNet from 'node:net'
import { PassThrough } from 'node:stream'

const origChildProcess = { ...realChildProcess }
const origHttp = { ...realHttp }
const origHttps = { ...realHttps }
const origNet = { ...realNet }
const origDns = { ...realDns }

let activeRecorder: ((call: RecordedCall) => void) | null = null
let modulesHooked = false

function hookNodeModules(): void {
  if (modulesHooked) return
  modulesHooked = true

  mock.module('node:child_process', () => ({
    ...origChildProcess,
    spawn: (cmd: string, args?: readonly string[], opts?: unknown) => {
      if (!activeRecorder) return (origChildProcess.spawn as (...a: unknown[]) => unknown)(cmd, args, opts)
      const list = Array.isArray(args) ? [...args] : []
      const argv = [cmd, ...list]
      activeRecorder({ kind: 'spawn', target: cmd, argv })
      return fakeChildProcess(argv)
    },
    spawnSync: (cmd: string, args?: readonly string[], opts?: unknown) => {
      if (!activeRecorder) return (origChildProcess.spawnSync as (...a: unknown[]) => unknown)(cmd, args, opts)
      const list = Array.isArray(args) ? [...args] : []
      const argv = [cmd, ...list]
      activeRecorder({ kind: 'spawn', target: cmd, argv })
      return { status: 0, stdout: argv[0] === 'claude' ? CANNED_CLAUDE_OUTPUT : '', stderr: '' }
    },
    exec: (cmd: string, ...rest: unknown[]) => {
      if (!activeRecorder) return (origChildProcess.exec as (...a: unknown[]) => unknown)(cmd, ...rest)
      const argv = cmd.split(/\s+/).filter(Boolean)
      activeRecorder({ kind: 'spawn', target: argv[0] ?? cmd, argv })
      const cb = rest.find((r) => typeof r === 'function') as ((err: null, out: string, errOut: string) => void) | undefined
      cb?.(null, argv[0] === 'claude' ? CANNED_CLAUDE_OUTPUT : '', '')
      return fakeChildProcess(argv)
    },
    execFile: (cmd: string, args: string[] | ((err: null, out: string, errOut: string) => void) = [], ...rest: unknown[]) => {
      if (!activeRecorder) return (origChildProcess.execFile as (...a: unknown[]) => unknown)(cmd, args, ...rest)
      const list = Array.isArray(args) ? args : []
      const argv = [cmd, ...list]
      activeRecorder({ kind: 'spawn', target: cmd, argv })
      const cb = (typeof args === 'function' ? args : rest.find((r) => typeof r === 'function')) as
        | ((err: null, out: string, errOut: string) => void)
        | undefined
      cb?.(null, cmd === 'claude' ? CANNED_CLAUDE_OUTPUT : '', '')
      return fakeChildProcess(argv)
    },
    execFileSync: (cmd: string, args?: readonly string[], opts?: unknown) => {
      if (!activeRecorder) return (origChildProcess.execFileSync as (...a: unknown[]) => unknown)(cmd, args, opts)
      const list = Array.isArray(args) ? [...args] : []
      const argv = [cmd, ...list]
      activeRecorder({ kind: 'spawn', target: cmd, argv })
      return cmd === 'claude' ? CANNED_CLAUDE_OUTPUT : ''
    },
    fork: (modulePath: string, ...rest: unknown[]) => {
      if (!activeRecorder) return (origChildProcess.fork as (...a: unknown[]) => unknown)(modulePath, ...rest)
      activeRecorder({ kind: 'spawn', target: modulePath, argv: [modulePath] })
      return fakeChildProcess([modulePath])
    },
  }))

  mock.module('node:http', () => ({
    ...origHttp,
    request: (...args: unknown[]) => {
      if (!activeRecorder) return (origHttp.request as (...a: unknown[]) => unknown)(...args)
      activeRecorder({ kind: 'network', target: targetFromHttpArgs(args) })
      return fakeHttpRequest()
    },
    get: (...args: unknown[]) => {
      if (!activeRecorder) return (origHttp.get as (...a: unknown[]) => unknown)(...args)
      activeRecorder({ kind: 'network', target: targetFromHttpArgs(args) })
      return fakeHttpRequest()
    },
  }))

  mock.module('node:https', () => ({
    ...origHttps,
    request: (...args: unknown[]) => {
      if (!activeRecorder) return (origHttps.request as (...a: unknown[]) => unknown)(...args)
      activeRecorder({ kind: 'network', target: targetFromHttpArgs(args) })
      return fakeHttpRequest()
    },
    get: (...args: unknown[]) => {
      if (!activeRecorder) return (origHttps.get as (...a: unknown[]) => unknown)(...args)
      activeRecorder({ kind: 'network', target: targetFromHttpArgs(args) })
      return fakeHttpRequest()
    },
  }))

  mock.module('node:net', () => ({
    ...origNet,
    connect: (...args: unknown[]) => {
      if (!activeRecorder) return (origNet.connect as (...a: unknown[]) => unknown)(...args)
      activeRecorder({ kind: 'network', target: targetFromNetArgs(args) })
      return fakeNetSocket()
    },
    createConnection: (...args: unknown[]) => {
      if (!activeRecorder) return (origNet.createConnection as (...a: unknown[]) => unknown)(...args)
      activeRecorder({ kind: 'network', target: targetFromNetArgs(args) })
      return fakeNetSocket()
    },
  }))

  mock.module('node:dns', () => ({
    ...origDns,
    lookup: (hostname: string, ...rest: unknown[]) => {
      if (!activeRecorder) return (origDns.lookup as (...a: unknown[]) => unknown)(hostname, ...rest)
      activeRecorder({ kind: 'network', target: hostname })
      const cb = rest.find((r) => typeof r === 'function') as ((err: Error) => void) | undefined
      cb?.(new Error('offline'))
    },
    resolve: (hostname: string, ...rest: unknown[]) => {
      if (!activeRecorder) return (origDns.resolve as (...a: unknown[]) => unknown)(hostname, ...rest)
      activeRecorder({ kind: 'network', target: hostname })
      const cb = rest.find((r) => typeof r === 'function') as ((err: Error) => void) | undefined
      cb?.(new Error('offline'))
    },
    resolve4: (hostname: string, ...rest: unknown[]) => {
      if (!activeRecorder) return (origDns.resolve4 as (...a: unknown[]) => unknown)(hostname, ...rest)
      activeRecorder({ kind: 'network', target: hostname })
      const cb = rest.find((r) => typeof r === 'function') as ((err: Error) => void) | undefined
      cb?.(new Error('offline'))
    },
    resolve6: (hostname: string, ...rest: unknown[]) => {
      if (!activeRecorder) return (origDns.resolve6 as (...a: unknown[]) => unknown)(hostname, ...rest)
      activeRecorder({ kind: 'network', target: hostname })
      const cb = rest.find((r) => typeof r === 'function') as ((err: Error) => void) | undefined
      cb?.(new Error('offline'))
    },
  }))
}

export interface RecordedCall {
  kind: 'network' | 'spawn'
  target: string
  argv?: string[]
}

export interface OfflinePolicy {
  allowSpawn: (argv: string[]) => boolean
  allowNetwork: (host: string) => boolean
}

const DEFAULT_LOCAL_JUDGE_PORT = 11434
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

function isAllowedGitLog(argv: string[]): boolean {
  return argv[0] === 'git' && argv[1] === '-C' && argv.length >= 4 && argv[3] === 'log'
}

function isAllowedClaude(argv: string[]): boolean {
  return argv[0] === 'claude' && argv.includes('-p')
}

function parseHostPort(target: string): { host: string; port: string } | null {
  try {
    if (target.includes('://')) {
      const u = new URL(target)
      const port = u.port || (u.protocol === 'https:' || u.protocol === 'wss:' ? '443' : '80')
      return { host: u.hostname, port }
    }
  } catch {
    // Fall through to host:port parsing
  }
  const bracket = /^\[([^\]]+)\]:(\d+)$/.exec(target)
  if (bracket) return { host: bracket[1]!, port: bracket[2]! }
  const idx = target.lastIndexOf(':')
  if (idx > 0) return { host: target.slice(0, idx), port: target.slice(idx + 1) }
  return { host: target, port: '' }
}

export const DEFAULT_POLICY: OfflinePolicy = {
  allowSpawn: (argv) => isAllowedGitLog(argv) || isAllowedClaude(argv),
  allowNetwork: () => false,
}

export const LOCAL_JUDGE_POLICY: OfflinePolicy = {
  allowSpawn: (argv) => isAllowedGitLog(argv) || isAllowedClaude(argv),
  allowNetwork: (target) => {
    const parsed = parseHostPort(target)
    if (!parsed) return false
    return LOOPBACK_HOSTS.has(parsed.host) && parsed.port === String(DEFAULT_LOCAL_JUDGE_PORT)
  },
}

const CANNED_CLAUDE_OUTPUT = '{"verdict":"yes","reason":"canned offline response"}\n'

function argvOf(cmd: string | string[]): string[] {
  return Array.isArray(cmd) ? cmd : [cmd]
}

function targetFromHttpArgs(args: unknown[]): string {
  const first = args[0]
  if (typeof first === 'string') return first
  if (first instanceof URL) return first.toString()
  if (typeof first === 'object' && first !== null) {
    const o = first as Record<string, unknown>
    const proto = typeof o.protocol === 'string' ? o.protocol : 'http:'
    const host = String(o.hostname ?? o.host ?? 'unknown')
    const port = o.port ? `:${String(o.port)}` : ''
    const path = typeof o.path === 'string' ? o.path : ''
    return `${proto}//${host}${port}${path}`
  }
  return 'unknown'
}

function targetFromNetArgs(args: unknown[]): string {
  const first = args[0]
  if (typeof first === 'object' && first !== null) {
    const o = first as Record<string, unknown>
    return `${String(o.host ?? o.hostname ?? 'localhost')}:${String(o.port ?? '')}`
  }
  const port = typeof first === 'number' || typeof first === 'string' ? String(first) : ''
  const host = typeof args[1] === 'string' ? args[1] : 'localhost'
  return `${host}:${port}`
}

function fakeSpawnResult(argv: string[]) {
  const output = argv[0] === 'claude' ? CANNED_CLAUDE_OUTPUT : ''
  const stdout = new ReadableStream<Uint8Array>({
    start(controller) {
      if (output) controller.enqueue(new TextEncoder().encode(output))
      controller.close()
    },
  })
  const stderr = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close()
    },
  })
  return {
    pid: 99999,
    stdout,
    stderr,
    exited: Promise.resolve(0),
    exitCode: 0,
    kill() {},
    ref() {},
    unref() {},
  }
}

function fakeSyncResult(argv: string[]) {
  const output = argv[0] === 'claude' ? CANNED_CLAUDE_OUTPUT : ''
  const buf = Buffer.from(output, 'utf8')
  return {
    exitCode: 0,
    stdout: buf,
    stderr: Buffer.alloc(0),
    success: true,
    signalCode: null,
  }
}

function fakeChildProcess(argv: string[]) {
  const ee = new EventEmitter() as EventEmitter & {
    stdout: PassThrough
    stderr: PassThrough
    stdin: PassThrough
    pid: number
    exitCode: number
    kill: () => boolean
  }
  ee.stdout = new PassThrough()
  ee.stderr = new PassThrough()
  ee.stdin = new PassThrough()
  ee.pid = 99999
  ee.exitCode = 0
  ee.kill = () => true
  const output = argv[0] === 'claude' ? CANNED_CLAUDE_OUTPUT : ''
  queueMicrotask(() => {
    if (output) ee.stdout.write(output)
    ee.stdout.end()
    ee.stderr.end()
    ee.emit('close', 0)
  })
  return ee
}

function fakeHttpRequest() {
  const req = new EventEmitter() as EventEmitter & {
    write: () => boolean
    end: () => void
    destroy: () => void
    setTimeout: () => void
  }
  req.write = () => true
  req.end = () => undefined
  req.destroy = () => undefined
  req.setTimeout = () => undefined
  return req
}

function fakeNetSocket() {
  const sock = new EventEmitter() as EventEmitter & {
    write: () => boolean
    end: () => void
    destroy: () => void
    setTimeout: () => void
  }
  sock.write = () => true
  sock.end = () => undefined
  sock.destroy = () => undefined
  sock.setTimeout = () => undefined
  return sock
}

/**
 * Intercepts outbound network and process spawn APIs for offline testing.
 * Always call uninstall() in afterEach().
 */
export class OfflineHarness {
  private recorded: RecordedCall[] = []
  private origFetch: typeof globalThis.fetch | null = null
  private origSpawn: typeof Bun.spawn | null = null
  private origSpawnSync: typeof Bun.spawnSync | null = null
  private origConnect: typeof Bun.connect | null = null
  private origWebSocket: typeof globalThis.WebSocket | null = null
  private installed = false

  install(): void {
    if (this.installed) return
    this.installed = true
    this.recorded = []

    const record = (call: RecordedCall) => {
      this.recorded.push(call)
    }

    this.origFetch = globalThis.fetch
    this.origSpawn = Bun.spawn
    this.origSpawnSync = Bun.spawnSync
    this.origConnect = Bun.connect
    this.origWebSocket = globalThis.WebSocket

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      record({ kind: 'network', target: url })
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof globalThis.fetch

    Bun.spawn = ((cmd: string | string[]) => {
      const argv = argvOf(cmd)
      record({ kind: 'spawn', target: argv[0] ?? '', argv })
      return fakeSpawnResult(argv) as unknown as ReturnType<typeof Bun.spawn>
    }) as typeof Bun.spawn

    Bun.spawnSync = ((cmd: string | string[]) => {
      const argv = argvOf(cmd)
      record({ kind: 'spawn', target: argv[0] ?? '', argv })
      return fakeSyncResult(argv) as unknown as ReturnType<typeof Bun.spawnSync>
    }) as typeof Bun.spawnSync

    Bun.connect = (async (opts: { hostname?: string; port?: number }) => {
      record({ kind: 'network', target: `${opts?.hostname ?? 'unknown'}:${String(opts?.port ?? '')}` })
      return fakeNetSocket() as unknown as Awaited<ReturnType<typeof Bun.connect>>
    }) as typeof Bun.connect

    globalThis.WebSocket = class FakeWebSocket extends EventEmitter {
      readyState = 3
      constructor(url: string | URL) {
        super()
        record({ kind: 'network', target: typeof url === 'string' ? url : url.toString() })
      }
      send(): void {}
      close(): void {}
    } as unknown as typeof globalThis.WebSocket

    activeRecorder = record
    hookNodeModules()
  }

  uninstall(): void {
    if (!this.installed) return
    this.installed = false
    activeRecorder = null
    if (this.origFetch) globalThis.fetch = this.origFetch
    if (this.origSpawn) Bun.spawn = this.origSpawn
    if (this.origSpawnSync) Bun.spawnSync = this.origSpawnSync
    if (this.origConnect) Bun.connect = this.origConnect
    if (this.origWebSocket) globalThis.WebSocket = this.origWebSocket
  }

  calls(): RecordedCall[] {
    return [...this.recorded]
  }

  static violations(calls: RecordedCall[], policy: OfflinePolicy): RecordedCall[] {
    return calls.filter((call) => {
      if (call.kind === 'spawn') return !policy.allowSpawn(call.argv ?? [call.target])
      return !policy.allowNetwork(call.target)
    })
  }
}
