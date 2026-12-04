import { describe, expect, it } from 'vitest'
import {
  isHallExit,
  nearTalentStand,
  onTrainingLadder,
  spotInFront,
  stepInHall,
  tierDoorAt,
  HALL_HEIGHT,
  HALL_START,
  HALL_WIDTH,
  TALENT_STAND,
  TIER_DOORS,
  TRAINING_LADDER,
  TRAINING_RETURN,
} from './hall.js'

// 시작 칸에서 걸어서 닿는 칸 전부. village.test.js와 같은 이유로 지도를 읽지 않고 stepInHall로 걷는다.
function reachable(openTiers) {
  const key = ({ x, y }) => `${x},${y}`
  const seen = new Set([key(HALL_START)])
  const queue = [HALL_START]
  while (queue.length > 0) {
    const here = queue.shift()
    if (tierDoorAt(here.x, here.y) !== null || isHallExit(here.x, here.y)) continue
    for (const direction of ['up', 'down', 'left', 'right']) {
      const next = stepInHall(here, direction, openTiers)
      if (seen.has(key(next))) continue
      seen.add(key(next))
      queue.push(next)
    }
  }
  return seen
}

// 걸어서 들어갈 수 있는 문의 단수.
function tiersReached(openTiers) {
  const seen = reachable(openTiers)
  return TIER_DOORS.filter((d) => seen.has(`${d.x},${d.y}`)).map((d) => d.tier)
}

describe('dungeon hall', () => {
  it('DH1: the tier 1 door and the exit can be walked to from the start', () => {
    const spots = [...reachable(1)].map((k) => k.split(',').map(Number))
    expect(spots.some(([x, y]) => tierDoorAt(x, y) === 1)).toBe(true)
    expect(spots.some(([x, y]) => isHallExit(x, y))).toBe(true)
  })

  it('DH2: with one tier open, doors 2 to 10 cannot be stepped on, the body only turns', () => {
    for (const { tier } of TIER_DOORS.slice(1)) {
      const below = { ...spotInFront(tier), facing: 'left' }
      expect(tierDoorAt(below.x, below.y)).toBeNull()
      expect(stepInHall(below, 'up', 1)).toEqual({ ...below, facing: 'up' })
    }
    // 문 사이의 벽은 모든 문이 열려 있어도 막혀 있다.
    for (let x = 0; x < HALL_WIDTH; x += 2) {
      const below = { x, y: 1, facing: 'left' }
      expect(stepInHall(below, 'up', 10)).toEqual({ ...below, facing: 'up' })
    }
  })

  it('DH3: tierDoorAt gives a tier on the ten door tiles and null everywhere else', () => {
    const found = []
    for (let y = 0; y < HALL_HEIGHT; y++) {
      for (let x = 0; x < HALL_WIDTH; x++) {
        const tier = tierDoorAt(x, y)
        if (tier !== null) found.push(`${tier}@${x},${y}`)
      }
    }
    expect(found).toEqual(TIER_DOORS.map((d) => `${d.tier}@${d.x},${d.y}`))
  })

  it('DH4: there are ten doors, tiers 1 to 10 once each', () => {
    expect(TIER_DOORS.map((d) => d.tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(TIER_DOORS.map((d) => d.x)).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17, 19])
    expect(new Set(TIER_DOORS.map((d) => `${d.x},${d.y}`)).size).toBe(10)
  })

  it('DH5: opening three tiers lets the player into doors 1 to 3 and no further', () => {
    expect(tiersReached(3)).toEqual([1, 2, 3])
    expect(tiersReached(10)).toHaveLength(10)
  })

  it('DH6: the talent stand tile cannot be stepped on, the body only turns', () => {
    const { x, y } = TALENT_STAND
    const sides = [
      [{ x: x - 1, y, facing: 'up' }, 'right'],
      [{ x: x + 1, y, facing: 'up' }, 'left'],
      [{ x, y: y - 1, facing: 'left' }, 'down'],
    ]
    for (const [from, direction] of sides) {
      expect(stepInHall(from, direction, 10)).toEqual({ ...from, facing: direction })
    }
  })

  it('DH7: nearTalentStand is true on the four tiles beside the stand and false elsewhere', () => {
    const { x, y } = TALENT_STAND
    expect(nearTalentStand(x - 1, y)).toBe(true)
    expect(nearTalentStand(x + 1, y)).toBe(true)
    expect(nearTalentStand(x, y - 1)).toBe(true)
    expect(nearTalentStand(x, y + 1)).toBe(true)
    // 받침대 칸 자체, 대각선, 두 칸 떨어진 곳.
    expect(nearTalentStand(x, y)).toBe(false)
    expect(nearTalentStand(x + 1, y + 1)).toBe(false)
    expect(nearTalentStand(x - 1, y - 1)).toBe(false)
    expect(nearTalentStand(x + 2, y)).toBe(false)
  })

  it('DH8: the training ladder is one walkable tile, and the return spot is on it', () => {
    expect(reachable(1).has(`${TRAINING_LADDER.x},${TRAINING_LADDER.y}`)).toBe(true)
    expect(onTrainingLadder(TRAINING_RETURN.x, TRAINING_RETURN.y)).toBe(true)

    const found = []
    for (let y = 0; y < HALL_HEIGHT; y++) {
      for (let x = 0; x < HALL_WIDTH; x++) if (onTrainingLadder(x, y)) found.push(`${x},${y}`)
    }
    expect(found).toEqual(['8,3'])
  })
})
