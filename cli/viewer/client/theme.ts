/**
 * The dark theme: the same Wada colours, lifted and softened for a sumi ground.
 * The light style names most colours as variables; drawings set some on the elements themselves,
 * and a style rule outranks those, so each is mapped here by its light value.
 */
export class Theme {
  static readonly DARK = {
    page: '#1f1c19', panel: '#27231f', ink: '#ede6d8', muted: '#a89e8e', hairline: '#3b352e', accent: '#8fb3de',
    node: '#322d26', edge: '#564d40', bad: '#e8705a', badFill: '#46271f', good: '#a9bf70', warn: '#ddaa48',
    selected: '#2f4b6e', onSelected: '#fffdf8',
  }

  /** colours that read the same on both grounds */
  private static readonly KEPT = ['#9a8f80', '#fffdf8']

  private static readonly SWAP: Record<string, string> = {
    '#2d2926': Theme.DARK.ink,
    '#7a6f63': Theme.DARK.muted,
    '#2f4b6e': Theme.DARK.accent,
    '#c8432b': Theme.DARK.bad,
    '#6f8240': Theme.DARK.good,
    '#b3841f': Theme.DARK.warn,
    '#f6f1e7': Theme.DARK.page,
    '#fbf8f1': Theme.DARK.panel,
    '#efe7d5': Theme.DARK.node,
    '#e6dcc3': Theme.DARK.hairline,
    '#f3dad0': Theme.DARK.badFill,
    '#cdbfa3': Theme.DARK.edge,
    '#ddd2bd': Theme.DARK.hairline,
    '#4f6d8f': Theme.DARK.accent,
    '#8a5a7a': '#c49ab8',
  }

  static covers(colour: string): boolean {
    return colour in Theme.SWAP || Theme.KEPT.includes(colour)
  }

  static css(): string {
    const chosen = Theme.rules(':root[data-theme="dark"]')
    const system = Theme.rules(':root:not([data-theme="light"])')
    return `${chosen}\n@media (prefers-color-scheme: dark) {\n${system}\n}\n`
  }

  private static rules(root: string): string {
    const d = Theme.DARK
    const vars = [
      ['--page', d.page], ['--panel', d.panel], ['--ink', d.ink], ['--muted', d.muted], ['--hairline', d.hairline],
      ['--border', `1px solid ${d.hairline}`], ['--accent', d.accent], ['--fail', d.bad], ['--success', d.good],
      ['--warning', d.warn], ['--node-outline', d.edge], ['--node-fill', d.node], ['--node-stroke', d.edge],
      ['--bad-fill', d.badFill], ['--asagi', '#8fb8b0'], ['--yamabuki', '#e3a72f'], ['--end-pill', '#9a8f80'],
      ['--loop-band', 'rgba(180, 118, 92, 0.14)'], ['--problem', d.bad], ['--focus', d.accent],
      ['--warn', d.warn], ['--good', d.good], ['--bad', d.bad], ['--shadow', 'rgba(0, 0, 0, .5)'],
    ].map(([name, value]) => `${name}: ${value};`).join(' ')
    const drawn = Object.entries(Theme.SWAP).flatMap(([light, dark]) => [
      `${root} [fill="${light}" i] { fill: ${dark}; }`,
      `${root} [stroke="${light}" i] { stroke: ${dark}; }`,
      `${root} [style*="color: ${light}" i] { color: ${dark} !important; }`,
      `${root} [style*="background: ${light}" i] { background: ${dark} !important; }`,
    ])
    return [
      `${root} { color-scheme: dark; ${vars} }`,
      ...drawn,
      // a selected step stays a deep indigo, so that its pale text reads
      `${root} .node.selected rect[fill="${d.selected}" i] { fill: ${d.selected}; }`,
      `${root} .node.selected text { fill: ${d.onSelected}; }`,
      `${root} .primary { background: ${d.accent}; color: ${d.page}; }`,
      `${root} .sessions-apply { color: ${d.page}; }`,
    ].join('\n')
  }
}
