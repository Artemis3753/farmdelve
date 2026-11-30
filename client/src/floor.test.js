import { describe, expect, test } from 'vitest'
import { CORRIDOR_HEIGHT, CORRIDOR_LENGTH } from './combat/rules.js'
import { DETAIL_COUNT, floorDetail } from './floor.js'

// 복도 전체의 장식. 무늬가 아니라 이 게임의 실제 복도를 검사한다.
function wholeCorridor() {
  const details = []
  for (let y = 0; y < CORRIDOR_HEIGHT; y++) {
    for (let x = 0; x < CORRIDOR_LENGTH; x++) details.push(floorDetail(x, y))
  }
  return details
}

describe('floorDetail', () => {
  test('a detail is a whole column of the sheet', () => {
    for (const detail of wholeCorridor()) {
      if (detail === null) continue
      expect(Number.isInteger(detail)).toBe(true)
      expect(detail).toBeGreaterThanOrEqual(0)
      expect(detail).toBeLessThan(DETAIL_COUNT)
    }
  })

  // 걸을 때마다 화면을 다시 그리므로, 값이 바뀌면 걷는 동안 장식이 깜빡이며 옮겨 다닌다.
  test('the same tile always has the same detail', () => {
    expect(wholeCorridor()).toEqual(wholeCorridor())
  })

  test('details are sparse, and every one appears', () => {
    const placed = wholeCorridor().filter((detail) => detail !== null)
    const share = placed.length / (CORRIDOR_LENGTH * CORRIDOR_HEIGHT)
    expect(share).toBeGreaterThan(0.06)
    expect(share).toBeLessThan(0.12)
    expect(new Set(placed).size).toBe(DETAIL_COUNT)
  })
})
