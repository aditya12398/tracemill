import type { ProcessEvent } from '../event'

export type Tag = 'correction' | 'approval' | 'new_request' | 'failed' | 'tool_error' | 'blocked' | 'commit' | 'decision' | 'agent' | 'context_loss'

/** the tags a reader can pick, in the order they are offered */
export const TAGS: [Tag, string][] = [
  ['correction', 'Corrections'], ['approval', 'Approvals'], ['new_request', 'New requests'],
  ['failed', 'Failures'], ['tool_error', 'Tool errors'], ['blocked', 'Blocked'],
  ['commit', 'Commits'], ['decision', 'Decisions'], ['agent', 'Agents'], ['context_loss', 'Context loss'],
]

/** What an event says about its task, and which tasks say it. */
export class TaskTags {
  static key(e: ProcessEvent): string {
    return `${e.session_id}/${e.task_id}`
  }

  static of(e: ProcessEvent): Tag[] {
    const tags: Tag[] = []
    if (e.event_type === 'user_prompt' && e.prompt_tag) tags.push(e.prompt_tag)
    if (e.outcome.status === 'fail') tags.push('failed')
    if (e.friction_kind === 'tool_error') tags.push('tool_error')
    if (e.friction_kind === 'permission_denial' || e.friction_kind === 'hook_block') tags.push('blocked')
    if (e.event_type === 'commit') tags.push('commit')
    if (e.event_type === 'decision') tags.push('decision')
    if (e.event_type === 'agent_spawn') tags.push('agent')
    if (e.event_type === 'context_loss') tags.push('context_loss')
    return tags
  }

  /** the keys of the tasks that carry any of `tags` */
  static tasks(events: ProcessEvent[], tags: string[]): Set<string> {
    return new Set(events.filter((e) => TaskTags.of(e).some((t) => tags.includes(t))).map(TaskTags.key))
  }

  /** how many tasks carry each tag */
  static counts(events: ProcessEvent[]): Record<Tag, number> {
    const seen = new Map<Tag, Set<string>>(TAGS.map(([t]) => [t, new Set<string>()]))
    for (const e of events) for (const t of TaskTags.of(e)) seen.get(t)!.add(TaskTags.key(e))
    return Object.fromEntries([...seen].map(([t, s]) => [t, s.size])) as Record<Tag, number>
  }
}
