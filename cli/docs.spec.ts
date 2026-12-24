import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { ConfigKeys } from '../hooks/process/settings/config-keys'
import { MissingBaselineError, refreshDocScreens, SCREEN_MAP } from '../scripts/refresh-doc-screens'

const REPO = resolve(import.meta.dir, '..')
const README_PATH = join(REPO, 'README.md')
const GUIDE_PATH = join(REPO, 'docs', 'guide.md')
const CONFIG_PATH = join(REPO, 'docs', 'configuration.md')
const PRIVACY_PATH = join(REPO, 'docs', 'privacy.md')
const MAIN_PATH = join(REPO, 'cli', 'main.ts')
const REGISTER_PATH = join(REPO, 'hooks', 'register.tsx')
const TRACEMILL_CMD_PATH = join(REPO, 'hooks', 'tracemill-command.ts')
const SCREENS_DIR = join(REPO, 'docs', 'screens')

const OLD_TAB_NAMES = ['Graph', 'Timeline', 'Variants', 'Flags', 'Checks', 'Agent runs', 'Usage', 'Proposals', 'Hotspots']
const NEW_REQUIRED_HEADINGS = [
  'Overview',
  'Score',
  'Benchmarks',
  'How the score is worked out',
  'Work',
  'Flow',
  'Tasks',
  'Paths',
  'Helpers',
  'Cost',
  'Troubleshoot',
  'Mistakes',
  'Growth',
  'How it works now',
  'Evidence',
  'Files',
  'Compare',
  'Before and after',
  'Compare setups',
]
const FORBIDDEN_PLAIN_WORDS = ['percentile', 'Wilson', 'state-space', 'state graph', 'reference curve', 'precision']
const LONG_WORD_ALLOW = new Set([
  'documentation',
  'configuration',
  'reliability',
  'autonomy',
  'efficiency',
  'recommendations',
  'troubleshooting',
  'compatibility',
  'trajectories',
  'understanding',
  'straightforward',
  'automatically',
  'unclassified',
])

const read = (p: string): string => readFileSync(p, 'utf8')

function extractUsageLines(): string[] {
  const src = read(MAIN_PATH)
  const block = /const USAGE = \[([\s\S]*?)\]\.join/.exec(src)
  expect(block).not.toBeNull()
  const lines: string[] = []
  for (const m of block![1].matchAll(/'(  bun cli\/main\.ts [^']+)'/g)) {
    lines.push(m[1].trim())
  }
  expect(lines.length).toBeGreaterThan(10)
  return lines
}

