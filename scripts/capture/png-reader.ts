import { inflateSync } from 'node:zlib'

export interface Raster {
  width: number
  height: number
  rgba: Uint8Array
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

export class PngReader {
  static decode(bytes: Uint8Array): Raster {
    if (bytes.length < 8) throw new Error('unsupported png: too short')
    for (let i = 0; i < 8; i++) {
      if (bytes[i] !== PNG_SIGNATURE[i]) throw new Error('unsupported png: bad signature')
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let offset = 8
    let width = 0
    let height = 0
    let bitDepth = 0
    let colorType = 0
    let sawIhdr = false
    const idatChunks: Uint8Array[] = []

    while (offset + 8 <= bytes.length) {
      const length = view.getUint32(offset, false)
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7],
      )
      const dataStart = offset + 8
      const dataEnd = dataStart + length
      if (dataEnd + 4 > bytes.length) throw new Error('unsupported png: truncated chunk')
      const data = bytes.subarray(dataStart, dataEnd)

      if (type === 'IHDR') {
        if (length !== 13) throw new Error('unsupported png: invalid IHDR')
        width = view.getUint32(dataStart, false)
        height = view.getUint32(dataStart + 4, false)
        bitDepth = bytes[dataStart + 8]
        colorType = bytes[dataStart + 9]
        const compression = bytes[dataStart + 10]
        const filter = bytes[dataStart + 11]
        const interlace = bytes[dataStart + 12]
        if (width === 0 || height === 0) throw new Error('unsupported png: empty dimensions')
        if (bitDepth !== 8) throw new Error(`unsupported png: bitDepth ${bitDepth}`)
        if (colorType !== 2 && colorType !== 6) throw new Error(`unsupported png: colorType ${colorType}`)
        if (compression !== 0 || filter !== 0) throw new Error('unsupported png: invalid compression/filter method')
        if (interlace !== 0) throw new Error('unsupported png: interlaced')
        sawIhdr = true
      } else if (type === 'IDAT') {
        idatChunks.push(data)
      } else if (type === 'IEND') {
        break
      }

      offset = dataEnd + 4
    }

    if (!sawIhdr || idatChunks.length === 0) throw new Error('unsupported png: missing IHDR or IDAT')

    let totalIdat = 0
    for (const c of idatChunks) totalIdat += c.length
    const compressed = new Uint8Array(totalIdat)
    let pos = 0
    for (const c of idatChunks) {
      compressed.set(c, pos)
      pos += c.length
    }

    let inflated: Uint8Array
    try {
      inflated = new Uint8Array(inflateSync(compressed))
    } catch {
      throw new Error('unsupported png: invalid deflate stream')
    }

    const bpp = colorType === 6 ? 4 : 3
    const stride = width * bpp
    const expectedLen = height * (1 + stride)
    if (inflated.length !== expectedLen) {
      throw new Error(`unsupported png: expected ${expectedLen} bytes, got ${inflated.length}`)
    }

    const raw = new Uint8Array(height * stride)
    for (let y = 0; y < height; y++) {
      const rowIn = y * (1 + stride)
      const filterType = inflated[rowIn]
      const rowOut = y * stride
      const prevRow = (y - 1) * stride

      for (let x = 0; x < stride; x++) {
        const filtered = inflated[rowIn + 1 + x]
        const left = x >= bpp ? raw[rowOut + x - bpp] : 0
        const up = y > 0 ? raw[prevRow + x] : 0
        const upLeft = y > 0 && x >= bpp ? raw[prevRow + x - bpp] : 0

        let val: number
        switch (filterType) {
          case 0:
            val = filtered
            break
          case 1:
            val = (filtered + left) & 0xff
            break
          case 2:
            val = (filtered + up) & 0xff
            break
          case 3:
            val = (filtered + Math.floor((left + up) / 2)) & 0xff
            break
          case 4:
            val = (filtered + PngReader.paeth(left, up, upLeft)) & 0xff
            break
          default:
            throw new Error(`unsupported png: filter type ${filterType}`)
        }
        raw[rowOut + x] = val
      }
    }

    if (colorType === 6) {
      return { width, height, rgba: raw }
    }

    const rgba = new Uint8Array(width * height * 4)
    const pixelCount = width * height
    for (let i = 0; i < pixelCount; i++) {
      const s = i * 3
      const d = i * 4
      rgba[d] = raw[s]
      rgba[d + 1] = raw[s + 1]
      rgba[d + 2] = raw[s + 2]
      rgba[d + 3] = 255
    }
    return { width, height, rgba }
  }

  private static paeth(a: number, b: number, c: number): number {
    const p = a + b - c
    const pa = Math.abs(p - a)
    const pb = Math.abs(p - b)
    const pc = Math.abs(p - c)
    if (pa <= pb && pa <= pc) return a
    if (pb <= pc) return b
    return c
  }
}
