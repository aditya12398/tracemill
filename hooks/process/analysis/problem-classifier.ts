export type ProblemClass = 'bugfix' | 'feature' | 'refactor' | 'test' | 'docs' | 'ops' | 'general'
export const PROBLEM_CLASSES: ProblemClass[] = ['bugfix', 'feature', 'refactor', 'test', 'docs', 'ops', 'general']

/** Facts about one task, already gathered by the caller. */
export interface TaskSignals {
  request: string        // the request text, '' when none
  inherited: boolean     // the text is from an earlier task of the session
  edited: string[]       // paths the task edited or wrote (may repeat)
  commands: string[]     // "head sub" or "head", one per shell call
  ranTests: boolean
}

export interface Classified { problem_class: ProblemClass; reason: string }

/** Request words per class, in the order classes are tried. Each list is in priority order. */
const REQUEST_WORDS: [ProblemClass, string[]][] = [
  ['bugfix', ['fix', 'bug', 'broken', 'error', 'crash', 'failing', 'fails', 'wrong', 'not working', 'does nothing']],
  ['refactor', ['refactor', 'rename', 'clean up', 'simplify', 'restructure', 'tidy']],
  ['test', ['test', 'tests', 'coverage']],
  ['docs', ['docs', 'readme', 'documentation', 'changelog']],
  ['ops', ['deploy', 'release', 'publish', 'install', 'config', 'pipeline', 'push', 'version']],
  ['feature', ['add', 'implement', 'build', 'create', 'support']],
]

const OPS_HEADS = new Set(['wrangler', 'vercel', 'netlify', 'fly', 'kubectl', 'terraform', 'docker'])
const OPS_SUBS = new Set(['deploy', 'publish', 'push'])
const TEST_DIRS = new Set(['test', 'tests', '__tests__'])
const DOC_EXT = /\.(md|mdx|rst|adoc)$/
const OPS_DIRS = new Set(['.github', '.gitlab', 'ci'])
const OPS_NAMES = /^(Dockerfile|docker-compose.*|Makefile|package\.json|tsconfig\.json)$/
const OPS_EXT = /\.(yml|yaml|toml|ini|env)$/

interface FileKind { label: 'test' | 'docs' | 'ops'; noun: string; test: (path: string) => boolean }

/** Edited-file kinds, in the order they are tried. */
const FILE_KINDS: FileKind[] = [
  {
    label: 'test',
    noun: 'tests',
    test: (p) => {
      const parts = p.split('/')
      const name = parts[parts.length - 1]
      return parts.slice(0, -1).some((d) => TEST_DIRS.has(d))
        || /\.(test|spec)\.[^./]+$/.test(name)
        || /^test_.*\.py$/.test(name)
        || /_test\.py$/.test(name)
        || /_test\.go$/.test(name)
    },
  },
  {
    label: 'docs',
    noun: 'docs',
    test: (p) => DOC_EXT.test(p) || p.split('/').slice(0, -1).includes('docs'),
  },
  {
    label: 'ops',
    noun: 'config',
    test: (p) => {
      const parts = p.split('/')
      const name = parts[parts.length - 1]
      return parts.slice(0, -1).some((d) => OPS_DIRS.has(d)) || OPS_NAMES.test(name) || OPS_EXT.test(name)
    },
  },
]

/** Decides a task's problem class from ready facts. Same input, same answer. */
export class ProblemClassifier {
  static classify(s: TaskSignals): Classified {
    const fromRequest = ProblemClassifier.fromRequest(s)
    if (fromRequest) return fromRequest
    const fromFiles = ProblemClassifier.fromFiles(s.edited)
    if (fromFiles) return fromFiles
    const fromCommands = ProblemClassifier.fromCommands(s)
    if (fromCommands) return fromCommands
    return { problem_class: 'general', reason: 'general: no rule matched' }
  }

  private static fromRequest(s: TaskSignals): Classified | null {
    if (s.request === '') return null
    for (const [cls, words] of REQUEST_WORDS) {
      for (const word of words) {
        const pattern = new RegExp(`\\b${word.split(' ').join('\\s+')}\\b`, 'i')
        if (pattern.test(s.request)) {
          const said = s.inherited ? 'earlier request said' : 'prompt said'
          return { problem_class: cls, reason: `${cls}: ${said} "${word}"` }
        }
      }
    }
    return null
  }

  private static fromFiles(edited: string[]): Classified | null {
    const paths = [...new Set(edited)]
    if (paths.length === 0) return null
    for (const kind of FILE_KINDS) {
      const count = paths.filter(kind.test).length
      if (count * 2 > paths.length) {
        return { problem_class: kind.label, reason: `${kind.label}: ${count} of ${paths.length} edited files are ${kind.noun}` }
      }
    }
    return null
  }

  private static fromCommands(s: TaskSignals): Classified | null {
    const ops = s.commands.find((c) => {
      const [head, sub] = c.split(' ')
      return OPS_HEADS.has(head) || OPS_SUBS.has(sub)
    })
    if (ops !== undefined) return { problem_class: 'ops', reason: `ops: ran ${ops}` }
    if (s.ranTests && s.edited.length === 0) return { problem_class: 'test', reason: 'test: ran tests and edited nothing' }
    return null
  }
}
