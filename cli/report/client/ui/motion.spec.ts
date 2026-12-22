import { afterEach, describe, expect, test } from 'bun:test'

import { Motion } from './motion'

const g = globalThis as Record<string, unknown>
const keys = ['matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'IntersectionObserver']
let saved: Record<string, unknown>

afterEach(() => {
  for (const k of keys) {
    if (saved?.[k] === undefined) delete g[k]
    else g[k] = saved[k]
  }
})

function stub(): { frames: Array<(ts: number) => void> } {
  saved = Object.fromEntries(keys.map((k) => [k, g[k]]))
  const frames: Array<(ts: number) => void> = []
  g.requestAnimationFrame = (cb: (ts: number) => void) => frames.push(cb)
  g.cancelAnimationFrame = () => {}
  return { frames }
}

describe('Motion', () => {
  test('reduced is false when matchMedia is missing', () => {
    saved = Object.fromEntries(keys.map((k) => [k, g[k]]))
    delete g.matchMedia
    expect(Motion.reduced()).toBe(false)
  })

  test('reduced motion calls only the last step, synchronously', () => {
    stub()
    g.matchMedia = () => ({ matches: true })
    const seen: number[] = []
    Motion.run(5, 1000, (i) => seen.push(i))
    expect(seen).toEqual([4])
  })

  test('steps are called in order over the duration', () => {
    const { frames } = stub()
    const seen: number[] = []
    Motion.run(4, 400, (i) => seen.push(i))
    frames.shift()!(0)
    expect(seen).toEqual([0])
    frames.shift()!(200)
    expect(seen).toEqual([0, 1, 2])
    frames.shift()!(400)
    expect(seen).toEqual([0, 1, 2, 3])
    expect(frames.length).toBe(0)
  })

  test('cancel stops further steps', () => {
    const { frames } = stub()
    const seen: number[] = []
    const cancel = Motion.run(4, 400, (i) => seen.push(i))
    frames.shift()!(0)
    cancel()
    frames.shift()?.(400)
    expect(seen).toEqual([0])
  })

  test('onVisible runs at once without IntersectionObserver', () => {
    saved = Object.fromEntries(keys.map((k) => [k, g[k]]))
    delete g.IntersectionObserver
    let n = 0
    Motion.onVisible({} as Element, () => { n += 1 })
    expect(n).toBe(1)
  })

  test('onVisible runs once, when the element first intersects', () => {
    saved = Object.fromEntries(keys.map((k) => [k, g[k]]))
    let fire: (e: Array<{ isIntersecting: boolean }>) => void = () => {}
    g.IntersectionObserver = class {
      constructor(cb: typeof fire) { fire = cb }
      observe(): void {}
      disconnect(): void {}
    }
    let n = 0
    Motion.onVisible({} as Element, () => { n += 1 })
    fire([{ isIntersecting: false }])
    expect(n).toBe(0)
    fire([{ isIntersecting: true }])
    fire([{ isIntersecting: true }])
    expect(n).toBe(1)
  })
})
