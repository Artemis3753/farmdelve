// 스프라이트 계산의 테스트. 구현을 먼저 쓰고 나중에 붙였다(TDD 아님) — 대신 구현을 일부러 망가뜨려
// 각 테스트가 실패하는지 확인했다.

import { describe, expect, test } from 'vitest'
import { bodyOffset, directionToward, lungeOffset, monsterFacing, spinDirection, walkSource } from './sprites.js'

describe('directionToward', () => {
  const from = { x: 5, y: 5 }

  test('the larger axis decides', () => {
    expect(directionToward(from, { x: 8, y: 6 })).toBe('right')
    expect(directionToward(from, { x: 2, y: 6 })).toBe('left')
    expect(directionToward(from, { x: 6, y: 8 })).toBe('down')
    expect(directionToward(from, { x: 6, y: 2 })).toBe('up')
  })

  // 추격(chaseStep)이 같으면 가로로 걸으므로, 그림도 가로를 봐야 옆걸음이 되지 않는다.
  test('a tie goes sideways', () => {
    expect(directionToward(from, { x: 7, y: 7 })).toBe('right')
    expect(directionToward(from, { x: 3, y: 3 })).toBe('left')
  })

  test('the same tile has no direction', () => {
    expect(directionToward(from, { x: 5, y: 5 })).toBe(null)
  })
})

describe('monsterFacing', () => {
  const player = { x: 9, y: 4 }

  test('a monster without aggro looks at the entrance', () => {
    expect(monsterFacing({ x: 5, y: 4, aggro: false }, player)).toBe('left')
  })

  test('a monster with aggro looks at the player', () => {
    expect(monsterFacing({ x: 5, y: 4, aggro: true }, player)).toBe('right')
  })

  test('a monster on the player tile still has a direction', () => {
    expect(monsterFacing({ x: 9, y: 4, aggro: true }, player)).toBe('left')
  })
})

describe('walkSource', () => {
  test('the column is the direction', () => {
    const column = (direction) => walkSource(direction, 0, -Infinity).sx / 16
    expect(['down', 'up', 'left', 'right'].map(column)).toEqual([0, 1, 2, 3])
  })

  test('standing still stays on the first frame', () => {
    expect(walkSource('down', 5000, -Infinity).sy).toBe(0)
    expect(walkSource('down', 5100, 4000).sy).toBe(0)
  })

  test('walking plays the four frames', () => {
    const rows = [5000, 5100, 5200, 5300].map((now) => walkSource('down', now, 4999).sy / 16)
    expect([...rows].sort()).toEqual([0, 1, 2, 3])
  })

  // 다리를 붙인 주인공 시트는 한 칸이 16×20이다. 같은 시각의 같은 프레임이 다른 높이로 나와야 한다.
  test('a taller sheet steps by its own frame height', () => {
    expect(walkSource('left', 5100, 5099).sy).toBe(3 * 16)
    expect(walkSource('left', 5100, 5099, 20)).toEqual({ sx: 2 * 16, sy: 3 * 20 })
  })

  // 한 걸음은 0.4초다. 틱이 늦게 와도 다음 걸음까지 멈춘 그림이 끼지 않아야 한다.
  test('still walking just after a full step', () => {
    expect(walkSource('down', 5100 + 450, 5100).sy).not.toBe(0)
  })
})

describe('lungeOffset', () => {
  test('moves toward the direction and comes back', () => {
    expect(lungeOffset('left', 90, 3)).toEqual({ dx: -12, dy: 0 })
    expect(lungeOffset('down', 90, 3)).toEqual({ dx: 0, dy: 12 })
    expect(lungeOffset('left', 180, 3)).toEqual({ dx: 0, dy: 0 })
  })

  test('a monster that never attacked does not move', () => {
    expect(lungeOffset('right', Infinity, 3)).toEqual({ dx: 0, dy: 0 })
  })
})

test('the spin visits all four directions', () => {
  const seen = new Set([0, 80, 160, 240].map(spinDirection))
  expect(seen.size).toBe(4)
})

describe('bodyOffset', () => {
  test('one body stands in the middle', () => {
    expect(bodyOffset(0, 1, 3)).toBe(0)
  })

  test('two bodies stand evenly on both sides', () => {
    expect(bodyOffset(0, 2, 3)).toBe(-bodyOffset(1, 2, 3))
    expect(bodyOffset(1, 2, 3)).toBeGreaterThan(0)
  })

  test('a crowd stays within the spread', () => {
    for (const count of [3, 7, 22]) {
      expect(bodyOffset(count - 1, count, 3) - bodyOffset(0, count, 3)).toBeLessThanOrEqual(30)
    }
  })
})
