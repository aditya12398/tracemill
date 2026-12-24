import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { ReportRouter } from './report-router'
import { DRAWER_WORDS, FlowText } from './words/flow-words'
import { PAGE_WORDS } from './words/page-words'
import type { FlowStepSummary } from './work-flow-model'

type SectionKey = 'intents' | 'failed' | 'paths' | 'findings'

const INITIAL_FAILED_ROWS = 3

/** Right-column step detail drawer matching Penpot board 12. */
export class StepDetailDrawer {
  static render(host: HTMLElement, step: FlowStepSummary, onClose: () => void): void {
    const openState: Record<SectionKey, boolean> = {
      intents: false,
      failed: step.failed > 0,
      paths: false,
      findings: false,
    }
    let showAllFailed = false

    const draw = (): void => {
      Dom.clear(host)
      const panel = Dom.el('aside', {
        class: 'tm-step-drawer',
        'data-evidence-meaning': 'step-detail-drawer',
        style: 'background: transparent; border-left: 1px solid var(--hairline); padding: 4px 0 4px 24px; color: var(--ink); display: flex; flex-direction: column; gap: 14px;',
      })

      // Header
      const closeBtn = Dom.el('button', {
        type: 'button',
        class: 'tm-hdr-btn',
        'data-control': 'close-step-detail',
        'aria-label': DRAWER_WORDS.closeLabel,
        style: 'background: transparent; color: var(--muted); border: 0; font-size: 18px; cursor: pointer; padding: 2px 6px;',
      }, '×')
      closeBtn.addEventListener('click', () => onClose())

      const titleRow = Dom.el('div', {
        style: 'display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;',
      },
      Dom.el('h2', {
        style: 'margin: 0; font-size: 22px; font-weight: 700; color: var(--ink); line-height: 1.2;',
      }, step.label),
      closeBtn)

      const header = Dom.el('div', {
        'data-evidence-meaning': 'step-detail-header',
        style: 'display: flex; flex-direction: column; gap: 4px;',
      },
      titleRow,
      Dom.el('p', {
        style: 'margin: 0; font-size: 13px; color: var(--muted);',
      }, FlowText.drawerSubline(step.count, step.failed, step.loops)))
      panel.appendChild(header)

      // 3 Stats
      const stats = Dom.el('div', {
        'data-evidence-meaning': 'step-detail-stats',
        style: 'display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; padding: 8px 0 12px; border-bottom: 1px solid var(--hairline);',
      },
      StepDetailDrawer.stat(Format.count(step.count), DRAWER_WORDS.events),
      StepDetailDrawer.stat(FlowText.avgTimeValue(step.avgMs), DRAWER_WORDS.averageTime),
      // most logs record tokens per reply, so a step with none was not measured
      StepDetailDrawer.stat(step.tokensOut > 0 ? Format.count(step.tokensOut) : PAGE_WORDS.notMeasured, DRAWER_WORDS.tokensOut))
      panel.appendChild(stats)

      // Section 1: What it was trying to do
      panel.appendChild(StepDetailDrawer.section(
        'intents',
        'step-detail-intents',
        DRAWER_WORDS.intentsTitle,
        openState.intents,
        () => {
          openState.intents = !openState.intents
          draw()
        },
        () => {
          if (step.intents.length === 0) {
            return [Dom.el('p', { style: 'margin: 4px 0 0; font-size: 12px; color: var(--muted);' }, DRAWER_WORDS.noIntents)]
          }
          return step.intents.map((intent) =>
            Dom.el('div', { style: 'font-size: 12px; color: var(--ink); padding: 4px 0;' }, intent),
          )
        },
      ))

      // Section 2: Failed or repeated (<f>)
      panel.appendChild(StepDetailDrawer.section(
        'failed',
        'step-detail-failed',
        FlowText.failedSectionTitle(step.failed),
        openState.failed,
        () => {
          openState.failed = !openState.failed
          draw()
        },
        () => {
          if (step.failedItems.length === 0) {
            return [Dom.el('p', { style: 'margin: 4px 0 0; font-size: 12px; color: var(--muted);' }, DRAWER_WORDS.noFailed)]
          }
          const visible = showAllFailed ? step.failedItems : step.failedItems.slice(0, INITIAL_FAILED_ROWS)
          const rows: HTMLElement[] = visible.map((item) =>
            Dom.el('div', {
              'data-failed-row': item.id,
              style: 'display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: baseline; padding: 5px 0 5px 10px; font-size: 12px;',
            },
            Dom.el('code', {
              class: 'tm-mono',
              style: 'color: var(--ink); font-size: 12px;',
            }, item.command),
            Dom.el('span', { style: 'color: var(--muted); overflow: hidden; text-overflow: ellipsis;' }, item.reason),
            Dom.el('span', { style: 'color: var(--muted); font-size: 11px; white-space: nowrap;' }, `${item.session} ${item.time}`)),
          )
          if (!showAllFailed && step.failedItems.length > INITIAL_FAILED_ROWS) {
            const moreBtn = Dom.el('button', {
              type: 'button',
              class: 'tm-btn-link',
              'data-control': 'show-all-failed',
              style: 'background: transparent; border: 0; color: var(--accent); font-size: 12px; padding: 6px 0 2px 10px; cursor: pointer; text-align: left;',
            }, FlowText.showAllFailed(step.failed))
            moreBtn.addEventListener('click', () => {
              showAllFailed = true
              draw()
            })
            rows.push(moreBtn)
          }
          return rows
        },
      ))

      // Section 3: Paths through this step
      panel.appendChild(StepDetailDrawer.section(
        'paths',
        'step-detail-paths',
        DRAWER_WORDS.pathsTitle,
        openState.paths,
        () => {
          openState.paths = !openState.paths
          draw()
        },
        () => {
          if (step.paths.length === 0) {
            return [Dom.el('p', { style: 'margin: 4px 0 0; font-size: 12px; color: var(--muted);' }, DRAWER_WORDS.noPaths)]
          }
          return step.paths.map((p) =>
            Dom.el('div', {
              style: 'display: flex; justify-content: space-between; gap: 12px; padding: 4px 0 4px 10px; font-size: 12px;',
            },
            Dom.el('span', { style: 'color: var(--ink);' }, p.path),
            Dom.el('span', { style: 'color: var(--muted); white-space: nowrap;' }, String(p.count))),
          )
        },
      ))

      // Section 4: Findings
      panel.appendChild(StepDetailDrawer.section(
        'findings',
        'step-detail-findings',
        DRAWER_WORDS.findingsTitle,
        openState.findings,
        () => {
          openState.findings = !openState.findings
          draw()
        },
        () => {
          if (step.findings.length === 0) {
            return [Dom.el('p', { style: 'margin: 4px 0 0; font-size: 12px; color: var(--muted);' }, DRAWER_WORDS.noFindings)]
          }
          return step.findings.map((f) =>
            Dom.el('div', {
              style: 'display: flex; gap: 8px; align-items: baseline; padding: 4px 0 4px 10px; font-size: 12px;',
            },
            Dom.el('span', { style: 'color: var(--bad); font-weight: 600;' }, f.kind),
            Dom.el('span', { style: 'color: var(--ink);' }, f.text)),
          )
        },
      ))

      // Primary CTA
      const cta = Dom.el('a', {
        class: 'tm-btn-primary',
        href: ReportRouter.link('work', 'tasks', undefined, { step: step.id }),
        'data-evidence-meaning': 'step-detail-cta',
        style: 'display: flex; align-items: center; justify-content: center; width: 100%; height: 36px; margin-top: 4px; background: var(--accent); color: var(--page); border-radius: 6px; font-size: 13px; font-weight: 700; text-decoration: none;',
      }, FlowText.openEventsLabel(step.count))
      panel.appendChild(cta)

      panel.appendChild(Dom.el('p', {
        style: 'margin: 2px 0 0; font-size: 12px; color: var(--muted);',
      }, DRAWER_WORDS.footerHint))

      host.appendChild(panel)
    }

    draw()
  }

