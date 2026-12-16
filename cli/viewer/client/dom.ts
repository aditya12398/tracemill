const SVG_NS = 'http://www.w3.org/2000/svg'

export class Dom {
  static el(tag: string, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElement {
    const node = document.createElement(tag)
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
    for (const kid of kids) node.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid)
    return node
  }

  static svg(tag: string, attrs: Record<string, string> = {}, ...kids: Node[]): SVGElement {
    const node = document.createElementNS(SVG_NS, tag)
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
    for (const kid of kids) node.appendChild(kid)
    return node as SVGElement
  }

  static clear(n: Node): void {
    while (n.firstChild) n.removeChild(n.firstChild)
  }
}
