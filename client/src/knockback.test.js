import { describe, expect, test } from 'vitest'
import { KNOCK_MS, knockbackOffset, knockDirection } from './knockback.js'

// 40%인 56ms가 가장 멀리 밀리는 순간이다.
const PEAK_AT = 56

describe('knockbackOffset', () => {
  test('pushes along the given direction by whole screen px', () => {
    // 아트 픽셀 2개 × scale 3 = 6px
    expect(knockbackOffset('right', PEAK_AT, 3)).toEqual({ dx: 6, dy: 0 })
    expect(knockbackOffset('left', PEAK_AT, 3)).toEqual({ dx: -6, dy: 0 })
    expect(knockbackOffset('down', PEAK_AT, 3)).toEqual({ dx: 0, dy: 6 })
    expect(knockbackOffset('up', PEAK_AT, 3)).toEqual({ dx: 0, dy: -6 })
  })

  test('never leaves a fractional pixel', () => {
    for (let ms = 0; ms < KNOCK_MS; ms += 5) {
      for (const heavy of [false, true]) {
        const { dx } = knockbackOffset('right', ms, 3, heavy)
        expect(Number.isInteger(dx)).toBe(true)
      }
    }
  })

  test('starts and ends at rest', () => {
    expect(knockbackOffset('right', 0, 3)).toEqual({ dx: 0, dy: 0 })
    expect(knockbackOffset('right', KNOCK_MS, 3)).toEqual({ dx: 0, dy: 0 })
    // 끝을 지나서도 cos 곡선이 이어지면 다시 밀리므로, 곡선이 0이 아닌 시점과 큰 scale로 확인한다.
    expect(knockbackOffset('right', KNOCK_MS + 20, 10)).toEqual({ dx: 0, dy: 0 })
    expect(knockbackOffset('right', KNOCK_MS + 500, 3)).toEqual({ dx: 0, dy: 0 })
  })

  test('a body that was never hit does not move', () => {
    expect(knockbackOffset('right', Infinity, 3)).toEqual({ dx: 0, dy: 0 })
    expect(knockbackOffset('right', -50, 3)).toEqual({ dx: 0, dy: 0 })
  })

  // 나갈 때는 빠르게(ease-out): 피크 절반 시간에 이미 거리의 절반을 넘는다.
  test('moves out quickly, then comes back', () => {
    const half = knockbackOffset('right', PEAK_AT / 2, 10).dx
    const peak = knockbackOffset('right', PEAK_AT, 10).dx
    expect(half).toBeGreaterThan(peak / 2)
    const back = knockbackOffset('right', 100, 10).dx
    expect(back).toBeLessThan(peak)
    expect(back).toBeGreaterThan(0)
  })

  test('a crit pushes farther', () => {
    const normal = knockbackOffset('right', PEAK_AT, 4).dx
    const heavy = knockbackOffset('right', PEAK_AT, 4, true).dx
    expect(heavy).toBeGreaterThan(normal)
    expect(heavy).toBe(14)
  })
})

describe('knockDirection', () => {
  const player = { x: 5, y: 5, facing: 'up' }

  test('pushes away from the hero', () => {
    expect(knockDirection(player, { x: 7, y: 5 })).toBe('right')
    expect(knockDirection(player, { x: 3, y: 5 })).toBe('left')
    expect(knockDirection(player, { x: 5, y: 8 })).toBe('down')
  })

  test('on the hero tile it falls back to where the hero faces', () => {
    expect(knockDirection(player, { x: 5, y: 5 })).toBe('up')
  })
})
