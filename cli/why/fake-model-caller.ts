import type { ModelCaller } from '../judge/model-caller'

/** test helper: a ModelCaller that returns a fixed or computed reply, or throws */
export class FakeModelCaller implements ModelCaller {
  calls = 0
  prompts: string[] = []
  opts: { model: 'haiku' | 'sonnet'; maxTokens: number }[] = []
  throwWith: Error | null = null

  constructor(private reply: string | ((prompt: string) => string) = '', private tokens = 0) {}

  static throwing(message: string): FakeModelCaller {
    const f = new FakeModelCaller()
    f.throwWith = new Error(message)
    return f
  }

  async complete(prompt: string, opts: { model: 'haiku' | 'sonnet'; maxTokens: number }): Promise<{ text: string; tokens: number }> {
    this.calls++
    this.prompts.push(prompt)
    this.opts.push(opts)
    if (this.throwWith) throw this.throwWith
    const text = typeof this.reply === 'function' ? this.reply(prompt) : this.reply
    return { text, tokens: this.tokens }
  }
}
