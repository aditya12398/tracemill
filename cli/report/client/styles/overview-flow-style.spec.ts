import { expect, test } from 'bun:test'

import { OVERVIEW_FLOW_STYLE } from './overview-flow-style'

test('the Must fix row in use sits above the rows after it, so its hover line is not covered', () => {
  // the entrance animation keeps each row in its own layer, where a later row paints over an earlier row's tip
  expect(OVERVIEW_FLOW_STYLE).toContain('.tm-otp-row:hover, .tm-otp-row:focus-within { position: relative; z-index: 1; }')
})
