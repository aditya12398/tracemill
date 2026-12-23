import { describe, expect, test } from 'bun:test'

import { DemoCommand } from './demo-command'
import type { CliEnv } from '../commands/cli-env'

function env(files: Record<string, string>, out: string[]): CliEnv {
  return {
    pipelineDir: '/p', eventsRoot: '/p/events', now: () => 0, err: () => {}, out: (s) => out.push(s),
    files: { read: async (p: string) => files[p] ?? null, write: async (p: string, d: string) => void (files[p] = d) } as any,
  }
}

describe('demo command', () => {
  test('writes the demo page under the viewer folder and says where', async () => {
    const files: Record<string, string> = {}
    const out: string[] = []
    expect(await DemoCommand.run([], env(files, out))).toBe(0)
    expect(files['/p/viewer/demo-shop.html']).toContain('demo-shop')
    expect(out[0]).toBe('wrote /p/viewer/demo-shop.html')
  })

  test('writes the report beside the page', async () => {
    const files: Record<string, string> = {}
    await DemoCommand.run(['--out', '/x/d.html'], env(files, []))
    expect(files['/x/d.md']).toStartWith('# Process report: demo-shop')
  })

  test('takes --out', async () => {
    const files: Record<string, string> = {}
    await DemoCommand.run(['--out', '/x/d.html'], env(files, []))
    expect(Object.keys(files)).toContain('/x/d.html')
  })

  test('with no hand-check on file, no score area claims to be checked by hand', async () => {
    const files: Record<string, string> = {}
    await DemoCommand.run(['--out', '/x/d.html'], env(files, []))
    const json = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(files['/x/d.html']!)![1]!
    const axes = (JSON.parse(json) as { score: { axes: { axis: string; trust: string }[] } }).score.axes
    expect(axes.filter((a) => a.trust === 'checked').map((a) => a.axis)).toEqual([])
  })
})
