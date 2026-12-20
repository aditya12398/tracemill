import type { StatusLineHost } from './status-line-host'

/** test helper: an in-memory host with a controllable clock and files */
export class FakeStatusHost implements StatusLineHost {
  time = 1_000_000
  files = new Map<string, string>()
  session = 'sess1'
  folder = 'app'
  recording = true
  readDelayMs = 0
  readThrows = false
  readCalls = 0
  readonly fs = {
    read: async (path: string, options?: { offset?: number; length?: number }): Promise<unknown> => {
      this.readCalls++
      if (this.readDelayMs > 0) await new Promise((r) => setTimeout(r, this.readDelayMs))
      if (this.readThrows) throw new Error('read failed')
      const text = this.files.get(path)
      if (text === undefined) throw new Error('missing')
      const bytes = Buffer.from(text)
      const offset = options?.offset ?? 0
      return bytes.subarray(offset, options?.length === undefined ? undefined : offset + options.length).toString()
    },
    stat: async (path: string): Promise<{ size: number }> => {
      const text = this.files.get(path)
      if (text === undefined) throw new Error('missing')
      return { size: Buffer.byteLength(text) }
    },
  }
  async now(): Promise<number> { return this.time }
  async home(): Promise<string> { return '/home/u' }
  sessionId(): string { return this.session }
  caseFolder(): string { return this.folder }
  isRecording(): boolean { return this.recording }
}
