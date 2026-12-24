import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

export interface ScreenEntry {
  dest: string
  source: string
}

/** Exact mapping from task 34 capture baselines (`scripts/capture/capture-pages.ts`) to `docs/screens/`. */
export const SCREEN_MAP: readonly ScreenEntry[] = [
  { dest: 'overview.png', source: '03-overview-default-light.png' },
  { dest: 'score.png', source: '04-score-default-light.png' },
  { dest: 'flow.png', source: '07-flow-default-light.png' },
  { dest: 'causes.png', source: '13-causes-default-light.png' },
  { dest: 'files.png', source: '15-files-default-light.png' },
  { dest: 'evidence.png', source: '17-findings-default-light.png' },
  { dest: 'before-after.png', source: '20-runs-default-light.png' },
  { dest: 'setups.png', source: '19-setups-default-light.png' },
  { dest: 'judge.png', source: '22-settings_judge-default-light.png' },
  { dest: 'agent-access.png', source: '29-settings_access-default-light.png' },
  { dest: 'dark.png', source: '03-overview-default-dark.png' },
  { dest: 'cost.png', source: '21-cost-default-light.png' },
]

export interface RefreshResult {
  copied: string[]
  removed: string[]
}

export class MissingBaselineError extends Error {
  constructor(public readonly missing: string[]) {
    super(`missing baseline(s): ${missing.join(', ')}`)
    this.name = 'MissingBaselineError'
  }
}

/** Copies the mapped screenshot baselines into `toDir` and removes every other `.png` there. */
export function refreshDocScreens(fromDir: string, toDir: string, map: readonly ScreenEntry[] = SCREEN_MAP): RefreshResult {
  const missing: string[] = []
  for (const entry of map) {
    if (!existsSync(join(fromDir, entry.source))) {
      missing.push(entry.source)
    }
  }
  if (missing.length > 0) {
    throw new MissingBaselineError(missing)
  }

  mkdirSync(toDir, { recursive: true })
  const copied: string[] = []
  const keep = new Set<string>()
  for (const entry of map) {
    copyFileSync(join(fromDir, entry.source), join(toDir, entry.dest))
    keep.add(entry.dest)
    copied.push(entry.dest)
  }

  const removed: string[] = []
  for (const name of readdirSync(toDir)) {
    if (name.endsWith('.png') && !keep.has(name)) {
      rmSync(join(toDir, name), { force: true })
      removed.push(name)
    }
  }

  return { copied, removed: removed.sort() }
}

function parseFromArg(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--from' && argv[i + 1]) {
      return argv[i + 1]
    }
    if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('usage: bun scripts/refresh-doc-screens.ts [--from test/baselines/screens/<platform>]')
      process.exit(0)
    }
  }
  return join('test', 'baselines', 'screens', process.platform)
}

if (import.meta.main) {
  const fromDir = resolve(parseFromArg(process.argv.slice(2)))
  const toDir = resolve('docs', 'screens')
  try {
    const result = refreshDocScreens(fromDir, toDir)
    console.log(`copied ${result.copied.length} screen(s) to ${toDir}; removed ${result.removed.length} old screen(s)`)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
