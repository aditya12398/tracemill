import { ErrorKinds, type ErrorKind } from '../../hooks/process/error-kind'
import type { GapPart } from '../harness/harness-data'
import type { MistakePattern } from './mistake-miner'

const PHRASES: Record<GapPart, string> = {
  tool: 'a safer tool for this step',
  check: 'a check that runs before this step',
  guard: 'a guard that explains the rule earlier',
  context: 'the right command or permission, known in advance',
  unknown: 'not clear from the logs',
  'model-limit': 'not clear from the logs',
}

const ADVICE: Partial<Record<ErrorKind, string>> = {
  file_not_read: 'a guard that reads the file before an edit',
  text_not_found: 'a guard that reads the file again before an edit',
  file_changed: 'a guard that reads the file again before an edit',
  text_not_unique: 'an edit tool that asks for more surrounding text',
  not_found: "a map of the project's files, given at the start",
  module_not_found: 'the command that finds the modules (install them, or run from the right folder; in Python often PYTHONPATH=.), known in advance',
  command_not_found: 'the list of installed commands, given at the start',
  too_large: 'a read tool that pages large files by itself',
  timeout: 'a time limit and a background run for slow commands',
  tests_failed: 'a check that runs right after each edit',
  type_error: 'a check that runs right after each edit',
  syntax: 'a check that runs right after each edit',
  bad_input: 'a script with the right options built in',
}

/** what is likely missing for one mistake: specific when its error kind is known, else the part's phrase */
export class GapAdvice {
  static for(m: MistakePattern, part: GapPart): string {
    const errorKind = m.signature.split('|')[5] ?? ''
    const specific = ErrorKinds.known(errorKind) ? ADVICE[errorKind] : undefined
    return specific ?? PHRASES[part]
  }
}
