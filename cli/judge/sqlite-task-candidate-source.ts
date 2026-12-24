import { existsSync } from 'node:fs'

import { JudgeText } from './judge-text'
import { ProjectTaskJobs, type TaskRef } from './project-task-jobs'
import type { TaskCandidate, TaskCandidateSource } from './task-candidate-source'
import { taskIdOf } from './task-mark'

/** the logs' own conclusions, in three groups the pick takes turns through: a set of only easy tasks would prove little */
const GROUP: Record<string, number> = { committed: 0, passed: 0, failing: 1, corrected: 1, none: 2 }

/** random ended tasks of every project: finished, failing and undecided in turn, from the sessions with the fewest marks first. What the logs concluded is not passed on, so it cannot sway the user. */
export class SqliteTaskCandidateSource implements TaskCandidateSource {
  constructor(private readonly dbPath: string) {}

  candidates(exclude: Set<string>, count: number): TaskCandidate[] {
    const jobs = this.jobs()
    const perSession = new Map<string, number>()
    const taken = (r: TaskRef): number => perSession.get(r.sessionId) ?? 0
    const take = (r: TaskRef): void => { perSession.set(r.sessionId, taken(r) + 1) }
    const groups: TaskRef[][] = [[], [], []]
    for (const r of SqliteTaskCandidateSource.shuffled(jobs.refs(null))) {
      if (exclude.has(taskIdOf(r))) take(r)
      else groups[GROUP[r.outcome] ?? 2]!.push(r)
    }
    const out: TaskCandidate[] = []
    for (let turn = 0; out.length < count && groups.some((g) => g.length > 0); turn++) {
      const group = groups[turn % groups.length]!
      if (group.length === 0) continue
      const best = group.reduce((at, r, i) => (taken(r) < taken(group[at]!) ? i : at), 0)
      const [ref] = group.splice(best, 1)
      take(ref!)
      out.push(SqliteTaskCandidateSource.candidate(jobs, ref!))
    }
    return out
  }

  find(id: string): TaskCandidate | null {
    const jobs = this.jobs()
    const ref = jobs.refs(null).find((r) => taskIdOf(r) === id)
    return ref === undefined ? null : SqliteTaskCandidateSource.candidate(jobs, ref)
  }

  private jobs(): ProjectTaskJobs {
    if (!existsSync(this.dbPath)) throw new Error('no trajectory database yet: run migrate first')
    return new ProjectTaskJobs(this.dbPath)
  }

  private static candidate(jobs: ProjectTaskJobs, ref: TaskRef): TaskCandidate {
    return { project: JudgeText.clean(ref.project), harness: ref.harness, input: jobs.input(ref) }
  }

  private static shuffled(list: TaskRef[]): TaskRef[] {
    return list.map((r) => ({ r, at: Math.random() })).sort((a, b) => a.at - b.at).map((x) => x.r)
  }
}
