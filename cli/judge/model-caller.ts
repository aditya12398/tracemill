export interface ModelCaller {
  complete(prompt: string, opts: { model: 'haiku' | 'sonnet'; maxTokens: number; /** the standing instructions; absent means the step question's */ system?: string }): Promise<{ text: string; tokens: number }>
}
