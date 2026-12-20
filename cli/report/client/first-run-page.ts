import { Dom } from '../../viewer/client/dom'
import { CopyCommandBox } from './copy-command-box'
import { HealthBanners } from './health-banners'
import type { PageContext } from './page-registry'
import { FIRST_RUN_WORDS } from './words/first-run-words'

function hasHealthBanner(node: { children?: ArrayLike<unknown>; getAttribute?: (k: string) => string | null; attributes?: Record<string, string> }): boolean {
  const attr = node.attributes?.['data-health-banner'] ?? node.getAttribute?.('data-health-banner')
  if (attr !== undefined && attr !== null) return true
  const kids = node.children
  if (!kids) return false
  for (let i = 0; i < kids.length; i++) {
    if (hasHealthBanner(kids[i] as typeof node)) return true
  }
  return false
}

/** First run page (Penpot board 25) shown when no events have been recorded yet. */
export class FirstRunPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const page = Dom.el('section', { class: 'tm-first-run', 'aria-label': FIRST_RUN_WORDS.heading })

    const needsHealth = Boolean(ctx.data.health?.logUnreadable || ctx.data.health?.recorderOff)
    if (needsHealth && !hasHealthBanner(host as unknown as Parameters<typeof hasHealthBanner>[0])) {
      const bannersHost = Dom.el('div', { class: 'tm-first-health' })
      HealthBanners.render(bannersHost, ctx.data)
      page.appendChild(bannersHost)
    }

    page.appendChild(Dom.el('h2', { class: 'tm-page-h' }, FIRST_RUN_WORDS.heading))
    page.appendChild(Dom.el('p', { class: 'tm-page-sub' }, FIRST_RUN_WORDS.subtitle))

    const mainCol = Dom.el('div', { class: 'tm-first-main' })

    const stepsSection = Dom.el('div', { class: 'tm-first-block' })
    stepsSection.appendChild(Dom.el('h3', { class: 'tm-first-h' }, FIRST_RUN_WORDS.stepsHeading))
    stepsSection.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    const stepsList = Dom.el('ol', { class: 'tm-first-steps' })
    FIRST_RUN_WORDS.steps.forEach((step, idx) => {
      stepsList.appendChild(
        Dom.el(
          'li',
          { class: 'tm-first-step' },
          Dom.el('span', { class: 'tm-first-step-num' }, String(idx + 1)),
          Dom.el('span', { class: 'tm-first-step-text' }, step),
        ),
      )
    })
    stepsSection.appendChild(stepsList)
    mainCol.appendChild(stepsSection)

    const cmdSection = Dom.el('div', { class: 'tm-first-block' })
    cmdSection.appendChild(Dom.el('h3', { class: 'tm-first-h' }, FIRST_RUN_WORDS.commandsHeading))
    cmdSection.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    for (const item of FIRST_RUN_WORDS.commands) {
      cmdSection.appendChild(
        Dom.el(
          'div',
          { class: 'tm-first-cmd-item' },
          Dom.el('div', { class: 'tm-first-cmd-label' }, item.label),
          CopyCommandBox.render(item.command(ctx.data.caseName)),
        ),
      )
    }
    mainCol.appendChild(cmdSection)

    const sideCol = Dom.el('aside', { class: 'tm-first-side' })
    sideCol.appendChild(Dom.el('h3', { class: 'tm-first-h' }, FIRST_RUN_WORDS.previewHeading))
    sideCol.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    const previewList = Dom.el('ul', { class: 'tm-first-preview' })
    for (const line of FIRST_RUN_WORDS.preview) {
      previewList.appendChild(Dom.el('li', { class: 'tm-muted' }, line))
    }
    sideCol.appendChild(previewList)
    sideCol.appendChild(Dom.el('p', { class: 'tm-first-footer tm-muted' }, FIRST_RUN_WORDS.footer))

    page.appendChild(Dom.el('div', { class: 'tm-grid-2' }, mainCol, sideCol))
    host.appendChild(page)
  }
}
