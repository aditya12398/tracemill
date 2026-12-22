import { spawn } from 'node:child_process'

import type { ProcessOptions, ProcessResult, ProcessRunner } from './process-runner'

const KILL_AFTER_MS = 3000
/** how long output may still arrive after the command itself ended */
const DRAIN_MS = 1000
const KEEP_BYTES = 2 * 1024 * 1024

/** runs a command in its own process group with closed standard input; a timeout signals that group only */
export class BunProcessRunner implements ProcessRunner {
  run(argv: string[], o: ProcessOptions): Promise<ProcessResult> {
    return new Promise((resolve, reject) => {
      const started = Date.now()
      const child = spawn(argv[0], argv.slice(1), { cwd: o.cwd, env: o.env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] })
      const chunks: Buffer[] = []
      let size = 0
      let timedOut = false
      let cut = false
      let done = false
      let killTimer: NodeJS.Timeout | undefined

      const signal = (s: NodeJS.Signals): void => {
        if (child.pid === undefined) return
        try {
          process.kill(-child.pid, s)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e
        }
      }

      const finish = (code: number | null): void => {
        if (done) return
        done = true
        clearTimeout(timer)
        if (killTimer) clearTimeout(killTimer)
        resolve({ code, timedOut, stdout: Buffer.concat(chunks).toString('utf8'), durationMs: Date.now() - started, cut })
      }

      const timer = setTimeout(() => {
        timedOut = true
        signal('SIGTERM')
        killTimer = setTimeout(() => signal('SIGKILL'), KILL_AFTER_MS)
      }, o.timeoutMs)

      child.stdout.on('data', (c: Buffer) => {
        chunks.push(c)
        size += c.length
        while (size > KEEP_BYTES) {
          const excess = size - KEEP_BYTES
          cut = true
          if (chunks[0].length <= excess) {
            size -= chunks[0].length
            chunks.shift()
          } else {
            chunks[0] = chunks[0].subarray(excess)
            size = KEEP_BYTES
          }
        }
      })
      // what the command left running in its group would go on using the machine, and keep its output open
      child.on('exit', (code) => {
        signal('SIGKILL')
        // a helper that moved to its own session is out of reach, and may hold the output open for ever
        setTimeout(() => {
          // what was still to be read is lost
          if (!done) cut = true
          child.stdout.destroy()
          finish(code)
        }, DRAIN_MS).unref()
      })
      child.on('error', (e) => {
        clearTimeout(timer)
        if (killTimer) clearTimeout(killTimer)
        reject(e)
      })
      child.on('close', finish)
    })
  }
}
