import { existsSync, realpathSync } from 'node:fs'
import { isAbsolute, normalize, relative, resolve, sep } from 'node:path'

import { GuardRuleReader } from '../../hooks/process/guard/guard-rule-reader'
import type { TaskSet } from '../harness/run-record'
import type { LabHarness, LabPlan, LabTask } from './lab-plan'

const SETS: TaskSet[] = ['learn', 'check', 'sealed']
const MIN_MS = 1000
const MAX_MS = 2 * 60 * 60 * 1000

/** reads a plan file; every refusal is one plain sentence naming the field; task dirs come back absolute */
export class LabPlanReader {
  static read(text: string, baseDir: string): LabPlan {
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw new Error('The plan is not valid JSON.')
    }
    const p = LabPlanReader.object(raw, 'plan')
    if (p.v !== 1) throw new Error('v must be 1.')
    const name = LabPlanReader.text(p.name, 'name')
    if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error('name must use letters, digits, dot, dash or underscore.')
    if (!Number.isInteger(p.seed)) throw new Error('seed must be a whole number.')
    if (!Number.isInteger(p.repeats) || (p.repeats as number) < 1 || (p.repeats as number) > 50) throw new Error('repeats must be a whole number from 1 to 50.')
    const timeoutMs = LabPlanReader.ms(p.timeoutMs, 'timeoutMs')
    const checkTimeoutMs = LabPlanReader.ms(p.checkTimeoutMs, 'checkTimeoutMs')
    const tasks = LabPlanReader.list(p.tasks, 'tasks').map((t, i) => LabPlanReader.task(t, `tasks[${i}]`, baseDir))
    const harnesses = LabPlanReader.list(p.harnesses, 'harnesses').map((h, i) => LabPlanReader.harness(h, `harnesses[${i}]`))
    LabPlanReader.uniqueIds(tasks.map((t) => t.id), 'task')
    LabPlanReader.uniqueIds(harnesses.map((h) => h.id), 'harness')
    if (new Set(harnesses.map((h) => h.model)).size > 1) throw new Error('lift needs the same model for every harness.')
    return { v: 1, name, seed: p.seed as number, repeats: p.repeats as number, timeoutMs, checkTimeoutMs, tasks, harnesses }
  }

  private static task(value: unknown, field: string, baseDir: string): LabTask {
    const t = LabPlanReader.object(value, field)
    const set = t.set
    if (!SETS.includes(set as TaskSet)) throw new Error(`${field}.set must be learn, check or sealed.`)
    return {
      id: LabPlanReader.text(t.id, `${field}.id`),
      set: set as TaskSet,
      dir: LabPlanReader.dir(t.dir, `${field}.dir`, baseDir),
      prompt: LabPlanReader.text(t.prompt, `${field}.prompt`),
      check: LabPlanReader.strings(t.check, `${field}.check`),
      protect: LabPlanReader.optionalList(t.protect, `${field}.protect`).map((x, i) => LabPlanReader.inCopy(x, `${field}.protect[${i}]`)),
    }
  }

  private static harness(value: unknown, field: string): LabHarness {
    const h = LabPlanReader.object(value, field)
    const env = LabPlanReader.object(h.env ?? {}, `${field}.env`)
    for (const [key, v] of Object.entries(env)) {
      if (typeof v !== 'string') throw new Error(`${field}.env.${key} must be text.`)
    }
    const harness: LabHarness = {
      id: LabPlanReader.text(h.id, `${field}.id`),
      model: LabPlanReader.text(h.model, `${field}.model`),
      command: LabPlanReader.strings(h.command, `${field}.command`),
      env: env as Record<string, string>,
    }
    if (h.ready !== undefined) harness.ready = LabPlanReader.strings(h.ready, `${field}.ready`)
    if (h.guard !== undefined) {
      const guard = GuardRuleReader.parse(h.guard)
      if (guard === null) throw new Error(`${field}.guard is not a guard Tracemill can read.`)
      harness.guard = guard
    }
    return harness
  }

  /** a task dir is relative and stays inside the plan folder, also through a symlink; returned absolute */
  private static dir(value: unknown, field: string, baseDir: string): string {
    const d = LabPlanReader.text(value, field)
    if (isAbsolute(d)) throw new Error(`${field} must be a relative path inside the plan folder.`)
    const full = resolve(baseDir, d)
    if (LabPlanReader.leaves(full, baseDir)) throw new Error(`${field} must stay inside the plan folder.`)
    if (existsSync(full) && LabPlanReader.leaves(realpathSync(full), realpathSync(baseDir))) throw new Error(`${field} must stay inside the plan folder, also through a symlink.`)
    return full
  }

  private static inCopy(value: unknown, field: string): string {
    const p = LabPlanReader.text(value, field)
    const n = normalize(p)
    if (isAbsolute(p) || n === '..' || n.startsWith(`..${sep}`)) throw new Error(`${field} must stay inside the copy.`)
    return p
  }

  private static leaves(path: string, root: string): boolean {
    const rel = relative(root, path)
    return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)
  }

  private static uniqueIds(ids: string[], kind: string): void {
    if (new Set(ids).size !== ids.length) throw new Error(`duplicate ${kind} id.`)
  }

  private static ms(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_MS || value > MAX_MS) throw new Error(`${field} must be from 1 s to 2 h, in milliseconds.`)
    return value
  }

  private static object(value: unknown, field: string): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${field} must be an object.`)
    return value as Record<string, unknown>
  }

  private static list(value: unknown, field: string): unknown[] {
    if (!Array.isArray(value)) throw new Error(`${field} must be a list.`)
    if (value.length === 0) throw new Error(`${field} must not be empty.`)
    return value
  }

  private static optionalList(value: unknown, field: string): unknown[] {
    if (value === undefined) return []
    if (!Array.isArray(value)) throw new Error(`${field} must be a list.`)
    return value
  }

  private static strings(value: unknown, field: string): string[] {
    return LabPlanReader.list(value, field).map((v, i) => LabPlanReader.text(v, `${field}[${i}]`))
  }

  private static text(value: unknown, field: string): string {
    if (typeof value !== 'string' || value.trim() === '') throw new Error(`${field} must be text.`)
    return value
  }
}
