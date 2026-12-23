// Records the README's pictures from the real report with its made-up project. bun scripts/readme-visuals.ts [--out docs/readme]. Needs Chrome, IBM Plex and ffmpeg.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ThemeName } from './capture/capture-page'
import { CdpClient } from './capture/cdp-client'
import { ChromeLauncher } from './capture/chrome-launcher'
import { FixtureBuilder } from './capture/fixture-builder'
import { GifRecorder, type Clip } from './capture/gif-recorder'

const FPS = 15
const HERO: Clip = { x: 16, y: 176, width: 1408, height: 672 }
const STILLS: { name: string; route: string; clip: Clip; window?: number }[] = [
  { name: 'flow', route: '#work/flow', clip: { x: 20, y: 276, width: 720, height: 528 } },
  { name: 'causes', route: '#problems/causes/loop', clip: { x: 328, y: 268, width: 790, height: 750 }, window: 1130 },
  { name: 'cost', route: '#compare/cost', clip: { x: 16, y: 176, width: 1000, height: 392 }, window: 1032 },
]

/** Makes every picture the README shows, in light and dark. */
export class ReadmeVisuals {
  static async run(out: string): Promise<void> {
    mkdirSync(out, { recursive: true })
    const tmp = mkdtempSync(join(tmpdir(), 'tm-readme-'))
    const chrome = await new ChromeLauncher().start()
    try {
      const cdp = await CdpClient.connect(chrome.wsUrl)
      const { file } = await new FixtureBuilder(tmp).build('demo')
      await Promise.all((['light', 'dark'] as const).map(async (theme) => {
        await ReadmeVisuals.hero(cdp, file, theme, tmp, out)
        for (const { name, ...still } of STILLS) {
          const page = await GifRecorder.open(cdp, { file, theme, ...still, scale: 2 })
          await page.finish()
          writeFileSync(join(out, `${name}-${theme}.png`), await page.picture())
          await page.close()
        }
      }))
    } finally {
      await chrome.stop()
      rmSync(tmp, { recursive: true, force: true })
    }
  }

  /** the Overview as it opens: the score counts up, the steps draw in, the calls fill in, then two calls are pointed at */
  private static async hero(cdp: CdpClient, file: string, theme: ThemeName, tmp: string, out: string): Promise<void> {
    const page = await GifRecorder.open(cdp, { file, theme, route: '#overview', clip: HERO, scale: 0.8 })
    const frames = mkdtempSync(join(tmp, `${theme}-`))
    let n = 0
    const film = async (seconds: number): Promise<void> => {
      for (let i = 0; i < seconds * FPS; i++) {
        await page.tick(1000 / FPS)
        writeFileSync(join(frames, `${String(n++).padStart(4, '0')}.png`), await page.picture())
      }
    }
    await film(5)
    await page.hover('.tm-ofs-node:nth-of-type(5)')
    await film(1.5)
    await page.hover('.tm-ocf-dot:nth-of-type(38)')
    await film(2.5)
    await page.close()
    const p = Bun.spawnSync(['ffmpeg', '-v', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), '-vf', 'split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', join(out, `overview-${theme}.gif`)])
    if (p.exitCode !== 0) throw new Error(`ffmpeg: ${p.stderr.toString()}`)
  }
}

if (import.meta.main) {
  const i = process.argv.indexOf('--out')
  await ReadmeVisuals.run(i > 0 ? process.argv[i + 1]! : 'docs/readme')
}
