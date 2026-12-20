import { expect } from 'bun:test'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ViewCommand } from '../commands/view-command'
import { NodeFileStore } from '../node-file-store'
import { FakeDocument } from '../viewer/fixtures/fake-dom'
import { FixtureWriter } from './fixture-writer'
import { ScaleGate } from './scale-gate'
import { ScaleReport, Stopwatch } from './stopwatch'

async function timePageSide(html: string): Promise<{ ms: number; shown: number; truncated: unknown }> {
  const bundle = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!
  const dataText = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)![1]!
  const parsed = await Stopwatch.time(() => JSON.parse(dataText))
  const doc = new FakeDocument(['app'], dataText)
  doc.location = { hash: '#overview' }
  const rendered = await Stopwatch.time(() => {
    new Function('document', bundle)(doc)
  })
  return { ms: parsed.ms + rendered.ms, shown: parsed.value.events.rows.length, truncated: parsed.value.truncated }
}

ScaleGate.test('X-01: 1M viewer opens in 2 s after first import', async () => {
  const writer = new FixtureWriter()
  const dbInfo = await writer.cachedDatabase(1_000_000, { files: 2000, caseName: 'demo-1m' })
  const dir = mkdtempSync(join(tmpdir(), 'tm-x01-1m-'))
  try {
    const pipelineDir = join(dir, 'pipeline')
    const eventsRoot = join(dir, 'events')
    await writer.writeJsonl(eventsRoot, 1_000_000, { files: 2000, caseName: 'demo-1m' })
    const outFile = join(dir, 'demo-1m.html')
    const files = new NodeFileStore()
    await files.write(join(pipelineDir, 'keep'), '')
    copyFileSync(dbInfo.path, join(pipelineDir, 'trajectories.db'))

    const built = await Stopwatch.time(() =>
      ViewCommand.run(['demo-1m', '--out', outFile, '--root', eventsRoot], {
        pipelineDir,
        eventsRoot,
        out: () => {},
        err: () => {},
        files,
        now: () => 1_700_000_000_000,
      }),
    )
    expect(built.value).toBe(0)
    console.log(`VIEWER_BUILD 1M=${built.ms.toFixed(0)}ms`)
    const html = (await files.read(outFile))!
    const page = await Stopwatch.retryOnce(2000, () => timePageSide(html))
    ScaleReport.record('X-01', '1M viewer open', page.ms, 2000)
    expect(page.value.shown).toBeLessThanOrEqual(200_000)
    expect(page.ms).toBeLessThanOrEqual(2000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 1_200_000)

ScaleGate.test('X-01: 10M viewer opens in 5 s', async () => {
  const writer = new FixtureWriter()
  await writer.cachedDatabase(10_000_000, { files: 2000, caseName: 'demo-10m' })
  // ViewCommand currently reads EventStore directly instead of trajectories.db.
  // Per spec section 6, report this clearly rather than bypassing through a private shortcut.
  throw new Error('no database read path for the report')
}, 1_200_000)
