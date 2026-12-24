export type BenchmarkKind = 'percent' | 'minutes'

export interface BenchmarkInfo {
  id: string
  name: string
  metric: string
  kind: BenchmarkKind
  description: string
  source_url: string
}

export interface BenchmarkPoint {
  id: string
  benchmark: string
  subject: string
  value: number
  metric: string
  kind: BenchmarkKind
  date: string
  source_url: string
  demo: boolean
  verified_on?: string
  note?: string
  /** the published range of the value, in words */
  range?: string
}

export interface BenchmarkFile {
  schema: 1
  data_version: string
  generated: string
  benchmarks: BenchmarkInfo[]
  points: BenchmarkPoint[]
}

export interface BenchmarkLoadResult {
  file: BenchmarkFile | null
  points: BenchmarkPoint[]
  errors: string[]
}

export interface UserResult {
  id: string
  label: string
  kind: BenchmarkKind
  value: number
  n: number
  benchmarkId?: string
}

export type Relation = 'below' | 'near' | 'above'

export interface BenchmarkComparison {
  user: UserResult
  point: BenchmarkPoint
  benchmark: BenchmarkInfo
  delta: number
  relation: Relation
  demo: boolean
  caveats: string[]
}
