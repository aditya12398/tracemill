import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { CapturePage, ThemeName } from './capture-page'
import { PAGES } from './capture-pages'
import { CdpClient } from './cdp-client'
import { ChromeLauncher } from './chrome-launcher'
import { FixtureBuilder } from './fixture-builder'
import { Naming } from './naming'
import { PageDriver } from './page-driver'

export interface CaptureOptions {
  out: string
  only?: string
  onlyFiles?: string[]
  themes?: ThemeName[]
  allowFallbackFonts?: boolean
  checkTiming?: boolean
  simple?: boolean
  pages?: CapturePage[]
}

export interface RunSummary {
  runId: string
  out: string
  chrome: string
  fonts: 'plex' | 'fallback'
  captured: string[]
  failed: Array<{ file: string; reason: string }>
  timings: Record<string, { buildMs: number; loadMs: number; firstDrawMs: number }>
}

export class FontMissingError extends Error {
  constructor() {
    super('IBM Plex is not installed; install fonts-ibm-plex (or --allow-fallback-fonts for a trial run that cannot be pinned)')
    this.name = 'FontMissingError'
  }
}

export class CaptureRun {
  static globToRegex(pattern: string): RegExp {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
    return new RegExp(`^${escaped}$`)
  }

  static selectJobs(options: CaptureOptions): Array<{ page: CapturePage; theme: ThemeName; file: string }> {
    const list = options.pages ?? PAGES
    const seen = new Set<string>()
    const jobs: Array<{ page: CapturePage; theme: ThemeName; file: string }> = []
    const onlyRe = options.only ? CaptureRun.globToRegex(options.only) : null
    const fileSet = options.onlyFiles ? new Set(options.onlyFiles) : null

    for (const page of list) {
      const themes = options.themes ?? page.themes
      for (const theme of themes) {
        if (!page.themes.includes(theme)) continue
        const file = Naming.file(page, theme)
        if (seen.has(file)) {
          throw new Error(`duplicate screenshot file name: ${file}`)
        }
        seen.add(file)
        if (fileSet && !fileSet.has(file)) continue
        if (onlyRe && !onlyRe.test(file) && !onlyRe.test(file.replace(/\.png$/, ''))) continue
        jobs.push({ page, theme, file })
      }
    }
    return jobs
  }

  static async run(options: CaptureOptions): Promise<RunSummary> {
    const screensDir = join(options.out, 'screens')
    mkdirSync(screensDir, { recursive: true })

    const jobs = CaptureRun.selectJobs(options)
    const fixtures = new FixtureBuilder(options.out)
    const captured: string[] = []
    const failed: Array<{ file: string; reason: string }> = []
    const timings: Record<string, { buildMs: number; loadMs: number; firstDrawMs: number }> = {}
    const runId = options.out.split('/').pop() || 'run'

    if (options.simple) {
      for (const job of jobs) {
        const built = await fixtures.build(job.page.fixture)
        const pngPath = join(screensDir, job.file)
        try {
          await ChromeLauncher.simpleScreenshot(built.file, pngPath, job.page.route)
          captured.push(job.file)
          timings[job.file] = { buildMs: built.buildMs, loadMs: 0, firstDrawMs: 0 }
          console.log(`ok ${job.file}`)
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err)
          failed.push({ file: job.file, reason })
          console.error(`fail ${job.file}: ${reason}`)
        }
      }
      const summary: RunSummary = {
        runId,
        out: options.out,
        chrome: 'simple',
        fonts: options.allowFallbackFonts ? 'fallback' : 'plex',
        captured,
        failed,
        timings,
      }
      CaptureRun.writeMeta(options.out, summary, jobs.length)
      return summary
    }

    const launcher = new ChromeLauncher()
    const session = await launcher.start()
    let cdp: CdpClient | null = null
    let fonts: 'plex' | 'fallback' = 'plex'

