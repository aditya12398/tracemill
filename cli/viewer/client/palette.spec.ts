import { expect, test } from 'bun:test'

import { STYLE } from './style'

const rule = (selector: string): string => STYLE.split('\n').find((l) => l.startsWith(`${selector} {`)) ?? ''

// Penpot board 13
test('the time by stage is drawn in ecru, not in the accent', () => {
  expect(rule('.stage-bar')).toContain('background: var(--node-outline)')
})

test('the foot of the session list wraps between its parts, never inside its totals', () => {
  expect(rule('.sessions-footer')).toContain('flex-wrap: wrap')
  expect(rule('.sessions-picked')).toContain('white-space: nowrap')
})
