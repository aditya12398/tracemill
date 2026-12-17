import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'

import { ViewerBuilder } from './viewer-builder'
import { DEFAULT_CONFIG } from '../../hooks/process/config'

describe('the page policy', () => {
  test('loads nothing from anywhere and runs only the script built into the page', async () => {
    const html = await new ViewerBuilder().build({ caseName: 'x', events: [], config: DEFAULT_CONFIG, dismissed: [], generatedAt: 0, maxEvents: 10 })
    const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html)?.[1] ?? ''
    const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'))
    expect(policy).toContain("default-src 'none'")
    expect(policy).toContain(`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'`)
    expect(policy).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/)
    expect(policy).toContain("form-action 'none'")
    expect(policy).toContain("base-uri 'none'")
  })
})
