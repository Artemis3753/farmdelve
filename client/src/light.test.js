import { describe, expect, test } from 'vitest'
import { darknessAt } from './light.js'

describe('darknessAt', () => {
  test('is 0 at the hero', () => {
    expect(darknessAt(0, 0)).toBe(0)
  })

  test('is 1 at the lantern radius and stays 1 beyond it', () => {
    expect(darknessAt(119, 0)).toBeLessThan(1)
    expect(darknessAt(120, 0)).toBe(1)
    expect(darknessAt(500, 0)).toBe(1)
    expect(darknessAt(0, 500)).toBe(1)
  })

  test('never gets lighter farther out, in any direction', () => {
    for (const [ux, uy] of [[1, 0], [0, 1], [0.6, 0.8], [-1, 0], [0, -1]]) {
      let previous = 0
      for (let d = 0; d <= 160; d++) {
        const dark = darknessAt(ux * d, uy * d)
        expect(dark).toBeGreaterThanOrEqual(previous)
        previous = dark
      }
    }
  })

  // 바닥에 놓인 빛이라 세로로 납작하다.
  test('is darker vertically than horizontally at the same distance', () => {
    expect(darknessAt(0, 60)).toBeGreaterThan(darknessAt(60, 0))
  })

  test('is the same on both sides of the hero', () => {
    expect(darknessAt(-50, 20)).toBe(darknessAt(50, 20))
    expect(darknessAt(50, -20)).toBe(darknessAt(50, 20))
  })
})
