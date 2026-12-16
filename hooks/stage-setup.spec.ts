import { describe, expect, test } from 'bun:test'

import { StageSetup, type SetupHost } from './stage-setup'

const HOME = '/home/u'
const CONFIG = `${HOME}/.claude/pipeline/process-config.json`
const REPLY = JSON.stringify({ trackerFile: 'PLAN.md', stagePrefix: 'Phase:', stageNames: ['Design', 'Code'], commands: [{ name: '/code-review', stage: 'Review' }] })
const DOCS = { '/work/app/CLAUDE.md': 'We track phases in PLAN.md', [`${HOME}/.claude/skills/review/SKILL.md`]: 'review skill' }

function world(files: Record<string, string>, over: Partial<SetupHost> = {}) {
  const asked: string[] = []
  const prompts: string[] = []
  const toasts: string[] = []
  const host: SetupHost = {
    read: async (path) => {
      if (!(path in files)) throw new Error('missing')
      return files[path]
    },
    write: async (path, data) => { files[path] = data },
    list: async (dir) => [...new Set(Object.keys(files).filter((p) => p.startsWith(`${dir}/`)).map((p) => p.slice(dir.length + 1).split('/')[0]!))],
    ask: async (question) => { asked.push(question); return 'Yes' },
    complete: async (prompt) => { prompts.push(prompt); return REPLY },
    toast: (text) => { toasts.push(text) },
    ...over,
  }
  const run = () => new StageSetup(host, HOME, '/work/app').run()
  const saved = () => JSON.parse(files[CONFIG] ?? 'null')
  return { run, saved, asked, prompts, toasts, files }
}

describe('StageSetup', () => {
  test('yes: the instruction files are read and the result is saved, once', async () => {
    const w = world({ ...DOCS })
    await w.run()
    await w.run()
    expect(w.asked.length).toBe(1)
    expect(w.asked[0]).toContain('only once')
    expect(w.prompts.length).toBe(1)
    expect(w.prompts[0]).toContain('We track phases in PLAN.md')
    expect(w.prompts[0]).toContain('review skill')
    expect(w.saved().stages).toEqual({ detect: 'done', tracker: { file: 'PLAN.md', prefix: 'Phase:', names: ['Design', 'Code'] }, commands: { 'code-review': 'Review' } })
    expect(w.toasts[0]).toContain('PLAN.md')
  })

  test('no, or a dismissed question: stages are inferred and nothing is sent', async () => {
    for (const ask of [async () => 'No, infer from actions', async () => { throw new Error('dismissed') }]) {
      const w = world({ ...DOCS }, { ask })
      await w.run()
      expect(w.prompts.length).toBe(0)
      expect(w.saved().stages).toEqual({ detect: 'infer', commands: {} })
    }
  })

  test('other settings in the config are kept', async () => {
    const w = world({ ...DOCS, [CONFIG]: '{"intentMax": 50}' })
    await w.run()
    expect(w.saved().intentMax).toBe(50)
    expect(w.saved().stages.detect).toBe('done')
  })

  test('a config that already answers, or cannot be read as JSON, is left alone', async () => {
    for (const text of ['{"stages": {"detect": "infer"}}', '{ not json', '[1]']) {
      const w = world({ ...DOCS, [CONFIG]: text })
      await w.run()
      expect(w.asked.length).toBe(0)
      expect(w.files[CONFIG]).toBe(text)
    }
  })

  test('a failed call or an unusable reply falls back to inferred stages and says how to retry', async () => {
    for (const complete of [async () => { throw new Error('api') }, async () => 'no idea']) {
      const w = world({ ...DOCS }, { complete })
      await w.run()
      expect(w.saved().stages).toEqual({ detect: 'infer', commands: {} })
      expect(w.toasts[0]).toContain('process-config.json')
    }
  })

  test('the SoftDev manifest is never taken as a user stage file', async () => {
    const reply = JSON.stringify({ trackerFile: './PROJECT_MANIFEST.md', stagePrefix: 'Stage:', stageNames: ['A'], commands: [] })
    const w = world({ ...DOCS }, { complete: async () => reply })
    await w.run()
    expect(w.saved().stages).toEqual({ detect: 'done', commands: {} })
  })

  test('with no instruction files there is no model call', async () => {
    const w = world({})
    await w.run()
    expect(w.prompts.length).toBe(0)
    expect(w.saved().stages.detect).toBe('infer')
  })

  test('what is sent is capped', async () => {
    const files: Record<string, string> = {}
    for (let i = 0; i < 20; i++) files[`${HOME}/.claude/skills/s${i}/SKILL.md`] = 'x'.repeat(20000)
    const w = world(files)
    await w.run()
    expect(w.prompts[0]!.length).toBeLessThan(64000)
    expect(w.prompts[0]!.length).toBeGreaterThan(50000)
  })
})
