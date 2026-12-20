export const AXIS_IDS = ['success', 'reliability', 'focus', 'efficiency', 'autonomy', 'quality'] as const
export type AxisId = (typeof AXIS_IDS)[number]
export const AXIS_LABELS: Record<AxisId, string> = {
  success: 'Success',
  reliability: 'Reliability',
  focus: 'Focus',
  efficiency: 'Efficiency',
  autonomy: 'Autonomy',
  quality: 'Quality',
}
