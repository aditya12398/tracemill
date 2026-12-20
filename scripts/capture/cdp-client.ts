interface PendingCall {
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface CdpMessage {
  id?: number
  method?: string
  params?: unknown
  result?: unknown
  error?: { code?: number; message?: string }
  sessionId?: string
}

export type CdpEventHandler = (params: unknown, sessionId?: string) => void

export class CdpClient {
  private nextId = 1
  private readonly pending = new Map<number, PendingCall>()
  private readonly listeners = new Map<string, Set<CdpEventHandler>>()
  private closed = false

  private constructor(
    private readonly ws: WebSocket,
    private readonly defaultTimeoutMs: number,
  ) {
    ws.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : String(event.data)
      this.handleMessage(raw)
    })
    ws.addEventListener('close', () => {
      this.closed = true
      this.rejectAll(new Error('CDP WebSocket closed'))
    })
    ws.addEventListener('error', () => {
      if (!this.closed) {
        this.rejectAll(new Error('CDP WebSocket error'))
      }
    })
  }

  static connect(wsUrl: string, timeoutMs = 30_000): Promise<CdpClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl)
      const onOpen = (): void => {
        ws.removeEventListener('error', onError)
        resolve(new CdpClient(ws, timeoutMs))
      }
      const onError = (): void => {
        ws.removeEventListener('open', onOpen)
        reject(new Error(`failed to connect to CDP at ${wsUrl}`))
      }
      ws.addEventListener('open', onOpen, { once: true })
      ws.addEventListener('error', onError, { once: true })
    })
  }

  send<T = unknown>(method: string, params?: object, sessionId?: string, timeoutMs?: number): Promise<T> {
    if (this.closed) {
      return Promise.reject(new Error(`CDP closed before sending ${method}`))
    }
    const id = this.nextId++
    const limit = timeoutMs ?? this.defaultTimeoutMs
    const payload: Record<string, unknown> = { id, method }
    if (params !== undefined) payload.params = params
    if (sessionId !== undefined) payload.sessionId = sessionId

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP timeout after ${limit}ms for ${method}`))
      }, limit)
      if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
        timer.unref()
      }
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      })
      this.ws.send(JSON.stringify(payload))
    })
  }

  on(event: string, handler: CdpEventHandler): void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(handler)
  }

  off(event: string, handler: CdpEventHandler): void {
    this.listeners.get(event)?.delete(handler)
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.rejectAll(new Error('CDP client closed'))
    try {
      this.ws.close()
    } catch {
      /* ignore close error */
    }
  }

  private handleMessage(raw: string): void {
    let msg: CdpMessage
    try {
      msg = JSON.parse(raw) as CdpMessage
    } catch {
      return
    }

    if (typeof msg.id === 'number') {
      const entry = this.pending.get(msg.id)
      if (!entry) return
      this.pending.delete(msg.id)
      clearTimeout(entry.timer)
      if (msg.error) {
        entry.reject(new Error(`CDP error ${msg.error.code ?? ''}: ${msg.error.message ?? 'unknown'}`))
      } else {
        entry.resolve(msg.result)
      }
      return
    }

    if (msg.method) {
      const handlers = this.listeners.get(msg.method)
      if (!handlers) return
      for (const h of handlers) {
        h(msg.params, msg.sessionId)
      }
    }
  }

  private rejectAll(err: Error): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.reject(err)
      this.pending.delete(id)
    }
  }
}
