const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const THOUSAND = 1000
const MILLION = 1000000
const ABBREVIATE_FROM = 10000
const EVENT_NAMES: Record<string, string> = {
  user_prompt: 'Prompt',
  tool_call: 'Tool call',
  model_turn: 'Model turn',
  context_loss: 'Context loss',
  decision: 'Decision',
  friction: 'Friction',
  commit: 'Commit',
  stage_move: 'Stage move',
}

/** how numbers and names read on the board: "1h 54m", "406k", "405,553", "Context loss → Prompt" */
export class Format {
  /** under a minute: "58s"; under an hour: "41m 0s"; longer: "10h 25m" */
  /** "11 Dec 09:05", in UTC: the date and time every report time is written with */
  static dayTime(ts: number): string {
    const d = new Date(ts)
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.toISOString().slice(11, 16)}`
  }

  static duration(ms: number): string {
    if (ms < SECOND) return `${Math.round(ms)}ms`
    if (ms < MINUTE) return `${Math.round(ms / SECOND)}s`
    if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m ${Math.floor((ms % MINUTE) / SECOND)}s`
    return `${Math.floor(ms / HOUR)}h ${Math.floor((ms % HOUR) / MINUTE)}m`
  }

  /** below 10k: thousands separators; 10k to a million: "406k"; a million and over: "1.0M" */
  static count(n: number): string {
    if (n >= MILLION) return `${(n / MILLION).toFixed(1)}M`
    if (n >= ABBREVIATE_FROM) return `${Math.round(n / THOUSAND)}k`
    return Format.thousands(n)
  }

  /** every digit, with thousands separators: "405,553" */
  static thousands(n: number): string {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  }

  static tokens(n: number): string {
    return `${Format.count(n)} tokens`
  }

  /** an event type or activity step as a name: "user_prompt" → "Prompt", "run_command" → "Run command" */
  static step(name: string): string {
    if (Object.hasOwn(EVENT_NAMES, name)) return EVENT_NAMES[name]
    const words = name.replace(/_+/g, ' ').trim()
    return words.charAt(0).toUpperCase() + words.slice(1)
  }

  /** "context_loss -> user_prompt" → "Context loss → Prompt" */
  static flagLabel(label: string): string {
    return label.split(' -> ').map((part) => Format.step(part)).join(' → ')
  }
}
