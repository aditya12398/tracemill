import { describe, expect, test } from 'bun:test'

import { ConfigLoader } from '../config'

const stages = (value: unknown) => ConfigLoader.merge({ stages: value }).stages
const tracker = { file: 'docs/PLAN.md', prefix: 'Phase:', names: ['Design'] }

describe('config stages', () => {
  test('absent means never asked', () => {
    expect(ConfigLoader.merge({}).stages).toBeUndefined()
  })

  test('keeps a tracker and commands', () => {
    expect(stages({ detect: 'done', tracker, commands: { review: 'Review' } })).toEqual({ detect: 'done', tracker, commands: { review: 'Review' } })
  })

  test('a present but unusable value still counts as asked', () => {
    expect(stages('nonsense')).toEqual({ detect: 'infer', commands: {} })
  })

  test('drops a tracker that points outside the project', () => {
    for (const file of ['/etc/passwd', '../x.md', 'a/../../x.md', '~/x.md', '']) {
      expect(stages({ detect: 'done', tracker: { ...tracker, file } })?.tracker).toBeUndefined()
    }
  })

  test('drops an empty prefix and cuts long or surplus names', () => {
    expect(stages({ detect: 'done', tracker: { ...tracker, prefix: '' } })?.tracker).toBeUndefined()
    const many = Array.from({ length: 40 }, (_, i) => `n${i}`)
    const out = stages({ detect: 'done', tracker: { ...tracker, names: ['x'.repeat(99), 3, ...many] }, commands: { a: 4, b: 'ok' } })
    expect(out?.tracker?.names.length).toBe(20)
    expect(out?.tracker?.names[0]?.length).toBe(40)
    expect(out?.commands).toEqual({ b: 'ok' })
  })
})
