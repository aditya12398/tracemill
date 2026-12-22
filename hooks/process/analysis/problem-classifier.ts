import { RequestWord } from '../request-word'

export type ProblemClass = 'bugfix' | 'feature' | 'refactor' | 'test' | 'docs' | 'ops' | 'design' | 'research' | 'general'
export const PROBLEM_CLASSES: ProblemClass[] = ['bugfix', 'feature', 'refactor', 'test', 'docs', 'ops', 'design', 'research', 'general']

/** Facts about one task, already gathered by the caller. */
export interface TaskSignals {
  request: string        // the request text, '' when none
  /** the deciding word of a request that was stored cut short, see ProcessEvent.request_word */
  word?: string
  inherited: boolean     // the text is from an earlier task of the session
  edited: string[]       // paths the task edited or wrote (may repeat)
  commands: string[]     // "head sub" or "head", one per shell call
  ranTests: boolean
  /** the tool of every call, in order */
  tools?: string[]
}

export interface Classified { problem_class: ProblemClass; reason: string }

const MIN_STEPS = 3
/** Words that say less, tried last: a review can end in a fix. */
const ASKING_WORDS: [ProblemClass, string[]][] = [
  ['design', ['design', 'redesign', 'mockup', 'wireframe']],
  ['research', ['research', 'review', 'compare', 'explain', 'investigate', 'analyse', 'analyze', 'summarise', 'summarize', 'brainstorm', 'look into', 'find out']],
]

/** a real question; "can you ...?" asks for work */
const QUESTION = /^(?!\s*(?:can|could|would|will|please)\b)(?:\s*(?:what|why|how|which|where|when|who)\b|[\s\S]*\?\s*$)/i
const DESIGN_TOOL = /^mcp__.*(?:penpot|figma|sketch|canva).*__/i
const LOOK_TOOL = /^(?:Read|Grep|Glob|LS|WebSearch|WebFetch|ToolSearch|mcp__.*(?:context7|docs|search).*)$/i
const LOOK_COMMANDS = new Set(['cat', 'grep', 'rg', 'ls', 'head', 'tail', 'find', 'wc', 'tree', 'stat', 'which', 'pwd', 'cd', 'diff', 'git log', 'git status', 'git diff', 'git show', 'git branch', 'gh view', 'npm view'])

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
    const fromSteps = ProblemClassifier.fromSteps(s)
    if (fromSteps) return fromSteps
    const fromAsking = ProblemClassifier.fromAsking(s)
    if (fromAsking) return fromAsking
    return { problem_class: 'general', reason: 'general: no rule matched' }
  }

  private static fromRequest(s: TaskSignals): Classified | null {
    if (s.request === '') return null
    for (const [cls, words] of RequestWord.KINDS) {
      for (const word of words) {
        if (RequestWord.says(s.request, word)) {
          const said = s.inherited ? 'earlier request said' : 'prompt said'
          return { problem_class: cls, reason: `${cls}: ${said} "${word}"` }
        }
      }
    }
    const kind = RequestWord.kindOf(s.word)
    if (kind !== null) return { problem_class: kind, reason: `${kind}: ${s.inherited ? 'earlier request' : 'prompt'} said "${s.word}" further on` }
    return null
  }

  /** what the steps were, for a task whose words and files said nothing */
  private static fromSteps(s: TaskSignals): Classified | null {
    const tools = s.tools ?? []
    if (tools.length < MIN_STEPS || s.edited.length > 0) return null
    const design = tools.filter((t) => DESIGN_TOOL.test(t)).length
    if (design * 3 >= tools.length) return { problem_class: 'design', reason: `design: ${design} of ${tools.length} steps used a design tool` }
    if (s.ranTests || s.commands.some((c) => c === 'git commit')) return null
    const looked = tools.filter((t) => LOOK_TOOL.test(t)).length + s.commands.filter((c) => LOOK_COMMANDS.has(c) || LOOK_COMMANDS.has(c.split(' ')[0]!)).length
    if (looked * 2 <= tools.length) return null
    return { problem_class: 'research', reason: `research: ${looked} of ${tools.length} steps only looked, and nothing was changed` }
  }

  /** weaker words and questions: they decide only when nothing else did and no file was edited */
  private static fromAsking(s: TaskSignals): Classified | null {
    if ((s.tools ?? []).length === 0 || s.edited.length > 0 || s.commands.includes('git commit')) return null
    for (const [cls, words] of ASKING_WORDS) {
      const word = words.find((w) => RequestWord.says(s.request, w))
      if (word !== undefined) return { problem_class: cls, reason: `${cls}: ${s.inherited ? 'earlier request' : 'prompt'} said "${word}", and no file was edited` }
    }
    if (!s.inherited && QUESTION.test(s.request)) return { problem_class: 'research', reason: 'research: asked a question, and no file was edited' }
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
