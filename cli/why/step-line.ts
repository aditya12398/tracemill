import type { StepRow } from '../trajectory/step-row'
import { WhyText } from './why-text'

export class StepLine {
  static of(row: StepRow): string {
    const parts = [row.tool, row.cmd_head, row.cmd_sub, row.files[0] ?? ''].filter(p => p !== undefined && p !== '')
    const body = parts.length ? parts.join(' ') : 'step'
    return WhyText.clean(`${body} (${row.outcome})`, 200)
  }
}
