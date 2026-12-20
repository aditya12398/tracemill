export const TASK_MODES = ['build', 'fix', 'research', 'ops'] as const
export type TaskMode = (typeof TASK_MODES)[number]
export const MODE_LABELS: Record<TaskMode, string> = {
  build: 'Build features',
  fix: 'Fix bugs',
  research: 'Research',
  ops: 'Set up and ops',
}
