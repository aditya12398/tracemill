import type { ReadEvent } from '../event'

export interface CallResult { isError: boolean; text: string; ts: number }

/** What a reader asks for the signals only the hooks could see. */
export interface SignalNotes {
  forCall(toolUseId: string, result: CallResult | null): Partial<ReadEvent> | undefined
  forSessionStart(): Partial<ReadEvent> | undefined
}
