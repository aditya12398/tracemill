import type { CapturePage, ThemeName } from './capture-page'

export interface ParsedScreenName {
  board: number
  name: string
  state: string
  theme: ThemeName
}

const FILE_RE = /^(\d{2})-([a-z0-9_]+)-([a-z0-9_]+)-(light|dark)\.png$/
const PART_RE = /^[a-z0-9_]+$/

export class Naming {
  static file(page: Pick<CapturePage, 'board' | 'name' | 'state'>, theme: string): string {
    if (!Number.isInteger(page.board) || page.board < 0 || page.board > 99) {
      throw new Error(`invalid board number: ${page.board}`)
    }
    if (!PART_RE.test(page.name)) {
      throw new Error(`invalid page name "${page.name}": must match ${PART_RE}`)
    }
    if (!PART_RE.test(page.state)) {
      throw new Error(`invalid page state "${page.state}": must match ${PART_RE}`)
    }
    if (theme !== 'light' && theme !== 'dark') {
      throw new Error(`invalid theme "${theme}": expected "light" or "dark"`)
    }
    const nn = String(page.board).padStart(2, '0')
    return `${nn}-${page.name}-${page.state}-${theme}.png`
  }

  static parse(file: string): ParsedScreenName | null {
    const m = FILE_RE.exec(file)
    if (!m) return null
    return {
      board: Number(m[1]),
      name: m[2],
      state: m[3],
      theme: m[4] as ThemeName,
    }
  }
}
