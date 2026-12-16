export const WELCOME =
  'Tracemill now records your Claude Code sessions (prompts cut to 200 characters, kept on this machine). /process-view opens the graph; it needs bun.'

/** What the note needs from the engine; register.tsx builds it from `$` calls. */
export interface NoteHost {
  read(path: string): Promise<unknown>
  write(path: string, data: string): Promise<unknown>
  toast(text: string): unknown
}

/** Tells a new user, once, that recording is on and how to see it. */
export class WelcomeNote {
  constructor(private readonly host: NoteHost, private readonly marker: string) {}

  async showOnce(): Promise<void> {
    try {
      await this.host.read(this.marker)
      return
    } catch {
      // no marker yet: this is the first session
    }
    // saved first: if it cannot be saved, stay quiet instead of greeting every session
    await this.host.write(this.marker, '{"welcomed":true}')
    this.host.toast(WELCOME)
  }
}
