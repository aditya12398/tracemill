/** Which signals the recorder adds to the log. The two free-text ones (content, thinking) are off by default. */
export interface SignalSetting {
  permissions: boolean
  hooks: boolean
  mcp: boolean
  cache: boolean
  timing: boolean
  git: boolean
  tests: boolean
  content: boolean
  thinking: boolean
}
