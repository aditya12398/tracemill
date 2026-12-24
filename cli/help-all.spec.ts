import { expect, test } from 'bun:test'
import { join } from 'node:path'

test('help all lists every judge command, those on whole tasks included', () => {
  const r = Bun.spawnSync([process.execPath, join(import.meta.dir, 'main.ts'), 'help', 'all'])
  const text = r.stdout.toString() + r.stderr.toString()
  for (const line of ['judge mark', 'judge test', 'judge mark --tasks [<task id>]', 'judge test --tasks', 'judge show']) expect(text).toContain(`bun cli/main.ts ${line}\n`)
})
