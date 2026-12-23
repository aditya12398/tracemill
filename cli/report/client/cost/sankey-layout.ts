import type { CostFlowSet, FlowNode } from './cost-flows'

export interface LaidNode extends FlowNode { col: number; y: number; h: number }
export interface LaidBand { col: number; from: string; to: string; value: number; ya: number; ha: number; yb: number; hb: number }

/**
 * Where each node and band sits, in units of a nominal plot height (the board's, 460). The chart draws them as shares
 * of its real height, so positions and sizes stay the same whatever is picked. Every node gets at least MIN units.
 */
export class SankeyLayout {
  static readonly HEIGHT = 460
  static readonly MIN = 3
  private static readonly GAP = 16
  /** gaps never take more than this share of the height */
  private static readonly GAP_SHARE = 0.3

  static of(set: CostFlowSet): { nodes: LaidNode[]; bands: LaidBand[] } {
    const H = SankeyLayout.HEIGHT
    const nodes: LaidNode[] = []
    const at = new Map<string, LaidNode>()
    set.columns.forEach((list, col) => {
      const n = list.length
      const gap = n > 1 ? Math.min(SankeyLayout.GAP, (H * SankeyLayout.GAP_SHARE) / (n - 1)) : 0
      const space = Math.max(0, H - gap * (n - 1) - n * SankeyLayout.MIN)
      let y = 0
      for (const node of list) {
        const h = SankeyLayout.MIN + (set.total > 0 ? (node.value / set.total) * space : 0)
        const laid = { ...node, col, y, h }
        nodes.push(laid)
        at.set(`${col}:${node.id}`, laid)
        y += h + gap
      }
    })
    const bands: LaidBand[] = []
    const outAt = new Map(nodes.map((n) => [`${n.col}:${n.id}`, n.y]))
    const inAt = new Map(outAt)
    for (const col of [0, 1]) {
      for (const a of set.columns[col]!) {
        for (const b of set.columns[col + 1]!) {
          const value = set.records.filter((r) => r.path[col] === a.id && r.path[col + 1] === b.id).reduce((s, r) => s + r.v, 0)
          if (!(value > 0)) continue
          const A = at.get(`${col}:${a.id}`)!
          const B = at.get(`${col + 1}:${b.id}`)!
          const ha = (value / A.value) * A.h
          const hb = (value / B.value) * B.h
          const ya = outAt.get(`${col}:${a.id}`)!
          const yb = inAt.get(`${col + 1}:${b.id}`)!
          bands.push({ col, from: a.id, to: b.id, value, ya, ha, yb, hb })
          outAt.set(`${col}:${a.id}`, ya + ha)
          inAt.set(`${col + 1}:${b.id}`, yb + hb)
        }
      }
    }
    return { nodes, bands }
  }
}
