import type { Raster } from './png-reader'

export interface DiffResult {
  same: boolean
  sizeMatch: boolean
  changedPixels: number
  changedRatio: number
  worstBlock: number
  reason: string
}

export class PixelDiff {
  static readonly CHANNEL_TOLERANCE = 8
  static readonly MAX_CHANGED_RATIO = 0.001
  static readonly BLOCK = 32
  static readonly MAX_BLOCK_RATIO = 0.10

  static compare(a: Raster, b: Raster): DiffResult {
    if (a.width !== b.width || a.height !== b.height) {
      return {
        same: false,
        sizeMatch: false,
        changedPixels: 0,
        changedRatio: 1,
        worstBlock: 1,
        reason: `size mismatch: expected ${a.width}x${a.height}, got ${b.width}x${b.height}`,
      }
    }

    const { width, height } = a
    const totalPixels = width * height
    if (totalPixels === 0) {
      return {
        same: true,
        sizeMatch: true,
        changedPixels: 0,
        changedRatio: 0,
        worstBlock: 0,
        reason: 'ok',
      }
    }

    const blocksX = Math.ceil(width / PixelDiff.BLOCK)
    const blocksY = Math.ceil(height / PixelDiff.BLOCK)
    const blockChanged = new Uint32Array(blocksX * blocksY)

    let changedPixels = 0
    const tol = PixelDiff.CHANNEL_TOLERANCE
    const aData = a.rgba
    const bData = b.rgba

    for (let y = 0; y < height; y++) {
      const by = (y / PixelDiff.BLOCK) | 0
      const rowOffset = y * width
      const blockRowOffset = by * blocksX
      for (let x = 0; x < width; x++) {
        const o = (rowOffset + x) * 4
        if (
          Math.abs(aData[o] - bData[o]) > tol ||
          Math.abs(aData[o + 1] - bData[o + 1]) > tol ||
          Math.abs(aData[o + 2] - bData[o + 2]) > tol
        ) {
          changedPixels++
          const bx = (x / PixelDiff.BLOCK) | 0
          blockChanged[blockRowOffset + bx]++
        }
      }
    }

    let worstBlock = 0
    for (let by = 0; by < blocksY; by++) {
      const bh = Math.min(PixelDiff.BLOCK, height - by * PixelDiff.BLOCK)
      for (let bx = 0; bx < blocksX; bx++) {
        const bw = Math.min(PixelDiff.BLOCK, width - bx * PixelDiff.BLOCK)
        const ratio = blockChanged[by * blocksX + bx] / (bw * bh)
        if (ratio > worstBlock) worstBlock = ratio
      }
    }

    const changedRatio = changedPixels / totalPixels
    const ratioFailed = changedRatio > PixelDiff.MAX_CHANGED_RATIO
    const blockFailed = worstBlock > PixelDiff.MAX_BLOCK_RATIO
    const same = !ratioFailed && !blockFailed

    const reasons: string[] = []
    if (ratioFailed) {
      reasons.push(`changed ratio ${changedRatio.toFixed(5)} exceeds max ${PixelDiff.MAX_CHANGED_RATIO}`)
    }
    if (blockFailed) {
      reasons.push(`32x32 block ratio ${worstBlock.toFixed(3)} exceeds max ${PixelDiff.MAX_BLOCK_RATIO}`)
    }

    return {
      same,
      sizeMatch: true,
      changedPixels,
      changedRatio,
      worstBlock,
      reason: same ? 'ok' : reasons.join('; '),
    }
  }
}
