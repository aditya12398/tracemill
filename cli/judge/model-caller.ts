export interface ModelCaller {
  complete(prompt: string, opts: { model: 'haiku' | 'sonnet'; maxTokens: number }): Promise<{ text: string; tokens: number }>
}