function extractCliSection(md: string): string {
  const start = md.indexOf('## CLI')
  expect(start).toBeGreaterThan(-1)
  const rest = md.slice(start + 6)
  const next = rest.search(/\n## /)
  return next === -1 ? rest : rest.slice(0, next)
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
}

function headingSlugs(md: string): Set<string> {
  const slugs = new Set<string>()
  let inCode = false
  for (const line of md.split('\n')) {
    if (line.startsWith('```')) {
      inCode = !inCode
      continue
    }
    if (inCode) continue
    const m = /^#{1,6}\s+(.+)$/.exec(line)
    if (m) slugs.add(slugifyHeading(m[1]))
  }
  return slugs
}

function stripSection(md: string, headingMatch: RegExp): { inside: string; outside: string } {
  const lines = md.split('\n')
  let inTarget = false
  let targetLevel = 0
  const inside: string[] = []
  const outside: string[] = []
  let inCode = false
  for (const line of lines) {
    if (line.startsWith('```')) {
      inCode = !inCode
    }
    const h = !inCode ? /^(#{1,6})\s+(.+)$/.exec(line) : null
    if (h) {
      const level = h[1].length
      if (inTarget && level <= targetLevel) {
        inTarget = false
      }
      if (!inTarget && headingMatch.test(h[2])) {
        inTarget = true
        targetLevel = level
      }
    }
    if (inTarget) inside.push(line)
    else outside.push(line)
  }
  return { inside: inside.join('\n'), outside: outside.join('\n') }
}

describe('docs scan (Task 36)', () => {
  test('1. every USAGE command appears in configuration.md ## CLI and its word appears in README.md', () => {
    const usageLines = extractUsageLines()
    const configCli = extractCliSection(read(CONFIG_PATH))
    const readme = read(README_PATH)

    const missingInConfig: string[] = []
    const missingInReadme: string[] = []

    for (const line of usageLines) {
      const tokens = line.replace(/^bun cli\/main\.ts\s+/, '').split(/\s+/)
      const cmd = tokens[0]
      const twoWord = tokens[1] && ['applied', 'mark', 'test', 'show', 'draw', 'run', 'status', 'experiments', 'outcomes'].includes(tokens[1])
        ? `${cmd} ${tokens[1]}`
        : null

      if (twoWord) {
        if (!configCli.includes(`bun cli/main.ts ${twoWord}`)) {
          missingInConfig.push(`bun cli/main.ts ${twoWord}`)
        }
      } else if (!configCli.includes(`bun cli/main.ts ${cmd}`)) {
        missingInConfig.push(`bun cli/main.ts ${cmd}`)
      }

      if (!new RegExp(`\\b${cmd}\\b`).test(readme)) {
        missingInReadme.push(cmd)
      }
    }

    expect(missingInConfig).toEqual([])
    expect([...new Set(missingInReadme)]).toEqual([])
  })

  test('2. /process-view and /tracemill forms appear in README.md and configuration.md', () => {
    const registerSrc = read(REGISTER_PATH)
    const cmdSrc = read(TRACEMILL_CMD_PATH)
    const readme = read(README_PATH)
    const config = read(CONFIG_PATH)

    expect(registerSrc).toContain("name: 'process-view'")
    expect(registerSrc).toContain("name: 'tracemill'")

    expect(readme).toContain('/process-view')
    expect(readme).toContain('/tracemill')
    expect(config).toContain('/process-view')
    expect(config).toContain('/process-view <project>')
    expect(config).toContain('/tracemill')
    expect(config).toContain('/tracemill <setting> <value>')
    expect(config).toContain('/tracemill judge claude')

    // Every judge mode referenced in TracemillCommand help/comment must be documented.
    expect(cmdSrc).toContain('judge hosted')
    expect(cmdSrc).toContain('judge endpoint')
    expect(config).toContain('judge hosted')
    expect(config).toContain('judge endpoint')
    expect(config).toContain('--confirm-send-data')
  })

  test('3. every key in ConfigKeys.names() appears in the key table of configuration.md', () => {
    const config = read(CONFIG_PATH)
    const tableLines = config.split('\n').filter((l) => l.startsWith('|'))
    const missing = ConfigKeys.names().filter((k) => !tableLines.some((l) => l.includes(`\`${k}\``)))
    expect(missing).toEqual([])
  })

  test('4. no old tab name used as link/heading/tab outside the moved-tabs table; all new tabs and sections exist as headings in guide.md', () => {
    const docs = [
      { name: 'README.md', text: read(README_PATH) },
      { name: 'docs/guide.md', text: read(GUIDE_PATH) },
      { name: 'docs/configuration.md', text: read(CONFIG_PATH) },
      { name: 'docs/privacy.md', text: read(PRIVACY_PATH) },
    ]
    const problems: string[] = []
    const oldAlt = OLD_TAB_NAMES.join('|')
    const linkTextRe = new RegExp(`\\[(${oldAlt})\\](?:\\(|\\[)`, 'gi')
    const anchorTargetRe = /#(?:graph|timeline|variants|flags|checks|agent-runs|usage|proposals|hotspots)(?:-[a-z0-9-]*)?(?=[)\s"])/gi
    const headingOldRe = new RegExp(`^#{1,4}\\s+(?:${oldAlt})(?:\\s*:|\\s*$)`, 'gim')
    const oldTabPhraseRe = new RegExp(`\\b(?:${oldAlt})\\s+tab\\b`, 'gi')

    for (const doc of docs) {
      for (const m of doc.text.matchAll(linkTextRe)) {
        problems.push(`${doc.name}: old tab link text "${m[1]}"`)
      }
      for (const m of doc.text.matchAll(anchorTargetRe)) {
        problems.push(`${doc.name}: old tab anchor "${m[0]}"`)
      }
      for (const m of doc.text.matchAll(headingOldRe)) {
        problems.push(`${doc.name}: old tab heading "${m[0].trim()}"`)
      }
      const checkText = doc.name === 'docs/guide.md'
        ? stripSection(doc.text, /^If a tab moved$/i).outside
        : doc.text
      for (const m of checkText.matchAll(oldTabPhraseRe)) {
        problems.push(`${doc.name}: old tab phrase "${m[0]}"`)
      }
    }

    const guideHeadings = [...read(GUIDE_PATH).matchAll(/^#{2,4}\s+(.+)$/gm)].map((m) => m[1].trim())
    for (const required of NEW_REQUIRED_HEADINGS) {
      const found = guideHeadings.some((h) => h === required || h.startsWith(`${required}:`) || h.startsWith(`${required} `) || h.endsWith(` and ${required}`))
      if (!found) problems.push(`docs/guide.md: missing heading for "${required}"`)
    }

    expect(problems).toEqual([])
  })

  test('5. relative links and anchors resolve; README screen images match docs/screens/ once refreshed', () => {
    const mdFiles = [README_PATH, ...readdirSync(join(REPO, 'docs')).filter((f) => f.endsWith('.md')).map((f) => join(REPO, 'docs', f))]
    const broken: string[] = []

    for (const file of mdFiles) {
      const text = read(file)
      let inCode = false
      for (const line of text.split('\n')) {
        if (line.startsWith('```')) {
          inCode = !inCode
          continue
        }
        if (inCode) continue
        for (const m of line.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
          const target = m[1].trim().split(/\s+/)[0]
          if (/^https?:\/\//.test(target) || target.startsWith('mailto:')) continue
          const [rel, anchor] = target.split('#')
          const resolved = rel ? resolve(dirname(file), rel) : file
          if (!existsSync(resolved)) {
            broken.push(`${file}: missing link target "${target}"`)
            continue
          }
          if (anchor && resolved.endsWith('.md')) {
            const slugs = headingSlugs(read(resolved))
            if (!slugs.has(anchor.toLowerCase())) {
              broken.push(`${file}: missing anchor "#${anchor}" in ${rel || file}`)
            }
          }
        }
      }
    }

    const readme = read(README_PATH)
    const rawScreenRefs = [...readme.matchAll(/docs\/screens\/([a-z0-9-]+\.png)/g)].map((m) => m[1])
    const uniqueRefs = [...new Set(rawScreenRefs)].sort()
    const expectedDests = SCREEN_MAP.map((e) => e.dest).sort()
    expect(uniqueRefs).toEqual(expectedDests)

    const onDisk = readdirSync(SCREENS_DIR).filter((f) => f.endsWith('.png')).sort()
    const pendingRefresh = onDisk.includes('proposals.png') && !onDisk.includes('score.png')
    if (!pendingRefresh) {
      // Once refresh-doc-screens.ts has run, enforce strict 1:1 presence on disk.
      expect(onDisk).toEqual(expectedDests)
    }

    expect(broken).toEqual([])
  })

  test('5b. README pictures exist here and are shown from the tag of this version, so npm and GitHub show the same ones', () => {
    const { version } = JSON.parse(read(join(REPO, 'package.json'))) as { version: string }
    const pictures = [...read(README_PATH).matchAll(/(?:src|srcset|href)="([^"]+\.(?:png|gif))"/g)].map((m) => m[1])
    expect(pictures.length).toBeGreaterThan(10)
    const base = `https://raw.githubusercontent.com/ytann/tracemill/v${version}/`
    expect(pictures.filter((p) => !p.startsWith(base) || !existsSync(join(REPO, p.slice(base.length))))).toEqual([])
  })

  test('6. privacy.md and README.md contain required disclosures including Windows is untested', () => {
    const privacy = read(PRIVACY_PATH)
    const readme = read(README_PATH)

    for (const phrase of [
      'trajectories.db',
      'errors.log',
      '--confirm-send-data',
      'forget',
      'claude -p',
      'The judge is off until you say yes',
      'whether the last test passed and whether a commit was made',
      'https://api.typesafe.ai',
      'task-marks.json',
      'backups',
      'marked steps',
      'Windows is untested',
    ]) {
      expect(privacy).toContain(phrase)
    }

    expect(readme).toContain('Windows is untested')
  })

  test('7. plain words rule holds in README.md and guide.md main text', () => {
    const readme = read(README_PATH)
    const guideOutside = stripSection(read(GUIDE_PATH), /in detail/i).outside
    const violations: string[] = []

    for (const word of FORBIDDEN_PLAIN_WORDS) {
      const re = new RegExp(`\\b${word.replace('-', '[-\\s]')}\\b`, 'i')
      if (re.test(readme)) violations.push(`README.md contains "${word}"`)
      if (re.test(guideOutside)) violations.push(`docs/guide.md (outside "in detail") contains "${word}"`)
    }

    // Check first prose paragraph of each section in guide.md has no word > 14 letters not in allow-list.
    let inCode = false
    let needFirstPara = false
    let sectionName = 'top'
    for (const line of guideOutside.split('\n')) {
      if (line.startsWith('```')) {
        inCode = !inCode
        continue
      }
      if (inCode) continue
      const h = /^#{2,4}\s+(.+)$/.exec(line)
      if (h) {
        sectionName = h[1].trim()
        needFirstPara = true
        continue
      }
      if (needFirstPara && line.trim() !== '' && !line.startsWith('|') && !line.startsWith('-') && !line.startsWith('1.')) {
        const cleaned = line.replace(/`[^`]+`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '')
        for (const w of cleaned.matchAll(/\b[A-Za-z]{15,}\b/g)) {
          if (!LONG_WORD_ALLOW.has(w[0].toLowerCase())) {
            violations.push(`docs/guide.md (${sectionName}): word > 14 letters "${w[0]}"`)
          }
        }
        needFirstPara = false
      }
    }

    expect(violations).toEqual([])
  })

  test('8. refresh-doc-screens.ts copies mapped baselines and removes unreferenced PNGs', () => {
    const root = mkdtempSync(join(tmpdir(), 'tm-screens-unit-'))
    const from = join(root, 'from')
    const to = join(root, 'to')
    try {
      const map = [
        { dest: 'overview.png', source: '03-overview-default-light.png' },
        { dest: 'score.png', source: '04-score-default-light.png' },
      ]
      expect(() => refreshDocScreens(from, to, map)).toThrow(MissingBaselineError)

      const fsMk = require('node:fs').mkdirSync
      fsMk(from, { recursive: true })
      fsMk(to, { recursive: true })
      writeFileSync(join(from, '03-overview-default-light.png'), 'PNG-OVERVIEW')
      writeFileSync(join(from, '04-score-default-light.png'), 'PNG-SCORE')
      writeFileSync(join(to, 'proposals.png'), 'OLD')
      writeFileSync(join(to, 'keep.txt'), 'NOTE')

      const res = refreshDocScreens(from, to, map)
      expect(res.copied).toEqual(['overview.png', 'score.png'])
      expect(res.removed).toEqual(['proposals.png'])
      expect(readFileSync(join(to, 'overview.png'), 'utf8')).toBe('PNG-OVERVIEW')
      expect(readFileSync(join(to, 'score.png'), 'utf8')).toBe('PNG-SCORE')
      expect(existsSync(join(to, 'proposals.png'))).toBe(false)
      expect(existsSync(join(to, 'keep.txt'))).toBe(true)

      // Missing one baseline fails before mutating `to`.
      rmSync(join(from, '04-score-default-light.png'))
      expect(() => refreshDocScreens(from, to, map)).toThrow(/04-score-default-light\.png/)
      expect(existsSync(join(to, 'overview.png'))).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('9. markdown shape: single H1 at top, no trailing spaces, no long lines outside tables/code', () => {
    const docs = [
      { name: 'README.md', path: README_PATH, allowHtmlH1: true },
      { name: 'docs/guide.md', path: GUIDE_PATH, allowHtmlH1: false },
      { name: 'docs/configuration.md', path: CONFIG_PATH, allowHtmlH1: false },
      { name: 'docs/privacy.md', path: PRIVACY_PATH, allowHtmlH1: false },
    ]
    const issues: string[] = []

    for (const doc of docs) {
      const lines = read(doc.path).split('\n')
      const firstNonEmpty = lines.find((l) => l.trim() !== '') ?? ''
      const okStart = firstNonEmpty.startsWith('# ') || (doc.allowHtmlH1 && firstNonEmpty.startsWith('<h1'))
      if (!okStart) issues.push(`${doc.name}: does not start with an H1 heading`)

      let inCode = false
      let h1Count = 0
      lines.forEach((line, i) => {
        if (line.startsWith('```')) {
          inCode = !inCode
          return
        }
        if (line.endsWith(' ') || line.endsWith('\t')) {
          issues.push(`${doc.name}:${i + 1}: trailing whitespace`)
        }
        if (!inCode && line.startsWith('# ')) h1Count++
        if (!inCode && !line.startsWith('|') && !line.startsWith('<td') && line.length > 400) {
          issues.push(`${doc.name}:${i + 1}: line longer than 400 chars (${line.length})`)
        }
      })
      if (doc.allowHtmlH1) {
        if (h1Count > 0) issues.push(`${doc.name}: extra markdown H1 alongside HTML H1`)
      } else if (h1Count !== 1) {
        issues.push(`${doc.name}: expected 1 H1, found ${h1Count}`)
      }
    }

    expect(issues).toEqual([])
  })
})
