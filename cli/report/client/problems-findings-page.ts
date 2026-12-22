import type { ProcessEvent } from '../../../hooks/process/event'
import type { Flag } from '../../../hooks/process/analysis/flags'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import { Dom } from '../../viewer/client/dom'
import { FindingWords } from '../../viewer/client/finding-words'
import { FlagsView } from '../../viewer/client/flags-view'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import {
  ALLOWED_FRICTION_SET,
  PROBLEMS_WORDS,
  type AllowedFrictionKind,
  type FindingCategory,
} from './words/problems-words'

const W = PROBLEMS_WORDS.findings

interface FindingRow {
  id: string
  category: Exclude<FindingCategory, 'all'>
  frictionKind?: AllowedFrictionKind
  kindLabel: string
  dotClass: string
  tool: string
  commandHead: string
  reason: string
  sessionLabel: string
  time: string
  ts: number
  whatItIs: string
  howComputed: string
  eventIds: string[]
}

export class ProblemsFindingsPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)

    const sessionLabels = ProblemsFindingsPage.sessionShortLabels(ctx.events)
    const frictionRows = ProblemsFindingsPage.buildFrictionRows(ctx.events, sessionLabels)
    const flagRows = ProblemsFindingsPage.buildFlagRows(
      FlagsView.findings(ctx.events, ctx.data.config),
      ctx.events,
      sessionLabels,
    )
    const allRows = [...frictionRows, ...flagRows].sort((a, b) => b.ts - a.ts)

    const axisParam = ctx.route.query?.axis?.toLowerCase()
    const allowedByAxis = axisParam ? W.axisCategories[axisParam] : undefined
    const kindParam = ctx.route.query?.kind as FindingCategory | undefined

    let activeCategory: FindingCategory = kindParam && ['all', 'friction', 'rework', 'loop', 'off_track', 'high_cost'].includes(kindParam)
      ? kindParam
      : allowedByAxis
        ? 'all'
        : 'friction'
    let showAll = false
    let selectedId: string | null = null

    const counts: Record<FindingCategory, number> = {
      all: allRows.length,
      friction: frictionRows.length,
      rework: allRows.filter((r) => r.category === 'rework').length,
      loop: allRows.filter((r) => r.category === 'loop').length,
      off_track: allRows.filter((r) => r.category === 'off_track').length,
      high_cost: allRows.filter((r) => r.category === 'high_cost').length,
    }

    const pCount = frictionRows.filter((r) => r.frictionKind === 'permission_denial').length
    const hCount = frictionRows.filter((r) => r.frictionKind === 'hook_block').length
    const tCount = frictionRows.filter((r) => r.frictionKind === 'tool_error').length

    const pillRow = Dom.el('div', { class: 'tm-pill-row', role: 'group', 'aria-label': 'Finding filters' })
    const tableHost = Dom.el('div', { class: 'tm-findings-table-host' })
    const sideHost = Dom.el('aside', { class: 'tm-findings-side' })

    const eventById = new Map<string, ProcessEvent>(ctx.events.map((e) => [e.id, e]))

    const draw = (): void => {
      Dom.clear(pillRow)
      const pills: Array<{ key: FindingCategory; label: string }> = [
        { key: 'all', label: `All ${counts.all}` },
        { key: 'friction', label: `Friction ${counts.friction}` },
        { key: 'rework', label: `Rework ${counts.rework}` },
        { key: 'loop', label: `Loop ${counts.loop}` },
        { key: 'off_track', label: `Off track ${counts.off_track}` },
        { key: 'high_cost', label: `High cost ${counts.high_cost}` },
      ]
      for (const pill of pills) {
        const btn = Dom.el('button', {
          type: 'button',
          class: activeCategory === pill.key ? 'tm-btn-subtle active' : 'tm-btn-subtle',
          'aria-pressed': String(activeCategory === pill.key),
        }, pill.label)
        btn.addEventListener('click', () => {
          activeCategory = pill.key
          showAll = false
          selectedId = null
          draw()
        })
        pillRow.appendChild(btn)
      }

      const filtered = allRows.filter((r) => {
        if (allowedByAxis && !allowedByAxis.includes(r.category)) return false
        if (activeCategory === 'all') return true
        return r.category === activeCategory
      })

      Dom.clear(tableHost)
      Dom.clear(sideHost)

      if (filtered.length === 0) {
        const msg = activeCategory === 'friction' ? W.zeroFriction : W.zeroFindings
        tableHost.appendChild(Dom.el('p', { class: 'tm-empty-note' }, msg))
        return
      }

      const activeRow = filtered.find((r) => r.id === selectedId) ?? filtered[0]
      selectedId = activeRow.id

      const visible = showAll ? filtered : filtered.slice(0, W.pageSize)
      const tbody = Dom.el('tbody', {})
      for (const row of visible) {
        const tr = Dom.el('tr', {
          class: row.id === activeRow.id ? 'tm-finding-row selected' : 'tm-finding-row',
          ...(row.frictionKind ? { 'data-friction-kind': row.frictionKind } : {}),
        },
          Dom.el('td', {}, Dom.el('span', { class: row.dotClass }), row.kindLabel),
          Dom.el('td', {}, row.tool),
          Dom.el('td', { class: 'tm-mono' }, row.commandHead),
          Dom.el('td', { class: 'tm-muted' }, row.reason),
          Dom.el('td', {}, row.sessionLabel),
          Dom.el('td', { class: 'tm-mono tm-muted' }, row.time))
        tr.addEventListener('click', () => {
          selectedId = row.id
          draw()
        })
        tbody.appendChild(tr)
      }

      const table = Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {},
          Dom.el('th', {}, 'Kind'),
          Dom.el('th', {}, 'Tool'),
          Dom.el('th', {}, 'Command head'),
          Dom.el('th', {}, 'Reason'),
          Dom.el('th', {}, 'Session'),
          Dom.el('th', {}, 'Time'))),
        tbody)
      tableHost.appendChild(table)

      if (!showAll && filtered.length > W.pageSize) {
        const more = Dom.el('button', { type: 'button', class: 'tm-btn-link tm-findings-more' },
          `Showing the ${W.pageSize} most recent of ${filtered.length}. Show all ${filtered.length}`)
        more.addEventListener('click', () => {
          showAll = true
          draw()
        })
        tableHost.appendChild(more)
      }

      ProblemsFindingsPage.renderDetail(sideHost, activeRow, eventById)
    }

    host.appendChild(pillRow)

    if (axisParam && allowedByAxis) {
      host.appendChild(Dom.el('div', { class: 'tm-banner info', role: 'status' },
        Dom.el('span', {}, `Filtered for score axis: ${W.axisFilterLabels[axisParam] ?? axisParam} (${axisParam}).`),
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('problems', 'findings') }, W.clearFilter)))
    }

    host.appendChild(Dom.el('h2', { class: 'tm-page-h' },
      `${frictionRows.length} blocked steps: ${pCount} permission denials, ${hCount} hook blocks, ${tCount} tool errors.`))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' }, W.sub))

    draw()

    host.appendChild(Dom.el('div', { class: 'tm-grid-2 tm-findings-layout' }, tableHost, sideHost))
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.retryNote))
    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(ProblemsFindingsPage.renderAudit(ctx.data.evidenceAudit))
  }

  private static buildFrictionRows(events: ProcessEvent[], sessionLabels: Map<string, string>): FindingRow[] {
    const rows: FindingRow[] = []
    const byId = new Map(events.map((e) => [e.id, e]))
    for (const e of events) {
      if (e.event_type !== 'friction') continue
      if (!e.friction_kind || !ALLOWED_FRICTION_SET.has(e.friction_kind)) continue
      const call = byId.get(FailureEcho.callId(e.id))
      const fk = e.friction_kind as AllowedFrictionKind
      const dotClass = fk === 'permission_denial' ? 'tm-dot warn' : fk === 'hook_block' ? 'tm-dot accent' : 'tm-dot bad'
      rows.push({
        id: `friction:${e.id}`,
        category: 'friction',
        frictionKind: fk,
        kindLabel: W.kindLabels[fk],
        dotClass,
        tool: e.raw_tool || call?.raw_tool || 'Tool',
        commandHead: e.command_head || e.file_paths[0] || call?.command_head || call?.file_paths[0] || '—',
        reason: e.intent || e.hook_decision?.reason || e.permission?.rule || FailureEcho.reason(call?.error_kind) || W.kindDescriptions[fk],
        sessionLabel: sessionLabels.get(e.session_id) ?? 'S1',
        time: new Date(e.ts).toISOString().slice(11, 19),
        ts: e.ts,
        whatItIs: W.kindDescriptions[fk],
        howComputed: W.kindRules[fk],
        eventIds: [e.id],
      })
    }
    return rows
  }

  private static buildFlagRows(flags: Flag[], events: ProcessEvent[], sessionLabels: Map<string, string>): FindingRow[] {
    const eventById = new Map<string, ProcessEvent>(events.map((e) => [e.id, e]))
    return flags.map((f): FindingRow => {
      const category: Exclude<FindingCategory, 'all'> =
        f.kind === 'rework' ? 'rework'
          : f.kind === 'loop' ? 'loop'
            : f.kind === 'high_cost' ? 'high_cost'
              : 'off_track'
      const firstEv = f.evidence.map((id) => eventById.get(id)).find(Boolean)
      const dotClass = category === 'loop' || category === 'rework' ? 'tm-dot bad' : category === 'high_cost' ? 'tm-dot warn' : 'tm-dot accent'
      return {
        id: `flag:${f.id}`,
        category,
        kindLabel: FlagsView.kindLabel(f.kind),
        dotClass,
        tool: firstEv?.raw_tool || f.kind,
        commandHead: firstEv?.command_head || firstEv?.file_paths[0] || f.label,
        reason: FindingWords.of(f),
        sessionLabel: firstEv ? (sessionLabels.get(firstEv.session_id) ?? 'S1') : '—',
        time: new Date(f.at).toISOString().slice(11, 19),
        ts: f.at,
        whatItIs: FindingWords.of(f),
        howComputed: `Rule: detected ${FlagsView.kindLabel(f.kind).toLowerCase()} from recorded process events (${FlagsView.measure(f)}). No model.`,
        eventIds: f.evidence.slice(0, 5),
      }
    })
  }

  private static renderDetail(host: HTMLElement, row: FindingRow, eventById: Map<string, ProcessEvent>): void {
    host.appendChild(Dom.el('h3', { class: 'tm-page-h' }, W.whyTitle))
    host.appendChild(Dom.el('p', { class: 'tm-mono tm-muted' }, `${row.kindLabel} · ${row.tool} · ${row.commandHead}`))

    host.appendChild(Dom.el('h4', { class: 'tm-pop-title' }, W.whatItIs))
    host.appendChild(Dom.el('p', { class: 'tm-muted' }, row.whatItIs))

    host.appendChild(Dom.el('h4', { class: 'tm-pop-title' }, W.howComputed))
    host.appendChild(Dom.el('p', { class: 'tm-muted' }, row.howComputed))

    host.appendChild(Dom.el('h4', { class: 'tm-pop-title' }, W.eventsBehind))
    const evList = Dom.el('div', { class: 'tm-finding-events' })
    for (const id of row.eventIds.slice(0, 5)) {
      const ev = eventById.get(id)
      const outcome = ev?.outcome?.status ?? 'unknown'
      const outcomeCls = outcome === 'ok' ? 'tm-good' : outcome === 'fail' ? 'tm-bad' : 'tm-muted'
      evList.appendChild(Dom.el('a', {
        class: 'tm-pop-link',
        href: ReportRouter.link('work', 'event', id),
      },
        Dom.el('span', { class: 'tm-mono tm-muted' }, ev ? new Date(ev.ts).toISOString().slice(11, 19) : row.time),
        Dom.el('strong', {}, ev?.raw_tool || row.tool),
        Dom.el('span', { class: 'tm-mono' }, ev?.command_head || ev?.file_paths[0] || row.commandHead),
        Dom.el('span', { class: outcomeCls }, outcome)))
    }
    host.appendChild(evList)
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' },
      Dom.el('a', {
        class: 'tm-btn-link',
        href: row.eventIds.length > 0
          ? ReportRouter.link('work', 'tasks', undefined, { ids: row.eventIds.join(',') })
          : ReportRouter.link('work', 'tasks'),
      }, W.openInTasks)))
  }

  private static renderAudit(audit: { shown: number; total: number; missing: string[] }): HTMLElement {
    const kids: (Node | string)[] = [
      Dom.el('h3', { class: 'tm-pop-title' }, W.auditTitle),
      Dom.el('p', { class: 'tm-muted' }, `${audit.shown} of ${audit.total} viewer blocks show their evidence.`),
    ]
    for (const name of audit.missing) {
      kids.push(Dom.el('p', { class: 'tm-audit-missing' },
        Dom.el('span', { class: 'tm-dot warn' }),
        `${name}: no evidence yet. Logged as work item.`))
    }
    return Dom.el('section', { class: 'tm-evidence-audit' }, ...kids)
  }

  private static sessionShortLabels(events: ProcessEvent[]): Map<string, string> {
    const order = new Map<string, number>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      if (!order.has(e.session_id)) order.set(e.session_id, order.size + 1)
    }
    return new Map([...order].map(([id, n]) => [id, `S${n}`]))
  }
}
