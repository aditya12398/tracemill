import type { FileStore } from '../../hooks/process/file-store'

export interface OldTabHit {
  name: string
  where: string                  // 'link text' or 'link target'
  context: string                // the matched element's text, cut to 80 code points
}

const NAMES = ['Timeline', 'Hotspots', 'Proposals', 'Flags']
const MAX_CONTEXT = 80
/** the mapping note on the Method page: its elements are not links and are skipped */
const OK_MARK = /<([a-zA-Z][\w-]*)\b[^>]*\bdata-old-name-ok\b[^>]*>[\s\S]*?<\/\1\s*>/gi
/** every opening tag; group 1 tag name, 2 attributes. Nested elements are visited too. */
const OPEN = /<([a-zA-Z][\w-]*)\b([^>]*)>/g
const ATTR = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g
const TARGET_ATTRS = new Set(['href', 'data-tab', 'data-target', 'aria-controls'])
const TARGET = /^#?(timeline|hotspots|proposals|flags)\b/i
const TAB_ROLE = /\brole\s*=\s*["']tab["']/

/** Finds old tab names used as links. Regular expressions over the HTML text; no DOM. */
export class OldTabScan {
  static find(html: string): OldTabHit[] {
    const hits: OldTabHit[] = []
    const page = html.replace(OK_MARK, '')
    for (const match of page.matchAll(OPEN)) {
      const [whole, tag, attrs] = match
      const text = plain(innerOf(page, match.index + whole.length, tag))
      const linkish = tag.toLowerCase() === 'a' || tag.toLowerCase() === 'button' || TAB_ROLE.test(attrs)
      const byText = linkish ? nameIn(text) : null
      if (byText) {
        hits.push({ name: byText, where: 'link text', context: cut(text) })
        continue
      }
      const byTarget = targetIn(attrs)
      if (byTarget) hits.push({ name: byTarget, where: 'link target', context: cut(text) })
    }
    return hits
  }

  static async scanFile(files: FileStore, path: string): Promise<OldTabHit[]> {
    const html = await files.read(path)
    return html === null ? [] : OldTabScan.find(html)
  }
}

/** the HTML between an opening tag and its closing tag; '' when there is none */
function innerOf(page: string, start: number, tag: string): string {
  const rest = page.slice(start)
  const close = new RegExp(`</${tag}\\s*>`, 'i').exec(rest)
  return close ? rest.slice(0, close.index) : ''
}

function plain(html: string): string {
  return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
}

function nameIn(text: string): string | null {
  return NAMES.find(name => new RegExp(`\\b${name}\\b`).test(text)) ?? null
}

function targetIn(attrs: string): string | null {
  for (const attr of attrs.matchAll(ATTR)) {
    if (!TARGET_ATTRS.has(attr[1].toLowerCase())) continue
    const value = attr[2] ?? attr[3] ?? attr[4] ?? ''
    const found = TARGET.exec(value)
    if (found) return NAMES.find(name => name.toLowerCase() === found[1].toLowerCase()) ?? null
  }
  return null
}

function cut(text: string): string {
  return Array.from(text).slice(0, MAX_CONTEXT).join('')
}
