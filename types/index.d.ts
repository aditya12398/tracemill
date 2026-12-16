export type PipelineView = { line: string; ask: string; mood: string }

declare module 'claude-code' {
  interface PluginState {
    pipeline: { view: PipelineView; folder: string }
  }
}
