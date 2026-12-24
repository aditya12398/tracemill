import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import type { BenchmarkFile, BenchmarkInfo, BenchmarkKind, BenchmarkLoadResult, BenchmarkPoint } from './benchmark-types'

const MAX_BYTES = 1_048_576
const ID = /^[a-z0-9-]{1,60}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const CONTROL = /[\u0000-\u001f\u007f]/
const SPACE = /\s/
const MAX_URL = 300

export class BenchmarkLoader {
  private readonly path: string

  constructor(path: string = BenchmarkLoader.defaultPath()) {
    this.path = path
  }

  static defaultPath(): string {
    return join(import.meta.dir, 'benchmarks.json')
  }

  load(): BenchmarkLoadResult {
    const fail = (error: string): BenchmarkLoadResult => ({ file: null, points: [], errors: [error] })

    let size: number
    try {
      size = statSync(this.path).size
    } catch {
      return fail(`benchmark file not found: ${this.path}`)
    }
    if (size > MAX_BYTES) return fail('benchmark file too large')

    let text: string
    try {
      text = readFileSync(this.path, 'utf8')
    } catch {
      return fail('benchmark file could not be read')
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      return fail('benchmark file is not valid JSON')
    }
    if (!isRecord(parsed)) return fail('benchmark file is not an object')
    const doc = parsed
    if (doc.schema !== 1) return fail(`unsupported benchmark schema: ${String(doc.schema)}`)
    if (typeof doc.data_version !== 'string' || !isDate(doc.generated) || !Array.isArray(doc.benchmarks) || !Array.isArray(doc.points)) {
      return fail('benchmark file header is invalid')
    }

    const errors: string[] = []

    const benchmarks: BenchmarkInfo[] = []
    doc.benchmarks.forEach((item: unknown, i: number) => {
      try {
        const info = BenchmarkLoader.benchmark(item)
        if (benchmarks.some((b) => b.id === info.id)) throw new Error('duplicate id')
        benchmarks.push(info)
      } catch (e) {
        errors.push(`benchmark ${labelOf(item, i)}: ${(e as Error).message}`)
      }
    })

    const known = new Map<string, BenchmarkInfo>(benchmarks.map((b) => [b.id, b]))
    const points: BenchmarkPoint[] = []
    doc.points.forEach((item: unknown, i: number) => {
      try {
        const point = BenchmarkLoader.point(item, known)
        if (points.some((p) => p.id === point.id)) throw new Error('duplicate id')
        points.push(point)
      } catch (e) {
        errors.push(`point ${labelOf(item, i)}: ${(e as Error).message}`)
      }
    })

    const file: BenchmarkFile = {
      schema: 1,
      data_version: doc.data_version,
      generated: doc.generated,
      benchmarks,
      points,
    }
    return { file, points, errors }
  }

  private static benchmark(item: unknown): BenchmarkInfo {
    if (!isRecord(item)) throw new Error('not an object')
    return {
      id: id(item.id),
      name: text(item.name, 'name', 80),
      metric: text(item.metric, 'metric', 80),
      kind: kind(item.kind),
      description: text(item.description, 'description', 300),
      source_url: url(item.source_url),
    }
  }

  private static point(item: unknown, known: Map<string, BenchmarkInfo>): BenchmarkPoint {
    if (!isRecord(item)) throw new Error('not an object')
    const benchmark = typeof item.benchmark === 'string' ? known.get(item.benchmark) : undefined
    if (!benchmark) throw new Error('unknown benchmark')
    const pointKind = kind(item.kind)
    if (pointKind !== benchmark.kind) throw new Error('kind does not match benchmark')
    if (typeof item.demo !== 'boolean') throw new Error('demo must be true or false')
    if (item.demo === false && item.verified_on === undefined) throw new Error('demo false needs verified_on')

    const point: BenchmarkPoint = {
      id: id(item.id),
      benchmark: benchmark.id,
      subject: text(item.subject, 'subject', 120),
      value: value(item.value, pointKind),
      metric: text(item.metric, 'metric', 80),
      kind: pointKind,
      date: date(item.date, 'date'),
      source_url: url(item.source_url),
      demo: item.demo,
    }
    if (item.verified_on !== undefined) point.verified_on = date(item.verified_on, 'verified_on')
    if (item.note !== undefined) point.note = text(item.note, 'note', 200)
    if (item.range !== undefined) point.range = text(item.range, 'range', 60)
    return point
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

function labelOf(item: unknown, index: number): string {
  return isRecord(item) && typeof item.id === 'string' && ID.test(item.id) ? item.id : String(index)
}

function id(v: unknown): string {
  if (typeof v !== 'string' || !ID.test(v)) throw new Error('id is invalid')
  return v
}

function text(v: unknown, field: string, max: number): string {
  if (typeof v !== 'string' || v.length > max || CONTROL.test(v)) throw new Error(`${field} is invalid`)
  return v
}

function kind(v: unknown): BenchmarkKind {
  if (v !== 'percent' && v !== 'minutes') throw new Error('kind is invalid')
  return v
}

function value(v: unknown, k: BenchmarkKind): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('value is not a finite number')
  if (k === 'percent' && (v < 0 || v > 100)) throw new Error('value is outside 0 to 100')
  if (k === 'minutes' && (v <= 0 || v > 100000)) throw new Error('value is outside 0 to 100000 minutes')
  return v
}

function date(v: unknown, field: string): string {
  if (!isDate(v)) throw new Error(`${field} is not a calendar date`)
  return v
}

function url(v: unknown): string {
  if (typeof v !== 'string' || !v.startsWith('https://') || v.length > MAX_URL || SPACE.test(v) || CONTROL.test(v)) {
    throw new Error('source_url is invalid')
  }
  return v
}
