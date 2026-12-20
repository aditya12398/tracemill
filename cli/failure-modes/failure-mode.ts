export interface FailureMode {
  id: string            // 'syntax_edit' | 'loop' | 'rework' | 'cost' | 'permission_denial' | 'hook_block' | 'tool_error' | 'wrong_file'
  name: string          // shown to the user, sentence case
  rule: string          // the rule in one or two plain sentences
  why_template: string[]// exactly 5 lines; placeholders {count} {tool} {target} {label}
  example: string       // one example, plain words
  handcheck_id: string  // detector name for task 08: 'mode:<id>'
}