  private static stat(value: string, label: string): HTMLElement {
    return Dom.el('div', { style: 'display: flex; flex-direction: column; gap: 2px;' },
      Dom.el('span', { style: 'font-size: 22px; font-weight: 700; color: var(--ink); line-height: 1.2;' }, value),
      Dom.el('span', { style: 'font-size: 11px; color: var(--muted);' }, label))
  }

  private static section(
    key: SectionKey,
    meaning: string,
    title: string,
    expanded: boolean,
    onToggle: () => void,
    body: () => HTMLElement[],
  ): HTMLElement {
    const glyph = expanded ? '▾' : '▸'
    const btn = Dom.el('button', {
      type: 'button',
      'data-section-toggle': key,
      'aria-expanded': String(expanded),
      style: 'appearance: none; background: transparent; border: 0; padding: 4px 0; width: 100%; text-align: left; color: var(--accent); font-size: 13px; font-weight: 600; cursor: pointer;',
    }, `${glyph} ${title}`)
    btn.addEventListener('click', onToggle)

    const wrap = Dom.el('div', {
      'data-evidence-meaning': meaning,
      style: 'padding-bottom: 10px; border-bottom: 1px solid var(--hairline); display: flex; flex-direction: column; gap: 4px;',
    }, btn)

    if (expanded) {
      const content = Dom.el('div', { 'data-section-body': key })
      for (const child of body()) content.appendChild(child)
      wrap.appendChild(content)
    }
    return wrap
  }
}
