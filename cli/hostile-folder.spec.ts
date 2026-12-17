import { describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ProposalsView } from './viewer/client/proposals-view'

/** a folder whose bunfig.toml runs a script in any bun started there */
function hostile(): { folder: string; marker: string } {
  const folder = mkdtempSync(join(tmpdir(), 'hostile-'))
  const marker = join(folder, 'ran')
  writeFileSync(join(folder, 'bunfig.toml'), 'preload = ["./x.ts"]\n')
  writeFileSync(join(folder, 'x.ts'), `require('node:fs').writeFileSync(${JSON.stringify(marker)}, '')\n`)
  return { folder, marker }
}

describe('the copied apply command, pasted in a hostile folder', () => {
  test('runs nothing of that folder', async () => {
    const { folder, marker } = hostile()
    const home = mkdtempSync(join(tmpdir(), 'home-'))
    const command = ProposalsView.applyCommand('abc', 'text', { cli: join(import.meta.dir, 'main.ts'), caseName: 'none', root: join(home, 'events') })
    const shell = Bun.spawn(['sh', '-c', command], { cwd: folder, env: { ...process.env, HOME: home }, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' })
    await shell.exited
    expect(await new Response(shell.stderr).text()).toContain('no proposal abc')
    expect(existsSync(marker)).toBe(false)
    rmSync(folder, { recursive: true, force: true })
    rmSync(home, { recursive: true, force: true })
  })
})
