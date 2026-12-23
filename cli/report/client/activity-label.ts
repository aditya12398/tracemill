/** Fixed event kinds, by their activity group, in words a person uses (friction covers hook blocks, refused permissions, tool errors and retries). */
const FIXED: Record<string, string> = {
  Think: 'Agent thinking',
  'Spawn agent': 'Starting a helper agent',
  'Agent return': 'Helper agent reporting back',
  'Stage move': 'Between stages (not work)',
  'Ask user': 'Asked you',
  Friction: 'Blocked, failed or retried call',
  'Context loss': 'Conversation reset (compacted, handed off or restarted)',
}

/** A bare tool name such as Read, Grep or WebSearch: as a step it only repeats what the group says. */
const TOOL_NAME = /^[A-Z][A-Za-z]+$/

/** An activity key ("group/step", as the report data stores it) as a plain label for people. Display only: the stored groups stay as they are. */
export class ActivityLabel {
  static plain(name: string): string {
    const slash = name.indexOf('/')
    const group = slash < 0 ? name : name.slice(0, slash)
    const step = slash < 0 ? '' : name.slice(slash + 1)
    const fixed = FIXED[group]
    if (fixed !== undefined) return fixed
    if (step === '' || step.toLowerCase() === group.toLowerCase() || TOOL_NAME.test(step)) return group
    return `${group}: ${step}`
  }
}
