/** WCAG 2.1 relative luminance and contrast ratio calculator. */
export class ContrastCheck {
  static ratio(fgHex: string, bgHex: string): number {
    const l1 = ContrastCheck.luminance(fgHex)
    const l2 = ContrastCheck.luminance(bgHex)
    const lighter = Math.max(l1, l2)
    const darker = Math.min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)
  }

  private static luminance(hex: string): number {
    const clean = hex.trim().replace(/^#/, '')
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
    const r = ContrastCheck.channel(parseInt(full.slice(0, 2), 16))
    const g = ContrastCheck.channel(parseInt(full.slice(2, 4), 16))
    const b = ContrastCheck.channel(parseInt(full.slice(4, 6), 16))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }

  private static channel(byte: number): number {
    const s = byte / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
}
