/** `text`: a line added to a file of rules; `before` is a hash. `guards`: a guard file replaced, `before` and `after` whole. `twin`: the same line was there already */
export type Install =
  | { v: 1; ts: number; op: 'install'; key: string; kind: 'text'; id: string; path: string; added: string; bullet: string; heading: string; before: string; twin: boolean }
  | { v: 1; ts: number; op: 'install'; key: string; kind: 'guards'; id: string; path: string; caseName: string; what: string; before: string | null; after: string }

/** `done`: the install was written. `undoing`: an undo is about to write. `undo`: it is gone. `kept`: that undo could not write */
export const MARKS = ['done', 'undoing', 'undo', 'kept'] as const
export type Mark = (typeof MARKS)[number]

/** one line of installs.jsonl. `to`, with `undoing`: the hash of what the file is about to become */
export type InstallRecord = Install | { v: 1; ts: number; op: Mark; key: string; to?: string }

/** `cut`: what was cut off half way, so that it is not known whether the install is in the file; null when it is */
export interface Standing { install: Install; cut: 'install' | 'undo' | null; to?: string }
