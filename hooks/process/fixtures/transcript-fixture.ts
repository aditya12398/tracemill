export interface Usage {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

export interface ToolUse { id: string; name: string; input: object }

export class TranscriptFixture {
  private readonly lines: string[] = []
  private n = 0

  assistant(o: { msgId: string; ts: string; text?: string; tools?: ToolUse[]; usage?: Usage; model?: string }): this {
    const blocks: object[] = []
    if (o.text !== undefined) blocks.push({ type: 'text', text: o.text })
    for (const t of o.tools ?? []) blocks.push({ type: 'tool_use', id: t.id, name: t.name, input: t.input })
    const shared = { id: o.msgId, role: 'assistant', ...(o.model ? { model: o.model } : {}), ...(o.usage ? { usage: o.usage } : {}) }
    for (const block of blocks.length > 0 ? blocks : [undefined]) {
      this.push({ type: 'assistant', uuid: this.uuid(), timestamp: o.ts, message: { ...shared, content: block ? [block] : [] } })
    }
    return this
  }

  toolResult(o: { id: string; ts: string; content: string; isError?: boolean }): this {
    const block = { type: 'tool_result', tool_use_id: o.id, content: o.content, is_error: o.isError === true }
    return this.push({ type: 'user', uuid: this.uuid(), timestamp: o.ts, message: { role: 'user', content: [block] } })
  }

  prompt(ts: string, text: string): this {
    return this.push({ type: 'user', uuid: this.uuid(), timestamp: ts, message: { role: 'user', content: text } })
  }

  compact(ts: string, trigger: string): this {
    return this.push({ type: 'system', subtype: 'compact_boundary', uuid: this.uuid(), timestamp: ts, compactMetadata: { trigger } })
  }

  raw(obj: object): this {
    this.lines.push(JSON.stringify(obj))
    return this
  }

  toString(): string {
    return this.lines.map((line) => `${line}\n`).join('')
  }

  private push(obj: object): this {
    return this.raw(obj)
  }

  private uuid(): string {
    this.n += 1
    return `u${this.n}`
  }
}
