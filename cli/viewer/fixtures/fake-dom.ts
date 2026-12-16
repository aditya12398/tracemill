export interface FakeEvent { target: FakeNode; stopPropagation(): void }

export class FakeNode {
  readonly children: FakeNode[] = []
  parentNode: FakeNode | null = null
  readonly attributes: Record<string, string> = {}
  value = ''
  private readonly listeners = new Map<string, ((e: FakeEvent) => void)[]>()

  constructor(readonly nodeName: string, private text = '') {}

  addEventListener(type: string, fn: (e: FakeEvent) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn])
  }

  dispatch(type: string): void {
    let stopped = false
    const event: FakeEvent = { target: this, stopPropagation: () => { stopped = true } }
    for (let node: FakeNode | null = this; node && !stopped; node = node.parentNode) {
      for (const fn of node.listeners.get(type) ?? []) fn(event)
    }
  }

  get firstChild(): FakeNode | null {
    return this.children[0] ?? null
  }

  get textContent(): string {
    return this.nodeName === '#text' ? this.text :this.children.map((c) => c.textContent).join('')
  }

  set textContent(text: string) {
    for (const c of this.children) c.parentNode = null
    this.children.length = 0
    this.appendChild(new FakeNode('#text', text))
  }

  appendChild(child: FakeNode): FakeNode {
    child.parentNode?.removeChild(child)
    child.parentNode = this
    this.children.push(child)
    return child
  }

  removeChild(child: FakeNode): FakeNode {
    this.children.splice(this.children.indexOf(child), 1)
    child.parentNode = null
    return child
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value
  }

  removeAttribute(name: string): void {
    delete this.attributes[name]
  }
}

export class FakeDocument {
  private readonly ids = new Map<string, FakeNode>()

  constructor(ids: string[], dataText = '') {
    for (const id of ids) this.ids.set(id, new FakeNode('div'))
    this.ids.set('data', new FakeNode('script'))
    this.ids.get('data')!.textContent = dataText
  }

  getElementById(id: string): FakeNode | null {
    return this.ids.get(id) ?? null
  }

  createElement(tag: string): FakeNode {
    return new FakeNode(tag)
  }

  createElementNS(_ns: string, tag: string): FakeNode {
    return new FakeNode(tag)
  }

  createTextNode(text: string): FakeNode {
    return new FakeNode('#text', text)
  }
}
