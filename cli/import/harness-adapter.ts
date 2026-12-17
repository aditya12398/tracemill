import type { ReadEvent } from '../../hooks/process/event'

export interface Adapted { sessions: Map<string, ReadEvent[]>; lines: number; skipped: number }
export interface HarnessAdapter { read(text: string): Adapted }
