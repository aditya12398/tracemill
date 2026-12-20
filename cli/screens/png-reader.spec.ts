import { describe, expect, test } from 'bun:test'
import { deflateSync } from 'node:zlib'

import { PngReader } from '../../scripts/capture/png-reader'

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length, false)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false)
  return out
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

function buildPng(options: {
  width: number
  height: number
  bitDepth?: number
  colorType: number
  interlace?: number
  pixels: Uint8Array
  rowFilters?: number[]
}): Uint8Array {
  const { width, height, colorType, pixels } = options
  const bitDepth = options.bitDepth ?? 8
  const interlace = options.interlace ?? 0
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1
  const stride = width * bpp
  const raw = new Uint8Array(height * (1 + stride))

  for (let y = 0; y < height; y++) {
    const filter = options.rowFilters?.[y] ?? 0
    const rowOut = y * (1 + stride)
    raw[rowOut] = filter
    for (let x = 0; x < stride; x++) {
      const val = pixels[y * stride + x] ?? 0
      const left = x >= bpp ? (pixels[y * stride + x - bpp] ?? 0) : 0
      const up = y > 0 ? (pixels[(y - 1) * stride + x] ?? 0) : 0
      const upLeft = y > 0 && x >= bpp ? (pixels[(y - 1) * stride + x - bpp] ?? 0) : 0
      let enc = val
      if (filter === 1) enc = (val - left) & 0xff
      else if (filter === 2) enc = (val - up) & 0xff
      else if (filter === 3) enc = (val - Math.floor((left + up) / 2)) & 0xff
      else if (filter === 4) enc = (val - paeth(left, up, upLeft)) & 0xff
      raw[rowOut + 1 + x] = enc
    }
  }

  const ihdr = new Uint8Array(13)
  const iv = new DataView(ihdr.buffer)
  iv.setUint32(0, width, false)
  iv.setUint32(4, height, false)
  ihdr[8] = bitDepth
  ihdr[9] = colorType
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = interlace

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const idat = chunk('IDAT', new Uint8Array(deflateSync(raw)))
  const iend = chunk('IEND', new Uint8Array(0))
  const ihdrChunk = chunk('IHDR', ihdr)

  const total = sig.length + ihdrChunk.length + idat.length + iend.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of [sig, ihdrChunk, idat, iend]) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

describe('PngReader', () => {
  test('decodes a 2x2 8-bit RGB PNG', () => {
    const rgb = new Uint8Array([
      255, 0, 0, 0, 255, 0,
      0, 0, 255, 10, 20, 30,
    ])
    const png = buildPng({ width: 2, height: 2, colorType: 2, pixels: rgb })
    const raster = PngReader.decode(png)
    expect(raster.width).toBe(2)
    expect(raster.height).toBe(2)
    expect([...raster.rgba]).toEqual([
      255, 0, 0, 255, 0, 255, 0, 255,
      0, 0, 255, 255, 10, 20, 30, 255,
    ])
  })

  test('decodes RGBA PNG exercising filters 0, 1, 2, 3, and 4', () => {
    const width = 3
    const height = 5
    const rgba = new Uint8Array(width * height * 4)
    for (let i = 0; i < rgba.length; i++) {
      rgba[i] = (i * 37 + 13) & 0xff
    }
    const png = buildPng({
      width,
      height,
      colorType: 6,
      pixels: rgba,
      rowFilters: [0, 1, 2, 3, 4],
    })
    const raster = PngReader.decode(png)
    expect(raster.width).toBe(width)
    expect(raster.height).toBe(height)
    expect([...raster.rgba]).toEqual([...rgba])
  })

  test('throws unsupported png for interlaced or 16-bit or indexed inputs', () => {
    const rgb = new Uint8Array([1, 2, 3, 4, 5, 6])
    const interlaced = buildPng({ width: 2, height: 1, colorType: 2, interlace: 1, pixels: rgb })
    expect(() => PngReader.decode(interlaced)).toThrow('unsupported png')

    const sixteenBit = buildPng({ width: 1, height: 1, bitDepth: 16, colorType: 2, pixels: new Uint8Array(6) })
    expect(() => PngReader.decode(sixteenBit)).toThrow('unsupported png')

    const indexed = buildPng({ width: 1, height: 1, colorType: 3, pixels: new Uint8Array([0]) })
    expect(() => PngReader.decode(indexed)).toThrow('unsupported png')

    expect(() => PngReader.decode(new Uint8Array([1, 2, 3, 4]))).toThrow('unsupported png')
  })
})
