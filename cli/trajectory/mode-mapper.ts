import type { ProblemClass } from '../../hooks/process/analysis/problem-classifier'
import type { TaskMode } from './task-mode'

export class ModeMapper {
  static of(type: ProblemClass, editCount: number): TaskMode {
    switch (type) {
      case 'bugfix': return 'Fix bugs'
      case 'ops': return 'Set up and ops'
      case 'design':
      case 'research': return 'Research'
      case 'general': return editCount > 0 ? 'Build features' : 'Research'
      default: return 'Build features'
    }
  }
}
