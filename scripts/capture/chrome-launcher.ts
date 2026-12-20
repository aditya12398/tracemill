import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface ChromeSession {
  wsUrl: string
  browserVersion: string
  port: number
  pid: number
  stop(): Promise<void>
}

export class ChromeNotFoundError extends Error {
  constructor() {
    super('Chrome not found; install google-chrome or chromium')
    this.name = 'ChromeNotFoundError'
  }
}

const CANDIDATES = ['google-chrome', 'chromium', 'chrome']

const BASE_FLAGS = [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--font-render-hinting=none',
  '--disable-lcd-text',
  '--disable-features=Translate',
  '--no-first-run',
  '--no-default-browser-check',
  '--window-size=1440,900',
  '--remote-allow-origins=*',
]

export class ChromeLauncher {
  static findChrome(): string | null {
    for (const bin of CANDIDATES) {
      const found = Bun.which(bin)
      if (found) return found
    }
    return null
  }

  static async simpleScreenshot(htmlPath: string, outPng: string, route = ''): Promise<void> {
    const chrome = ChromeLauncher.findChrome()
    if (!chrome) throw new ChromeNotFoundError()
    const userDataDir = mkdtempSync(join(tmpdir(), 'tm-chrome-simple-'))
    const url = `file://${htmlPath}${route}`
    try {
      const proc = Bun.spawn([
        chrome,
        ...BASE_FLAGS,
        `--user-data-dir=${userDataDir}`,
        `--screenshot=${outPng}`,
        url,
      ], { stdout: 'ignore', stderr: 'pipe' })
      const exitCode = await proc.exited
      if (exitCode !== 0) {
        const errText = await new Response(proc.stderr).text()
        throw new Error(`chrome --screenshot exited ${exitCode}: ${errText.trim()}`)
      }
    } finally {
      try {
        rmSync(userDataDir, { recursive: true, force: true })
      } catch {
        /* best effort cleanup */
      }
    }
  }

  async start(): Promise<ChromeSession> {
    const chrome = ChromeLauncher.findChrome()
    if (!chrome) throw new ChromeNotFoundError()

    const port = await ChromeLauncher.freePort()
    const userDataDir = mkdtempSync(join(tmpdir(), 'tm-chrome-'))
    const proc = Bun.spawn([
      chrome,
      ...BASE_FLAGS,
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ], { stdout: 'ignore', stderr: 'pipe' })

    const stop = async (): Promise<void> => {
      try {
        proc.kill()
        await proc.exited
      } catch {
        /* already exited */
      }
      try {
        rmSync(userDataDir, { recursive: true, force: true })
      } catch {
        /* best effort cleanup */
      }
    }

    const versionUrl = `http://127.0.0.1:${port}/json/version`
    const deadline = Date.now() + 15_000
    let lastError = ''
    while (Date.now() < deadline) {
      try {
        const res = await fetch(versionUrl)
        if (res.ok) {
          const data = await res.json() as { webSocketDebuggerUrl?: string; Browser?: string }
          if (data.webSocketDebuggerUrl) {
            return {
              wsUrl: data.webSocketDebuggerUrl,
              browserVersion: data.Browser ?? 'unknown',
              port,
              pid: proc.pid,
              stop,
            }
          }
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err)
      }
      await Bun.sleep(100)
    }

    await stop()
    throw new Error(`Chrome failed to expose DevTools on port ${port}: ${lastError}`)
  }

  private static freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = createServer()
      server.unref()
      server.on('error', reject)
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        if (!addr || typeof addr === 'string') {
          server.close(() => reject(new Error('could not determine free port')))
          return
        }
        const port = addr.port
        server.close(() => resolve(port))
      })
    })
  }
}
