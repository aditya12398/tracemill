/** prompts a program sent, not the person: background notices, messages from other sessions, a summary after compaction */
export class MachineText {
  private static readonly REMINDERS = /^(?:\s*<system-reminder>[\s\S]*?(?:<\/system-reminder>|$))+/i
  private static readonly STARTS = /^(?:\[SYSTEM NOTIFICATION|<task-notification>|<(?:agent|cross-session|teammate)-message|Another Claude session sent|This session is being continued from|\[Request interrupted|<local-command-)/i

  /** true when nothing in the text is the person's own */
  static is(text: string): boolean {
    const own = text.replace(MachineText.REMINDERS, '').trim()
    return own === '' ? text.trim() !== '' : MachineText.STARTS.test(own)
  }
}
