import type { StepRow } from '../trajectory/step-row'
import { StepLine } from './step-line'
import { WhyText } from './why-text'
import type { WhyInput, WhyResult, WhyWriter } from './why-writer'

const USED = 20
const CITED = 5

export class TemplateWhy implements WhyWriter {
  async write(input: WhyInput): Promise<WhyResult> {
    const tpl = input.mode.why_template
    if (!Array.isArray(tpl) || tpl.length !== 5) throw new Error('why template must have 5 lines')
    const used = input.steps.slice(0, USED)
    const tool = this.commonTool(used)
    const values: Record<string, string> = {
      count: String(input.count ?? input.steps.length),
      tool: WhyText.cut(tool === '' ? (used.length > 0 ? 'a tool' : 'the step') : tool, 200),
      target: tool === '' && used.length > 0 ? '' : WhyText.cut(this.target(used, tool), 200),
      label: WhyText.clean(input.hit_reason, 200).replace(/\.$/, ''),
    }
    const chain = tpl.map(line => line.replace(/\{(count|tool|target|label)\}/g, (_, k: string) => values[k]).replace(/ \(\)/g, ''))
    const cited = input.steps.slice(0, CITED)
    return {
      text: chain.join('\n'), chain, source: 'template', model: '', tokens: 0,
      steps_cited: cited.map(s => s.id), evidence_lines: cited.map(s => StepLine.of(s)), note: '',
    }
  }

  private commonTool(steps: StepRow[]): string {
    const counts = new Map<string, number>()
    for (const s of steps) if (s.tool) counts.set(s.tool, (counts.get(s.tool) ?? 0) + 1)
    let best = ''
    let bestN = 0
    for (const [t, n] of [...counts].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (n > bestN) { best = t; bestN = n }
    }
    return best || (steps.length > 0 ? '' : 'the step')
  }

  private target(steps: StepRow[], tool: string): string {
    for (const s of steps) {
      const p = s.files.find(f => f)
      if (p) return p.split(/[\\/]/).filter(Boolean).pop() ?? p
    }
    const head = steps.find(s => s.cmd_head)?.cmd_head
    return head || tool || 'the step'
  }
}
