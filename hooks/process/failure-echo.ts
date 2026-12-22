import { ErrorKinds } from './error-kind'
import type { ProcessEvent } from './event'

const SUFFIX = ':err'
const WORDS: Record<string, string> = {
  file_not_read: 'the file was not read first', text_not_found: 'the text to replace was not there', text_not_unique: 'the text to replace was there more than once',
  file_changed: 'the file had changed', not_found: 'the file was not there', module_not_found: 'a module could not be found', command_not_found: 'the command is not installed', too_large: 'the file was too large to read',
  timeout: 'it took too long', permission: 'no permission', blocked: 'a hook blocked it', network: 'no connection', syntax: 'a syntax error', tests_failed: 'tests failed',
  type_error: 'type errors', bad_input: 'wrong options', cancelled: 'you stopped it', conflict: 'a merge conflict',
}

/** A failed call is logged twice: the call itself, and a friction event that only says what kind of failure it was. Counted once, it is the call. */
export class FailureEcho {
  static is(e: ProcessEvent): boolean {
    return e.event_type === 'friction' && e.id.endsWith(SUFFIX)
  }

  /** the id of the call a friction event is about; its own id when it stands alone */
  static callId(id: string): string {
    return id.endsWith(SUFFIX) ? id.slice(0, -SUFFIX.length) : id
  }

  /** why a call failed, in plain words; null when the log did not say */
  static reason(kind: string | undefined): string | null {
    return ErrorKinds.known(kind) ? WORDS[kind] ?? null : null
  }
}
