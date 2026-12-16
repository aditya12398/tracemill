import { expect, test } from 'claude-code/testing'

import { Chart, HEIGHT } from './chart'
import { FlowLog } from './flow'

test('the manifest stage is read, old names included', () => {
  const cases: [string, number | null][] = [
    ['Stage: Requirements (not started; needs Opus)', 0],
    ['# X\n\nStage: Specs and lookup\n', 2],
    ['Stage: Plan and build', 5],
    ['Stage: Verify', 7],
    ['Stage: Record', 10],
    ['no stage here', null],
  ]
  for (const [text, index] of cases) expect(FlowLog.stageOf(text)).toBe(index)
})

test('the label carries wave and sub-stage', () => {
  expect(FlowLog.labelOf('Stage: Plan and build: Platform\nWave: 0')).toBe('wave 0 · Platform')
  expect(FlowLog.labelOf('Stage: Requirements: Expand')).toBe('Expand')
  expect(FlowLog.labelOf('Stage: Test loop\nWave: 2')).toBe('wave 2')
  expect(FlowLog.labelOf('Stage: Test loop')).toBe('')
  expect(FlowLog.stageOf('Stage: Release: Operate and grow')).toBe(9)
  expect(FlowLog.labelOf('Stage: Test loop\n\n## Log\nStage: Plan and build: Platform')).toBe('')
})

test('a step forward jumps, walks, then works or waits', () => {
  const log = FlowLog.restore(null, 'app', 0)
  log.turnStart(1000)
  log.setStage(1, 10_000)
  expect(log.mood(10_100)).toBe('done')
  expect(log.mood(11_500)).toBe('walking')
  expect(log.mood(20_000)).toBe('working')
  log.turnEnd(30_000)
  expect(log.mood(31_000)).toBe('waiting')
  expect(log.mood(30_000 + 11 * 60_000)).toBe('asleep')
})

test('agents run in parallel, and a debugger means stuck', () => {
  const log = FlowLog.restore(null, 'app', 0)
  log.spawn({ id: 'a', type: 'implementer', description: 'task 1' }, 100)
  log.spawn({ id: 'b', type: 'debugger', description: 'bug' }, 200)
  expect(log.running().map(one => one.id)).toEqual(['a', 'b'])
  expect(log.mood(5000)).toBe('stuck')
  log.agentEnd('b', 'completed', 6000)
  expect(log.mood(7000)).toBe('delegating')
  log.agentEnd('a', 'failed', 8000)
  expect(log.running().length).toBe(0)
  expect(log.data.events.map(one => one.what).join('; ')).toContain('implementer failed')
})

test('a saved flow comes back, and agents left running are marked interrupted', () => {
  const first = FlowLog.restore(null, 'app', 0)
  first.setStage(4, 10)
  first.turnStart(20)
  first.spawn({ id: 'a', type: 'verifier', description: 'check' }, 30)
  const again = FlowLog.restore(JSON.stringify(first.data), 'app', 100_000)
  expect(again.data.stage).toBe(4)
  expect(again.data.agents[0]?.status).toBe('interrupted')
  expect(again.running().length).toBe(0)
  expect(again.mood(100_100)).toBe('waiting')
})

test('a damaged or foreign file starts a fresh flow', () => {
  for (const text of ['{', '[]', '{"project":"other","stage":3}'])
    expect(FlowLog.restore(text, 'app', 0).data.stage).toBe(0)
})

test('the chart shows every stage, the agents and a full cell grid', () => {
  const log = FlowLog.restore(null, 'app', 0)
  log.setStage(5, 0)
  for (const id of ['a', 'b', 'c', 'd', 'e'])
    log.spawn({ id, type: 'implementer', description: id }, 0)
  const canvas = new Chart(log).draw(60_000, 7)
  const text = canvas.text()
  for (const name of ['Requirements', 'Plan+build', 'Record', 'implementer', 'AGENTS', '+1 more'])
    expect(text).toContain(name)
  const bytes = Uint8Array.fromBase64(canvas.encode())
  expect(bytes.length).toBe(62 * HEIGHT * 12)
})

test('walking and party frames stay inside the grid', () => {
  const log = FlowLog.restore(null, 'app', 0)
  for (let stage = 1; stage <= 10; stage++) {
    log.setStage(stage, stage * 10_000)
    for (let ms = 0; ms < 7000; ms += 100)
      expect(new Chart(log).draw(stage * 10_000 + ms, ms / 100).text().split('\n').length).toBe(HEIGHT)
  }
})

