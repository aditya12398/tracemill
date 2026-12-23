import type { ProcessEvent } from '../../../hooks/process/event'

/** "Session 1", "Session 2", ... in the order sessions first appear: the one numbering Tasks and Findings share. */
export class SessionLabels {
  static of(events: ProcessEvent[], word: (n: number) => string = (n) => `Session ${n}`): Map<string, string> {
    const order = new Map<string, number>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      if (!order.has(e.session_id)) order.set(e.session_id, order.size + 1)
    }
    return new Map([...order].map(([id, n]) => [id, word(n)]))
  }
}
