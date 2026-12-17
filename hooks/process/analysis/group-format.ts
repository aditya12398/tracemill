import { EventExport } from './event-export'
import type { Comparison, Dimension, GroupRow } from './group-comparison'

export type Format = 'md' | 'csv' | 'json'

type Cell = string | number | null

const TOO_FEW = 'too few'
const DASH = '—'
const FIGURES = ['harness', 'model', 'problem_class', 'tasks', 'finished_tasks', 'finish_rate', 'loops_per_task', 'rework_per_task', 'detours_per_task', 'steps_to_finish']

/** Prints a group comparison as a markdown table, CSV or JSON. Pure: the report reuses it. */
export class GroupFormat {
  static of(c: Comparison, by: Dimension, format: Format, label: (side: string) => string = (side) => side): string {
    const lead = by === 'harness' || by === 'model' ? [] : [by]
    const names = [...lead, ...FIGURES]
    const rows = c.rows.map((r: GroupRow) => [...(lead.length > 0 ? [label(r.side)] : []), ...GroupFormat.cells(r, format)])
    if (format === 'md') return GroupFormat.markdown(names, rows)
    if (format === 'csv') return GroupFormat.csv(names, rows)
    return GroupFormat.json(names, rows)
  }

  private static cells(r: GroupRow, format: Format): Cell[] {
    const empty: Cell = format === 'md' ? DASH : format === 'csv' ? '' : null
    const shape = (v: number | null, md: (x: number) => string): Cell => {
      if (r.too_few) return TOO_FEW
      if (v === null) return empty
      if (format === 'md') return md(v)
      return format === 'json' ? GroupFormat.round(v) : String(GroupFormat.round(v))
    }
    const perTask = (v: number | null): Cell => shape(v, (x) => x.toFixed(2))
    const detours = r.loops_only && format === 'md' && !r.too_few && r.detours_per_task !== null
      ? `${r.detours_per_task.toFixed(2)} (loops only)`
      : perTask(r.detours_per_task)
    return [
      r.harness, r.model, r.problem_class, r.tasks, r.finished_tasks,
      shape(r.finish_rate, (x) => `${Math.round(x * 100)}%`),
      perTask(r.loops_per_task),
      perTask(r.rework_per_task),
      detours,
      shape(r.steps_to_finish, (x) => String(GroupFormat.round(x))),
    ]
  }

  private static markdown(names: string[], rows: Cell[][]): string {
    const line = (cells: Cell[]): string => `| ${cells.map((c) => GroupFormat.escape(String(c ?? ''))).join(' | ')} |`
    return [line(names), `| ${names.map(() => '---').join(' | ')} |`, ...rows.map(line)].join('\n')
  }

  private static csv(names: string[], rows: Cell[][]): string {
    const line = (cells: Cell[]): string => cells.map((c) => EventExport.cell(String(c ?? ''))).join(',')
    return `${[line(names), ...rows.map(line)].join('\n')}\n`
  }

  private static json(names: string[], rows: Cell[][]): string {
    return `${JSON.stringify(rows.map((cells) => Object.fromEntries(names.map((name, i) => [name, cells[i]]))), null, 2)}\n`
  }

  /** a pipe would end the cell and a line break would end the row */
  private static escape(text: string): string {
    return text.replace(/\r\n|\r|\n/g, ' ').replace(/\|/g, '\\|')
  }

  private static round(x: number): number {
    return Math.round(x * 10000) / 10000
  }
}
