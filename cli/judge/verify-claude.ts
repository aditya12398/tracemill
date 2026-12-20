import { ClaudeCaller } from './claude-caller'
import { JudgeText } from './judge-text'

/** Live check of `claude -p` with the isolating flags: prints one JSON line, exit 0 when it worked. */
async function main(): Promise<number> {
  const start = Date.now()
  try {
    const r = await new ClaudeCaller().complete('Reply with exactly one word: yes', { model: 'haiku', maxTokens: 20 })
    console.log(JSON.stringify({ ok: true, text: JudgeText.clean(r.text), tokens: r.tokens, ms: Date.now() - start }))
    return 0
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: JudgeText.clean(e instanceof Error ? e.message : String(e)) }))
    return 1
  }
}

process.exit(await main())
