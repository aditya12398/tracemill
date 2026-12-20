/** what the status line needs from the plugin host; nothing else is reachable from it */
export interface StatusLineHost {
  now(): Promise<number>
  home(): Promise<string>
  fs: { read(path: string, options?: { offset?: number; length?: number }): Promise<unknown>; stat(path: string): Promise<{ size: number }> }
  sessionId(): string // '' until known
  caseFolder(): string // already sanitised; '' until a project is known
  isRecording(): boolean // the recorder started and is writing
}
