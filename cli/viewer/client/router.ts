export interface Route { tab: string; event?: string; agent?: string; node?: string }

export class Router {
  static parse(hash: string): Route {
    const body = hash.replace(/^#/, '')
    const slash = body.indexOf('/')
    const tab = slash < 0 ? body : body.slice(0, slash)
    const id = slash < 0 ? '' : body.slice(slash + 1)
    if (tab === '') return { tab: 'graph' }
    if (id === '') return { tab }
    if (tab === 'event') return { tab, event: id }
    if (tab === 'agents') return { tab, agent: id }
    if (tab === 'events') return { tab, node: Router.decode(id) }
    return { tab }
  }

  static link(tab: string, id?: string): string {
    return id === undefined ? `#${tab}` : `#${tab}/${id}`
  }

  /** a node id can hold spaces and slashes; a hash that is not valid escaping is read as it is */
  private static decode(id: string): string {
    try {
      return decodeURIComponent(id)
    } catch {
      return id
    }
  }
}
