import { describe, expect, it } from 'vitest'
import {
  doorAt,
  nearMonument,
  spotOutside,
  stepInVillage,
  BLOCKED,
  DOORS,
  MONUMENT,
  START,
  VILLAGE_HEIGHT,
  VILLAGE_WIDTH,
} from './village.js'

// 시작 칸에서 걸어서 닿는 칸을 전부 찾는다(BFS). 문은 밟으면 건물로 들어가므로 거기서 더 퍼지지 않는다.
// 충돌 지도를 직접 읽지 않고 stepInVillage로 걷는다 — 걷기 규칙과 지도가 어긋나도 잡히게.
function reachable() {
  const key = ({ x, y }) => `${x},${y}`
  const seen = new Set([key(START)])
  const queue = [START]
  while (queue.length > 0) {
    const here = queue.shift()
    if (doorAt(here.x, here.y)) continue
    for (const direction of ['up', 'down', 'left', 'right']) {
      const next = stepInVillage(here, direction)
      if (seen.has(key(next))) continue
      seen.add(key(next))
      queue.push(next)
    }
  }
  return seen
}

describe('village map', () => {
  it('V1: the collision map is exactly 18 by 10', () => {
    expect(BLOCKED).toHaveLength(VILLAGE_HEIGHT)
    for (const row of BLOCKED) expect(row).toHaveLength(VILLAGE_WIDTH)
  })

  it('V2: all four doors can be walked to from the start', () => {
    const seen = reachable()
    expect(DOORS.map((d) => d.id).sort()).toEqual(['dungeon', 'greenhouse', 'shelter', 'smithy'])
    for (const door of DOORS) expect(seen.has(`${door.x},${door.y}`)).toBe(true)
  })

  it('V3: a tile next to the monument can be walked to', () => {
    const spots = [...reachable()].map((k) => k.split(',').map(Number))
    expect(spots.some(([x, y]) => nearMonument(x, y))).toBe(true)
  })
})

describe('stepInVillage', () => {
  it('V4: moves one tile and faces that way', () => {
    expect(stepInVillage({ x: 8, y: 5, facing: 'down' }, 'left')).toEqual({ x: 7, y: 5, facing: 'left' })
  })

  it('V5: a blocked tile only turns the body', () => {
    const below = { x: MONUMENT.x, y: MONUMENT.y + MONUMENT.height, facing: 'left' }
    expect(stepInVillage(below, 'up')).toEqual({ ...below, facing: 'up' })
  })

  it('V6: the edge of the map only turns the body', () => {
    const bottom = { x: 9, y: VILLAGE_HEIGHT - 1, facing: 'left' }
    expect(stepInVillage(bottom, 'down')).toEqual({ ...bottom, facing: 'down' })
    const right = { x: VILLAGE_WIDTH - 1, y: VILLAGE_HEIGHT - 1, facing: 'down' }
    expect(stepInVillage(right, 'right')).toEqual({ ...right, facing: 'right' })
  })

  it('V7: does not change the player it was given', () => {
    const player = Object.freeze({ x: 8, y: 5, facing: 'down' })
    expect(() => stepInVillage(player, 'up')).not.toThrow()
  })
})

describe('doors', () => {
  it('V8: doorAt finds the door on its own tile only', () => {
    const dungeon = DOORS.find((d) => d.id === 'dungeon')
    expect(doorAt(dungeon.x, dungeon.y)).toBe(dungeon)
    expect(doorAt(dungeon.x, dungeon.y + 1)).toBeNull()
    expect(doorAt(START.x, START.y)).toBeNull()
  })

  it('V9: coming out stands below the door, on a free tile that is not a door', () => {
    for (const door of DOORS) {
      const spot = spotOutside(door.id)
      expect(spot).toEqual({ x: door.x, y: door.y + 1, facing: 'down' })
      expect(BLOCKED[spot.y][spot.x]).not.toBe('#')
      expect(doorAt(spot.x, spot.y)).toBeNull()
    }
  })

  it('V10: with no last door the player starts at START', () => {
    expect(spotOutside(null)).toEqual(START)
  })
})

describe('nearMonument', () => {
  it('V11: side by side counts, diagonal and one tile away do not', () => {
    const { x, y, width, height } = MONUMENT
    expect(nearMonument(x, y + height)).toBe(true)
    expect(nearMonument(x + width - 1, y + height)).toBe(true)
    expect(nearMonument(x - 1, y)).toBe(true)
    expect(nearMonument(x + width, y + height - 1)).toBe(true)
    expect(nearMonument(x - 1, y + height)).toBe(false)
    expect(nearMonument(x, y + height + 1)).toBe(false)
    expect(nearMonument(START.x, START.y)).toBe(false)
  })
})
