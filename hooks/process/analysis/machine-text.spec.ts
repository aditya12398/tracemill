import { expect, test } from 'bun:test'

import { MachineText } from './machine-text'

test('notices, messages from sessions and summaries are machine text', () => {
  for (const t of [
    '[SYSTEM NOTIFICATION - NOT USER INPUT] a task failed', '<task-notification> <status>failed</status>', 'Another Claude session sent a message: fix it',
    'This session is being continued from a previous conversation', '<system-reminder>be brief</system-reminder>', '<system-reminder>cut off in the mid',
    '<system-reminder>a</system-reminder> <task-notification>', '[Request interrupted by user]',
  ]) expect(MachineText.is(t), t).toBe(true)
})

test('what a person wrote is not, also after a reminder', () => {
  for (const t of ['fix the bug', '', 'why did I get a task-notification?', '<system-reminder>a</system-reminder> fix the bug', '<div> is broken']) expect(MachineText.is(t), t).toBe(false)
})