test('the chart fits the width it is given', () => {
  const log = FlowLog.restore(null, 'app', 0)
  log.setStage(4, 0)
  log.spawn({ id: 'a', type: 'verifier', description: 'check' }, 0)
  const cases: [number, number, string[]][] = [
    [120, 98, ['Requirements', 'Specs+lookup', 'Record']],
    [80, 80, ['Requirements', 'Specs+lookup', 'Record']],
    [59, 59, ['Requirements', 'Specs+lookup', 'Record']],
    [45, 45, ['Reqs', 'Specs', 'Record']],
    [34, 34, ['Requirements', 'Specs+lookup', 'Record']],
    [10, 32, ['Requirements', 'Record']],
  ]
  for (const [asked, width, names] of cases) {
    for (const stage of [4, 10, 0]) {
      log.setStage(stage, stage * 1000)
      const canvas = new Chart(log).draw(60_000, 3, asked)
      expect(canvas.width).toBe(width)
      expect(canvas.text().split('\n').every(line => Array.from(line).length === width)).toBe(true)
      for (const name of names) expect(canvas.text()).toContain(name)
    }
  }
})

test('the mascot carries a magnifying glass only in the test loop', () => {
  for (const columns of [62, 45, 32]) {
    const log = FlowLog.restore(null, 'app', 0)
    log.turnStart(1)
    log.setStage(5, 1)
    expect(new Chart(log).draw(60_000, 0, columns).text()).not.toContain('╭─╮')
    log.setStage(6, 70_000)
    for (let tick = 0; tick < 12; tick++)
      expect(new Chart(log).draw(90_000, tick, columns).text()).toContain('╭─╮')
  }
})

test('a waiting chart says what it is waiting for', () => {
  expect(FlowLog.nextOf('Stage: Requirements\nNext step: type /model opus, then say go\n')).toBe(
    'type /model opus, then say go',
  )
  expect(FlowLog.nextOf('Stage: Requirements')).toBe('')
  const log = FlowLog.restore(null, 'app', 0)
  log.data.next = 'approve the proof list in docs/superpowers/acceptance/app.md before the build can start'
  log.turnEnd(1000)
  for (const columns of [80, 45, 32]) {
    const text = new Chart(log).draw(2000, 0, columns).text()
    expect(text).toContain('YOU:')
    expect(text).toContain('approve the proof')
  }
  log.turnStart(3000)
  expect(new Chart(log).draw(4000, 0, 80).text()).not.toContain('YOU:')
})

test('a finished project rests: Record with "Next step: none" is not idle or waiting', () => {
  const log = FlowLog.restore(null, 'app', 0)
  log.setStage(10, 10_000)
  log.data.next = FlowLog.nextOf('Stage: Record: finished\nNext step: none. Project is finished.\n')
  expect(log.mood(10_100)).toBe('party')
  expect(log.mood(20_000)).toBe('finished')
  expect(log.mood(20_000 + 11 * 60_000)).toBe('finished')
  expect(Chart.words('finished')).toBe('finished')
  log.data.next = 'decide whether to release'
  expect(log.mood(20_000)).toBe('waiting')
  log.setStage(9, 30_000)
  log.data.next = 'none'
  expect(log.mood(60_000)).not.toBe('finished')
})

test('a finished project ignores an agent whose end was missed', () => {
  const log = FlowLog.restore(null, 'app', 0)
  log.setStage(10, 10_000)
  log.data.next = 'none. Project is finished.'
  log.spawn({ id: 'v', type: 'verifier', description: 're-check' }, 12_000)

  expect(log.running().length).toBe(0)
  expect(log.mood(30_000)).toBe('finished')

  log.turnStart(31_000)
  expect(log.mood(32_000)).toBe('working')
})

test('idle while agents run is "delegating", not working or waiting', () => {
  const log = FlowLog.restore(null, 'app', 0)
  log.turnStart(1000)
  log.spawn({ id: 'a', type: 'implementer', description: 't' }, 1500)
  expect(log.mood(20_000)).toBe('working')
  log.turnEnd(2000)
  expect(log.mood(20_000)).toBe('delegating')
  expect(log.mood(20_000 + 11 * 60_000)).toBe('delegating')
  log.agentEnd('a', 'completed', 30_000)
  expect(log.mood(31_000)).toBe('waiting')
})