    try {
      cdp = await CdpClient.connect(session.wsUrl)

      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i]
        const built = await fixtures.build(job.page.fixture)
        const driver = new PageDriver(cdp)
        try {
          await driver.open(built.file, job.theme, {
            storageBlocked: job.page.fixture === 'storage_blocked',
            route: job.page.route,
          })

          if (i === 0) {
            fonts = await driver.checkFonts()
            if (fonts === 'fallback' && !options.allowFallbackFonts) {
              throw new FontMissingError()
            }
          }

          if (job.page.steps.length > 0) {
            await driver.run(job.page.steps)
          }

          const png = await driver.screenshot(false)
          writeFileSync(join(screensDir, job.file), png)

          if (job.page.full) {
            const fullPng = await driver.screenshot(true)
            const fullFile = job.file.replace(/\.png$/, '-full.png')
            writeFileSync(join(screensDir, fullFile), fullPng)
          }

          const logs = driver.logs()
          const externalRequests = logs.network.filter(
            (r) => r.url && !r.url.startsWith('file:') && !r.url.startsWith('data:') && !r.url.startsWith('about:'),
          )

          const logRecord = {
            file: job.file,
            board: job.page.board,
            name: job.page.name,
            state: job.page.state,
            theme: job.theme,
            fixture: job.page.fixture,
            route: job.page.route,
            steps: job.page.steps,
            rows: job.page.rows,
            console: logs.console,
            errors: logs.errors,
            network: logs.network,
            dialogs: logs.dialogs,
            timing: logs.timing,
            settled: logs.settled,
            fonts,
            chrome: session.browserVersion,
            capturedAt: new Date().toISOString(),
          }
          writeFileSync(join(screensDir, job.file.replace(/\.png$/, '.json')), `${JSON.stringify(logRecord, null, 2)}\n`, 'utf8')

          timings[job.file] = {
            buildMs: built.buildMs,
            loadMs: logs.timing.loadMs,
            firstDrawMs: logs.timing.firstDrawMs,
          }

          const reasons: string[] = []
          if (!logs.settled) reasons.push('unsettled')
          if (logs.errors.length > 0) reasons.push(`errors: ${logs.errors.join('; ')}`)
          if (externalRequests.length > 0) {
            reasons.push(`external network: ${externalRequests.map((r) => r.url).join(', ')}`)
          }
          if (
            options.checkTiming &&
            job.page.fixture === 'big' &&
            job.page.name === 'overview' &&
            logs.timing.firstDrawMs > 2000
          ) {
            reasons.push(`firstDrawMs ${logs.timing.firstDrawMs} > 2000`)
          }

          if (reasons.length > 0) {
            failed.push({ file: job.file, reason: reasons.join(' | ') })
            console.error(`fail ${job.file}: ${reasons.join(' | ')}`)
          } else {
            captured.push(job.file)
            console.log(`ok ${job.file}`)
          }
        } catch (err) {
          if (err instanceof FontMissingError) throw err
          const reason = err instanceof Error ? err.message : String(err)
          failed.push({ file: job.file, reason })
          console.error(`fail ${job.file}: ${reason}`)
        } finally {
          await driver.close()
        }
      }
    } finally {
      cdp?.close()
      await session.stop()
    }

    const summary: RunSummary = {
      runId,
      out: options.out,
      chrome: session.browserVersion,
      fonts,
      captured,
      failed,
      timings,
    }
    CaptureRun.writeMeta(options.out, summary, jobs.length)
    return summary
  }

  private static writeMeta(outDir: string, summary: RunSummary, totalJobs: number): void {
    const meta = {
      runId: summary.runId,
      chrome: summary.chrome,
      fonts: summary.fonts,
      pages: totalJobs,
      captured: summary.captured.length,
      failed: summary.failed,
      timings: summary.timings,
    }
    writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8')

    const lines = [
      '# Capture summary',
      '',
      `- Run: \`${summary.runId}\``,
      `- Chrome: \`${summary.chrome}\``,
      `- Fonts: \`${summary.fonts}\``,
      `- Captured: ${summary.captured.length} / ${totalJobs}`,
      `- Failed: ${summary.failed.length}`,
      '',
      '| File | Status | Detail |',
      '|---|---|---|',
      ...summary.captured.map((f) => `| ${f} | ok | |`),
      ...summary.failed.map((f) => `| ${f.file} | fail | ${f.reason.replace(/\|/g, '\\|')} |`),
      '',
    ]
    writeFileSync(join(outDir, 'summary.md'), lines.join('\n'), 'utf8')
  }
}
