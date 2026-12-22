export type ErrorKind = 'file_not_read' | 'text_not_found' | 'text_not_unique' | 'file_changed' | 'not_found' | 'module_not_found' | 'command_not_found' | 'too_large' | 'timeout' | 'permission' | 'blocked' | 'network' | 'syntax' | 'tests_failed' | 'type_error' | 'bad_input' | 'cancelled' | 'conflict' | 'other'

export const ERROR_KINDS: readonly ErrorKind[] = ['file_not_read', 'text_not_found', 'text_not_unique', 'file_changed', 'not_found', 'module_not_found', 'command_not_found', 'too_large', 'timeout', 'permission', 'blocked', 'network', 'syntax', 'tests_failed', 'type_error', 'bad_input', 'cancelled', 'conflict', 'other']

const SAMPLE = 4000
const ANY = (words: string[]) => (text: string): boolean => words.some((w) => text.includes(w))
const HOOK_OUTCOME = ['blocked', 'denied', 'failed']

const MODULE = ANY(['modulenotfounderror', 'no module named', 'cannot find module', 'err_module_not_found'])
const LOAD_ERROR = ANY(['modulenotfounderror: no module named', 'error: cannot find module'])

/** the rules in order, first match wins; the text is lower case and only its ends are read */
const RULES: [ErrorKind, (text: string) => boolean][] = [
  ['module_not_found', MODULE],
  ['file_not_read', ANY(['has not been read yet'])],
  ['file_changed', ANY(['has been modified since', 'has been unexpectedly modified'])],
  ['text_not_found', ANY(['string to replace not found'])],
  ['text_not_unique', ANY(['matches of the string to replace'])],
  ['cancelled', ANY(["doesn't want to proceed", '[request interrupted'])],
  ['blocked', (text) => text.startsWith('<tool_use_error>blocked') || (text.includes('hook') && ANY(HOOK_OUTCOME)(text))],
  ['permission', ANY(['permission denied', 'permission for this action was denied', 'permission prompt timed out', 'permission to use', 'not allowed', 'eacces'])],
  ['command_not_found', ANY(['command not found', 'not recognized as an internal'])],
  ['too_large', ANY(['exceeds maximum allowed tokens', 'file content (', 'too large'])],
  ['timeout', (text) => /timed out|etimedout|timeouterror|timeout \d+ ?m?s exceeded/.test(text)],
  ['network', ANY(['econnrefused', 'enotfound', 'could not resolve host', 'connection refused', 'network is unreachable'])],
  ['conflict', ANY(['conflict (', 'merge conflict'])],
  ['type_error', (text) => /error ts\d+/.test(text)],
  ['syntax', ANY(['syntaxerror', 'syntax error', 'unexpected token', 'unexpected eof'])],
  ['not_found', ANY(['no such file or directory', 'enoent', 'does not exist'])],
  ['bad_input', ANY(['inputvalidationerror', 'no such tool available', 'invalid option', 'unrecognized option', 'usage:'])],
]

/** why a call failed, from its output; one word of a fixed list, so no output text is ever kept */
export class ErrorKinds {
  static of(output: string, testsFailed: boolean): ErrorKind {
    const text = ErrorKinds.sample(output).toLowerCase()
    // tests that could not even load their code say nothing about the code
    if (testsFailed) return LOAD_ERROR(text) ? 'module_not_found' : 'tests_failed'
    return RULES.find(([, match]) => match(text))?.[0] ?? 'other'
  }

  /** a kind worth keeping: one from the list that is not `other` */
  static known(kind: unknown): kind is ErrorKind {
    return typeof kind === 'string' && ERROR_KINDS.includes(kind as ErrorKind) && kind !== 'other'
  }

  private static sample(output: string): string {
    return output.length <= 2 * SAMPLE ? output : `${output.slice(0, SAMPLE)}\n${output.slice(-SAMPLE)}`
  }
}
