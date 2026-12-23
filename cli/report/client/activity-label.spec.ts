import { describe, expect, test } from 'bun:test'
import { ActivityLabel } from './activity-label'

describe('ActivityLabel: an activity key ("group/step") in plain words', () => {
  test('a step that only repeats the tool name is dropped', () => {
    expect(ActivityLabel.plain('Read code/Read')).toBe('Read code')
    expect(ActivityLabel.plain('Research/WebSearch')).toBe('Research')
  })

  test('fixed event kinds read as what happened, not as event names', () => {
    expect(ActivityLabel.plain('Spawn agent/spawn')).toBe('Starting a helper agent')
    expect(ActivityLabel.plain('Agent return/return')).toBe('Helper agent reporting back')
    expect(ActivityLabel.plain('Stage move/stage move')).toBe('Between stages (not work)')
    expect(ActivityLabel.plain('Ask user/decision')).toBe('Asked you')
    expect(ActivityLabel.plain('Friction/friction')).toBe('Blocked, failed or retried call')
    expect(ActivityLabel.plain('Context loss/context loss')).toBe('Conversation reset (compacted, handed off or restarted)')
    // the same name as the cost legend and headline use
    expect(ActivityLabel.plain('Think/think')).toBe('Agent thinking')
  })

  test('a step that adds detail stays, after a colon', () => {
    expect(ActivityLabel.plain('Run tests/pytest')).toBe('Run tests: pytest')
    expect(ActivityLabel.plain('Edit code/source file')).toBe('Edit code: source file')
    expect(ActivityLabel.plain('Git/push')).toBe('Git: push')
  })

  test('a step equal to its group, or no step, shows the group once', () => {
    expect(ActivityLabel.plain('Commit/commit')).toBe('Commit')
    expect(ActivityLabel.plain('Other')).toBe('Other')
  })
})
