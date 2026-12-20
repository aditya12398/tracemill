export interface StepContent { kind: 'rule' | 'hook_reason' | 'thinking'; text: string }   // opt-in free text, at most 200 code points

export interface StepSignals {
  perm_by: '' | 'rule' | 'hook' | 'mode'
  perm_answer: '' | 'allow' | 'deny' | 'unknown'      // '' = no permission was asked
  perm_delay_ms: number
  hook_name: string                                    // '' = no hook decided
  hook_decision: '' | 'allow' | 'ask' | 'deny'
  mcp_server: string
  cache_hit: 0 | 1 | 2                                 // 0 unknown, 1 hit, 2 no hit
  response_delay_ms: number                            // user_prompt rows; 0 = not measured
  interrupted: 0 | 1
  test_framework: string; tests_passed: number; tests_failed: number; tests_skipped: number   // framework '' = no test report
  thinking_chars: number
  content: StepContent[]
}
