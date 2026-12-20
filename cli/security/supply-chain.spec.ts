import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..', '..')

function readPackageJson(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
}

function packFiles(): string[] {
  const result = spawnSync('npm', ['pack', '--dry-run', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  })
  if (result.status !== 0) {
    throw new Error(`npm pack --dry-run --json failed (${result.status}): ${result.stderr || result.stdout}`)
  }
  const parsed = JSON.parse(result.stdout) as Array<{ files: Array<{ path: string }> }>
  return parsed[0].files.map((entry) => entry.path)
}

describe('supply chain', () => {
  test('package.json has no postinstall script', () => {
    const pkg = readPackageJson()
    const scripts = (pkg.scripts ?? {}) as Record<string, string>
    expect(scripts.postinstall).toBeUndefined()
    expect(scripts.preinstall).toBeUndefined()
    expect(scripts.install).toBeUndefined()
  })

  test('npm pack tarball includes benchmarks.json and excludes tests, fixtures, env, and orchestration docs', () => {
    const files = packFiles()

    expect(files).toContain('cli/benchmarks/benchmarks.json')

    const specFiles = files.filter((p) => /\.spec\.ts$/.test(p))
    const testFiles = files.filter((p) => /\.test\.ts$/.test(p))
    const fixtureFiles = files.filter(
      (p) => /(^|\/)fixtures(\/|$)/.test(p) || /\.fixture\.ts$/.test(p),
    )
    const envFiles = files.filter((p) => /(^|\/)\.env(\.|$)/.test(p))
    const orchestrationFiles = files.filter((p) => /^docs\/superpowers\/orchestration(\/|$)/.test(p))
    const handoffFiles = files.filter(
      (p) => /(^|\/)HANDOFF[^/]*\.md$/.test(p) || /(^|\/)AGY_HANDOFF\.md$/.test(p),
    )

    expect(specFiles).toEqual([])
    expect(testFiles).toEqual([])
    expect(fixtureFiles).toEqual([])
    expect(envFiles).toEqual([])
    expect(orchestrationFiles).toEqual([])
    expect(handoffFiles).toEqual([])
  })
})
