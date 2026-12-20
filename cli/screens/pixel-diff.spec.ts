import { describe, expect, test } from 'bun:test'

import { PixelDiff } from '../../scripts/capture/pixel-diff'
import type { Raster } from '../../scripts/capture/png-reader'

function solid(width: number, height: number, r: number, g: number, b: number, a = 255): Raster {
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const o = i * 4
    rgba[o] = r
    rgba[o + 1] = g
    rgba[o + 2] = b
    rgba[o + 3] = a
  }
  return { width, height, rgba }
}

function setPixel(raster: Raster, x: number, y: number, r: number, g: number, b: number): void {
  const o = (y * raster.width + x) * 4
  raster.rgba[o] = r
  raster.rgba[o + 1] = g
  raster.rgba[o + 2] = b
}

describe('PixelDiff', () => {
  test('identical images are the same', () => {
    const a = solid(64, 64, 246, 241, 231)
    const b = solid(64, 64, 246, 241, 231)
    const res = PixelDiff.compare(a, b)
    expect(res.same).toBe(true)
    expect(res.sizeMatch).toBe(true)
    expect(res.changedPixels).toBe(0)
    expect(res.changedRatio).toBe(0)
    expect(res.worstBlock).toBe(0)
  })

  test('one pixel off by 8 per channel is ignored (same)', () => {
    const a = solid(64, 64, 100, 100, 100)
    const b = solid(64, 64, 100, 100, 100)
    setPixel(b, 5, 5, 108, 92, 108)
    const res = PixelDiff.compare(a, b)
    expect(res.same).toBe(true)
    expect(res.changedPixels).toBe(0)
  })

  test('one pixel off by 9 counts as changed but stays same under 0.1% ratio and 10% block rules', () => {
    const a = solid(1440, 900, 100, 100, 100)
    const b = solid(1440, 900, 100, 100, 100)
    setPixel(b, 5, 5, 109, 100, 100)
    const res = PixelDiff.compare(a, b)
    expect(res.changedPixels).toBe(1)
    expect(res.same).toBe(true)
  })

  test('1400 spread-out changed pixels fail the global ratio rule', () => {
    const a = solid(1440, 900, 10, 10, 10)
    const b = solid(1440, 900, 10, 10, 10)
    let count = 0
    for (let y = 0; y < 900 && count < 1400; y += 20) {
      for (let x = 0; x < 1440 && count < 1400; x += 35) {
        setPixel(b, x, y, 250, 250, 250)
        count++
      }
    }
    const res = PixelDiff.compare(a, b)
    expect(res.changedPixels).toBe(1400)
    expect(res.sizeMatch).toBe(true)
    expect(res.same).toBe(false)
    expect(res.changedRatio).toBeGreaterThan(PixelDiff.MAX_CHANGED_RATIO)
    expect(res.worstBlock).toBeLessThanOrEqual(PixelDiff.MAX_BLOCK_RATIO)
    expect(res.reason.toLowerCase()).toContain('ratio')
  })

  test('one fully changed 32x32 block fails the block rule even when global ratio < 0.1%', () => {
    const a = solid(1440, 900, 0, 0, 0)
    const b = solid(1440, 900, 0, 0, 0)
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        setPixel(b, x, y, 255, 255, 255)
      }
    }
    const res = PixelDiff.compare(a, b)
    expect(res.changedPixels).toBe(1024)
    expect(res.changedRatio).toBeLessThan(PixelDiff.MAX_CHANGED_RATIO)
    expect(res.worstBlock).toBe(1)
    expect(res.same).toBe(false)
    expect(res.reason.toLowerCase()).toContain('block')
  })

  test('different sizes fail with sizeMatch false', () => {
    const res = PixelDiff.compare(solid(10, 10, 0, 0, 0), solid(10, 11, 0, 0, 0))
    expect(res.same).toBe(false)
    expect(res.sizeMatch).toBe(false)
    expect(res.reason.toLowerCase()).toContain('size')
  })

  test('all-black vs all-white fails', () => {
    const res = PixelDiff.compare(solid(64, 64, 0, 0, 0), solid(64, 64, 255, 255, 255))
    expect(res.same).toBe(false)
    expect(res.changedRatio).toBe(1)
    expect(res.worstBlock).toBe(1)
  })
})
