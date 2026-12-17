import { describe, expect, test } from 'bun:test'
import { BunPrerequisite } from './bun-prerequisite.mjs'

/** A machine where `bun --version` works only once bun is there. */
async function machine(opts: { has: boolean; npmWorks?: boolean; onPath?: boolean; platform?: string; agrees?: boolean }) {
  const calls: string[] = []
  const said: string[] = []
  let has = opts.has
  const run = (cmd: string, args: string[], options?: { shell?: boolean }) => {
    calls.push([cmd, ...args].join(' ') + (options?.shell ? ' [shell]' : ''))
    if (cmd === 'bun') return { status: has ? 0 : null }
    if (opts.npmWorks !== false && opts.onPath !== false) has = true
    return { status: opts.npmWorks === false ? 1 : 0 }
  }
  const asked: string[] = []
  const confirm = async (question: string) => {
    asked.push(question)
    return opts.agrees !== false
  }
  const ok = await new BunPrerequisite(run, (m: string) => said.push(m), confirm, opts.platform ?? 'linux').ensure()
  return { ok, calls, asked, said: said.join('\n') }
}

describe('BunPrerequisite', () => {
  test('leaves a machine with bun alone', async () => {
    const m = await machine({ has: true })
    expect(m.ok).toBe(true)
    expect(m.calls).toEqual(['bun --version'])
    expect(m.said).toBe('')
  })

  test('asks, then installs bun with npm when it is missing', async () => {
    const m = await machine({ has: false })
    expect(m.ok).toBe(true)
    expect(m.calls).toEqual(['bun --version', 'npm install -g bun', 'bun --version'])
    expect(m.asked).toEqual([expect.stringContaining('npm install -g bun')])
  })

  test('installs nothing unless the user agrees, and says how to do it', async () => {
    const m = await machine({ has: false, agrees: false })
    expect(m.ok).toBe(false)
    expect(m.calls).toEqual(['bun --version'])
    expect(m.said).toContain('npm install -g bun')
  })

  test('runs npm through a shell on Windows', async () => {
    expect((await machine({ has: false, platform: 'win32' })).calls[1]).toBe('npm install -g bun [shell]')
  })

  test('says how to get bun when npm cannot install it', async () => {
    const m = await machine({ has: false, npmWorks: false })
    expect(m.ok).toBe(false)
    expect(m.said).toContain('https://bun.sh')
  })

  test('does not claim success when bun is still not on PATH', async () => {
    const m = await machine({ has: false, onPath: false })
    expect(m.ok).toBe(false)
    expect(m.said).toContain('https://bun.sh')
  })
})
