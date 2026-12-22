/** one line of installs.jsonl. `text`: a line added to a file of rules. `guards`: a guard file replaced, `before` and `after` whole */
export type InstallRecord =
  | { v: 1; ts: number; op: 'install'; key: string; kind: 'text'; id: string; path: string; added: string; bullet: string; heading: string; before: string }
  | { v: 1; ts: number; op: 'install'; key: string; kind: 'guards'; id: string; path: string; caseName: string; what: string; before: string | null; after: string }
  | { v: 1; ts: number; op: 'undo'; key: string }

export type Install = Extract<InstallRecord, { op: 'install' }>
