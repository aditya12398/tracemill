import { expect, test } from 'bun:test'

import { FILES_STYLE } from './files-style'

test('a long file path wraps in the list and in the heading of its detail', () => {
  for (const name of ['.tm-files-path', '.tm-files-detail-h']) {
    const rule = FILES_STYLE.split('\n').find((l) => l.startsWith(`${name} {`))
    expect(rule).toContain('overflow-wrap: anywhere')
  }
})
