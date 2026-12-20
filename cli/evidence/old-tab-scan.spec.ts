import { describe, expect, test } from 'bun:test'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'

import { OldTabScan } from './old-tab-scan'

describe('OldTabScan.find', () => {
  test('L-09: each old-name link form gives one hit', () => {
    const forms = [
      '<a href="#timeline">Open</a>',
      '<a>Timeline</a>',
      '<button>Hotspots</button>',
      '<div role="tab">Flags</div>',
      '<div data-tab="Proposals">x</div>',
    ]
    for (const html of forms) {
      expect(OldTabScan.find(html).length).toBe(1)
    }
  })

  test('L-09: prose, the mapping note and new-name pages give no hits', () => {
    expect(OldTabScan.find('<p>The old Timeline tab is now Work, Tasks.</p>')).toEqual([])
    expect(OldTabScan.find('<span data-old-name-ok>Timeline → Tasks</span>')).toEqual([])
    expect(OldTabScan.find('<a data-old-name-ok href="#timeline">Timeline</a>')).toEqual([])
    expect(OldTabScan.find('<nav><a href="#overview">Overview</a><a href="#work">Work</a><a>Score</a><a>Problems</a><a>Compare</a></nav>')).toEqual([])
  })
})

describe('OldTabScan.scanFile', () => {
  test('a missing file gives an empty list', async () => {
    expect(await OldTabScan.scanFile(new MemoryFileStore(), '/site/missing.html')).toEqual([])
  })

  test('a stored page with one bad link gives one hit', async () => {
    const files = new MemoryFileStore()
    await files.write('/site/index.html', '<nav><a href="#overview">Overview</a><a href="#hotspots">Hotspots</a></nav><p>Score</p>')
    const hits = await OldTabScan.scanFile(files, '/site/index.html')
    expect(hits.length).toBe(1)
    expect(hits[0].name).toBe('Hotspots')
  })
})
