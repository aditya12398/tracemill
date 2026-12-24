/** What a session is called on screen: its name, or `Session ` and the start of its id when it has none. */
export class SessionName {
  /** as the timeline of the viewer shows it */
  private static readonly SHORT = 8

  /** a label for each session of one list; two unnamed ones that begin the same show as much of the id as tells them apart */
  static of(ids: Iterable<string>, names: Record<string, string> = {}): Map<string, string> {
    const all = [...new Set(ids)]
    const unnamed = all.filter((id) => !names[id])
    return new Map(all.map((id) => [id, names[id] || `Session ${SessionName.short(id, unnamed)}`]))
  }

  private static short(id: string, among: string[]): string {
    const others = among.filter((o) => o !== id)
    let length = SessionName.SHORT
    while (length < id.length && others.some((o) => o.startsWith(id.slice(0, length)))) length++
    return id.slice(0, length)
  }
}
