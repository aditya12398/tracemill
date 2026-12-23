import { Dom } from '../../viewer/client/dom'
import type { Fact, FactId } from '../facts/fact'
import { FactFormat } from '../facts/fact-format'
import { FactTemplate } from '../facts/fact-template'

/** Renders fact templates into the page: every figure is a span carrying data-fact, so pages can be checked against each other. */
export class FactText {
  static nodes(template: string, facts: ReadonlyMap<FactId, Fact>): Node[] {
    return FactTemplate.parts(template, facts).map((p) => ('fact' in p ? FactText.span(p.fact) : document.createTextNode(p.text)))
  }

  /** an element holding the filled template */
  static el(tag: string, attrs: Record<string, string>, template: string, facts: ReadonlyMap<FactId, Fact>): HTMLElement {
    return Dom.el(tag, attrs, ...FactText.nodes(template, facts))
  }

  /** the same inside an SVG text element: figures become tspans carrying data-fact */
  static svgNodes(template: string, facts: ReadonlyMap<FactId, Fact>): Node[] {
    return FactTemplate.parts(template, facts).map((p) => ('fact' in p
      ? Dom.svg('tspan', { 'data-fact': p.fact.id }, document.createTextNode(p.text))
      : document.createTextNode(p.text)))
  }

  static span(fact: Fact): HTMLElement {
    return Dom.el('span', { 'data-fact': fact.id }, FactFormat.figure(fact))
  }
}
