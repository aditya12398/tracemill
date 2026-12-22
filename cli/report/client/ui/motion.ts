/** Small motion helper: honours reduced motion, drives stepped reveals, starts on first view. */
export class Motion {
  static reduced(): boolean {
    const mm = (globalThis as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia
    if (typeof mm !== 'function') return false
    return mm('(prefers-reduced-motion: reduce)').matches === true
  }

  /** Calls onStep(0..steps-1) in order, spread over durationMs. Returns a cancel function. */
  static run(steps: number, durationMs: number, onStep: (i: number) => void): () => void {
    if (steps <= 0) return () => {}
    if (Motion.reduced()) {
      onStep(steps - 1)
      return () => {}
    }
    const g = globalThis as {
      requestAnimationFrame?: (cb: (ts: number) => void) => number
      cancelAnimationFrame?: (id: number) => void
    }
    let cancelled = false
    let next = 0
    let start: number | null = null
    let handle: unknown = null
    const frame = (ts: number): void => {
      if (cancelled) return
      if (start === null) start = ts
      const elapsed = ts - start
      const upTo = durationMs <= 0 ? steps : Math.min(steps, Math.floor((elapsed / durationMs) * steps) + 1)
      while (next < upTo && !cancelled) onStep(next++)
      if (!cancelled && next < steps) schedule()
    }
    const schedule = (): void => {
      if (typeof g.requestAnimationFrame === 'function') handle = g.requestAnimationFrame(frame)
      else handle = setTimeout(() => frame(Date.now()), 16)
    }
    schedule()
    return () => {
      cancelled = true
      if (typeof g.requestAnimationFrame === 'function' && typeof g.cancelAnimationFrame === 'function') g.cancelAnimationFrame(handle as number)
      else clearTimeout(handle as ReturnType<typeof setTimeout>)
    }
  }

  /** Runs start once, when el first scrolls into view; immediately if IntersectionObserver is missing. */
  static onVisible(el: Element, start: () => void): void {
    const IO = (globalThis as { IntersectionObserver?: new (cb: (e: Array<{ isIntersecting: boolean }>) => void) => { observe(e: Element): void; disconnect(): void } }).IntersectionObserver
    if (typeof IO !== 'function') {
      start()
      return
    }
    let done = false
    const io: { observe(e: Element): void; disconnect(): void } = new IO((entries) => {
      if (done || !entries.some((e) => e.isIntersecting)) return
      done = true
      io.disconnect()
      start()
    })
    io.observe(el)
  }
}
