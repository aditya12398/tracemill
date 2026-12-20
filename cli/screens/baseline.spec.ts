import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { CaptureRun } from '../../scripts/capture/capture-run'
import { ChromeLauncher } from '../../scripts/capture/chrome-launcher'
import { Naming } from '../../scripts/capture/naming'
import { PixelDiff } from '../../scripts/capture/pixel-diff'
import { PngReader } from '../../scripts/capture/png-reader'

interface ApprovedEntry {
  file: string
  sha256: string
  approvedOn: string
  board: number
  rows: string[]
  chrome: string
}

const ENABLED = process.env.TRACEMILL_SCREENS === '1'
const CHROME = ChromeLauncher.findChrome()
const PLATFORM_DIR = join(import.meta.dir, '..', '..', 'test', 'baselines', 'screens', process.platform)
const APPROVED_FILE = join(import.meta.dir, '..', '..', 'test', 'baselines', 'screens', 'approved.json')
const HAS_BASELINES = existsSync(PLATFORM_DIR) && readdirSync(PLATFORM_DIR).some((f) => f.endsWith('.png'))

describe('screenshot pixel baselines', () => {
  if (!ENABLED) {
    test.skip('TRACEMILL_SCREENS=1 not set; skipping pixel baseline comparison', () => {})
    return
  }
  if (!CHROME) {
    test.skip('Chrome not found; skipping pixel baseline comparison', () => {})
    return
  }
  if (!HAS_BASELINES) {
    test.skip(`no baselines for ${process.platform}`, () => {})
    return
  }

  test('captured screens match approved baselines within PixelDiff tolerance', async () => {
    const baselineFiles = readdirSync(PLATFORM_DIR).filter((f) => Naming.parse(f) !== null)
    const approved: ApprovedEntry[] = existsSync(APPROVED_FILE)
      ? JSON.parse(readFileSync(APPROVED_FILE, 'utf8'))
      : []
    const approvedMap = new Map(approved.map((a) => [a.file, a]))

    const outDir = join('/tmp', `tm-baseline-check-${Date.now()}`)
    const summary = await CaptureRun.run({
      out: outDir,
      onlyFiles: baselineFiles,
    })

    expect(summary.failed.length).toBe(0)

    const failures: string[] = []
    for (const file of baselineFiles) {
      const basePath = join(PLATFORM_DIR, file)
      const currPath = join(outDir, 'screens', file)
      if (!existsSync(currPath)) {
        failures.push(`${file}: missing captured output`)
        continue
      }
      const expected = PngReader.decode(new Uint8Array(readFileSync(basePath)))
      const actual = PngReader.decode(new Uint8Array(readFileSync(currPath)))
      const diff = PixelDiff.compare(expected, actual)
      if (!diff.same) {
        const meta = approvedMap.get(file)
        const versionNote = meta && meta.chrome !== summary.chrome
          ? ` (chrome mismatch: baseline ${meta.chrome}, current ${summary.chrome})`
          : ''
        failures.push(
          `${file}: ${diff.reason} (changedRatio=${diff.changedRatio.toFixed(5)}, worstBlock=${diff.worstBlock.toFixed(3)})${versionNote}`,
        )
      }
    }

    expect(failures).toEqual([])
  }, 120_000)
})
