import type { StepRow } from './step-row'
import type { StepContent } from './step-signals'

export interface SignalScope { sessionId?: string; taskId?: string; caseName?: string; sinceTs?: number }   // taskId is the step's task_id (T-n) and needs sessionId
export type SignalKind = 'permission' | 'permission_denied' | 'hook' | 'mcp' | 'cache_hit' | 'delay' | 'interruption' | 'test_report' | 'thinking'

export interface SignalCounts {
  steps: number
  permission_prompts: number; permission_allowed: number; permission_denied: number; permission_unknown: number
  permission_delay_ms_total: number; permission_delay_ms_max: number
  hook_decisions: number; hook_asks: number; hook_denies: number
  mcp_calls: number; mcp_failed: number
  cache_hit_steps: number; cache_miss_steps: number
  prompts_with_delay: number; response_delay_ms_total: number; response_delay_ms_max: number
  interruptions: number
  test_reports: number; tests_passed: number; tests_failed: number
  thinking_steps: number; thinking_chars: number
}

export interface McpServerCount { server: string; calls: number; failed: number }

export interface SignalQueries {
  signalCounts(scope?: SignalScope): SignalCounts
  mcpByServer(scope?: SignalScope): McpServerCount[]                              // calls descending, then server
  stepsBySignal(kind: SignalKind, limit: number, scope?: SignalScope): StepRow[]  // newest first, with signals
  stepContent(stepId: string): StepContent[]
}
