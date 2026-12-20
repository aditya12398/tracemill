import { join } from 'node:path'

import type { ThemeName } from './capture/capture-page'
import { CaptureRun, FontMissingError } from './capture/capture-run'
import { ChromeNotFoundError } from './capture/chrome-launcher'

function timestampDir(): string {
  const d = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`
}

function parseArgs(argv: string[]): {
  out: string
  only?: string
  themes?: ThemeName[]
  simple: boolean
  allowFallbackFonts: boolean
  checkTiming: boolean
} {
  let out = join('screens-run', timestampDir())
  let only: string | undefined
  let themes: ThemeName[] | undefined
  let simple = false
  let allowFallbackFonts = false
  let checkTiming = false

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--out' && argv[i + 1]) {
      out = argv[++i]
    } else if (arg === '--only' && argv[i + 1]) {
      only = argv[++i]
    } else if (arg === '--theme' && argv[i + 1]) {
      const t = argv[++i]
      if (t !== 'light' && t !== 'dark') {
        throw new Error(`invalid --theme "${t}": expected light or dark`)
      }
      themes = [t]
    } else if (arg === '--simple') {
      simple = true
    } else if (arg === '--allow-fallback-fonts') {
      allowFallbackFonts = true
    } else if (arg === '--check-timing') {
      checkTiming = true
    } else if (arg === '--help' || arg === '-h') {
      console.log('usage: bun scripts/capture.ts [--out <dir>] [--only <glob>] [--theme light|dark] [--simple] [--allow-fallback-fonts] [--check-timing]')
      process.exit(0)
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }

  return { out, only, themes, simple, allowFallbackFonts, checkTiming }
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2))
  const summary = await CaptureRun.run(opts)
  console.log(`done: ${summary.captured.length} ok, ${summary.failed.length} failed -> ${summary.out}`)
  if (summary.failed.length > 0) process.exit(1)
}

main().catch((err) => {
  if (err instanceof FontMissingError) {
    console.error(err.message)
    process.exit(3)
  }
  if (err instanceof ChromeNotFoundError) {
    console.error(err.message)
    process.exit(4)
  }
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
