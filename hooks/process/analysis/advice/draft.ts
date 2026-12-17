import type { ProcessEvent } from '../../event'
import { StageName } from '../../stages/stage-name'
import type { Flag } from '../flags'

/** A rule before it is given an id and a status. */
export interface Draft {
  target: string
  text: string
  finding: string
  /** what was measured, for the card */
  desc: string
  /** the flags it was built from; empty when it was read straight from the events */
  flags: Flag[]
  /** the events behind it, when there are no flags to carry them */
  evidence?: string[]
}

export const ADVICE_TARGET = '~/.claude/CLAUDE.md'

/** The rules go into a file every project reads, so each one says which project it is about. */
export const inProject = (e: ProcessEvent): string => {
  const name = StageName.clean(e.case)
  return name === '' ? 'In this project' : `In the ${name} project`
}

export const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
