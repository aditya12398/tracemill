const DEFAULT = 0x01000000

/** A grid of coloured characters, encoded the way a Raster takes it. */
export class Canvas {
  private readonly chars: string[]
  private readonly colours: number[]

  constructor(readonly width: number, readonly height: number) {
    this.chars = new Array<string>(width * height).fill(' ')
    this.colours = new Array<number>(width * height).fill(DEFAULT)
  }

  /** `isSolid` false leaves what is underneath where the text has a space. */
  put(x: number, y: number, text: string, colour = DEFAULT, isSolid = true): void {
    if (y < 0 || y >= this.height) return
    Array.from(text).forEach((char, n) => {
      if (x + n < 0 || x + n >= this.width || (!isSolid && char === ' ')) return
      this.chars[y * this.width + x + n] = char
      this.colours[y * this.width + x + n] = colour
    })
  }

  text(): string {
    return Array.from({ length: this.height }, (_, y) =>
      this.chars.slice(y * this.width, (y + 1) * this.width).join(''),
    ).join('\n')
  }

  encode(): string {
    const words = new Uint32Array(this.chars.length * 3)
    this.chars.forEach((char, n) => {
      words[n * 3] = char.codePointAt(0) ?? 32
      words[n * 3 + 1] = this.colours[n] ?? DEFAULT
      words[n * 3 + 2] = DEFAULT
    })
    return new Uint8Array(words.buffer).toBase64()
  }
}
