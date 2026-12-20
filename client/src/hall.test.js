import { describe, expect, it } from 'vitest'
import {
  doorsOnFloor,
  floorOfTier,
  dungeonMusic,
  isHallExit,
  nearTalentStand,
  onStairs,
  onTrainingLadder,
  spotInFront,
  stepInHall,
  tierDoorAt,
  HALL_EXIT,
  HALL_HEIGHT,
  HALL_START,
  HALL_WIDTH,
  STAIRS,
  STAIRS_ARRIVAL,
  TALENT_STAND,
  TRAINING_LADDER,
  TRAINING_RETURN,
} from './hall.js'

// 그 층에서 걸어 들어오는 첫 칸. 1층은 홈에서 들어오는 자리, 2층은 계단을 올라온 자리다.
function spawnOf(floor) {
  return floor === 1 ? HALL_START : STAIRS_ARRIVAL
}

// 그 층의 입구에서 걸어서 닿는 칸 전부. village.test.js와 같은 이유로 지도를 읽지 않고 stepInHall로 걷는다.
function reachable(openTiers, floor = 1) {
  const key = ({ x, y }) => `${x},${y}`
  const spawn = spawnOf(floor)
  const seen = new Set([key(spawn)])
  const queue = [spawn]
  while (queue.length > 0) {
    const here = queue.shift()
    if (tierDoorAt(here.x, here.y, floor) !== null || isHallExit(here.x, here.y)) continue
    for (const direction of ['up', 'down', 'left', 'right']) {
      const next = stepInHall(here, direction, openTiers, floor)
      if (seen.has(key(next))) continue
      seen.add(key(next))
      queue.push(next)
    }
  }
  return seen
}

// 걸어서 들어갈 수 있는 문의 단수.
function tiersReached(openTiers, floor = 1) {
  const seen = reachable(openTiers, floor)
  return doorsOnFloor(floor)
    .filter((d) => seen.has(`${d.x},${d.y}`))
    .map((d) => d.tier)
}

describe('dungeon hall', () => {
  it('DH1: the tier 1 door and the exit can be walked to from the start', () => {
    const spots = [...reachable(1)].map((k) => k.split(',').map(Number))
    expect(spots.some(([x, y]) => tierDoorAt(x, y, 1) === 1)).toBe(true)
    expect(spots.some(([x, y]) => isHallExit(x, y))).toBe(true)
  })

  it('DH2: with one tier open, doors 2 to 10 cannot be stepped on, the body only turns', () => {
    for (const { tier } of doorsOnFloor(1).slice(1)) {
      const below = { ...spotInFront(tier), facing: 'left' }
      expect(tierDoorAt(below.x, below.y, 1)).toBeNull()
      expect(stepInHall(below, 'up', 1, 1)).toEqual({ ...below, facing: 'up' })
    }
    // 문 사이의 벽은 모든 문이 열려 있어도 막혀 있다.
    for (let x = 0; x < HALL_WIDTH; x += 2) {
      const below = { x, y: 1, facing: 'left' }
      expect(stepInHall(below, 'up', 10, 1)).toEqual({ ...below, facing: 'up' })
    }
  })

  it('DH3: tierDoorAt gives a tier on the ten door tiles and null everywhere else', () => {
    const found = []
    for (let y = 0; y < HALL_HEIGHT; y++) {
      for (let x = 0; x < HALL_WIDTH; x++) {
        const tier = tierDoorAt(x, y, 1)
        if (tier !== null) found.push(`${tier}@${x},${y}`)
      }
    }
    expect(found).toEqual(doorsOnFloor(1).map((d) => `${d.tier}@${d.x},${d.y}`))
  })

  it('DH4: there are ten doors, tiers 1 to 10 once each', () => {
    const doors = doorsOnFloor(1)
    expect(doors.map((d) => d.tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(doors.map((d) => d.x)).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17, 19])
    expect(new Set(doors.map((d) => `${d.x},${d.y}`)).size).toBe(10)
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
      expect(stepInHall(from, direction, 10, 1)).toEqual({ ...from, facing: direction })
    }
  })

  it('DH7: nearTalentStand is true on the four tiles beside the stand and false elsewhere', () => {
    const { x, y } = TALENT_STAND
    expect(nearTalentStand(x - 1, y, 1)).toBe(true)
    expect(nearTalentStand(x + 1, y, 1)).toBe(true)
    expect(nearTalentStand(x, y - 1, 1)).toBe(true)
    expect(nearTalentStand(x, y + 1, 1)).toBe(true)
    // 받침대 칸 자체, 대각선, 두 칸 떨어진 곳.
    expect(nearTalentStand(x, y, 1)).toBe(false)
    expect(nearTalentStand(x + 1, y + 1, 1)).toBe(false)
    expect(nearTalentStand(x - 1, y - 1, 1)).toBe(false)
    expect(nearTalentStand(x + 2, y, 1)).toBe(false)
  })

  it('DH8: the training ladder is one walkable tile, and the return spot is on it', () => {
    expect(reachable(1).has(`${TRAINING_LADDER.x},${TRAINING_LADDER.y}`)).toBe(true)
    expect(onTrainingLadder(TRAINING_RETURN.x, TRAINING_RETURN.y, 1)).toBe(true)

    const found = []
    for (let y = 0; y < HALL_HEIGHT; y++) {
      for (let x = 0; x < HALL_WIDTH; x++) if (onTrainingLadder(x, y, 1)) found.push(`${x},${y}`)
    }
    expect(found).toEqual(['8,3'])
  })
})

// 2층(11~20단 문)은 2026-12-17 J 결정. 문은 1층과 같은 칸에 있고, 계단으로 오르내리며, 홈 출구·책받침대·사다리는 1층에만 있다.
describe('dungeon hall, second floor', () => {
  it('FL0: dungeonMusic changes at tier 11', () => {
    expect([1, 10, 11, 20].map(dungeonMusic)).toEqual(['dungeon', 'dungeon', 'deepDungeon', 'deepDungeon'])
  })

  it('FL1: floorOfTier puts tiers 1 and 10 on floor 1 and tiers 11 and 20 on floor 2', () => {
    expect(floorOfTier(1)).toBe(1)
    expect(floorOfTier(10)).toBe(1)
    expect(floorOfTier(11)).toBe(2)
    expect(floorOfTier(20)).toBe(2)
  })

  it('FL2: floor 2 has ten doors, tiers 11 to 20, on the same tiles as floor 1', () => {
    const doors = doorsOnFloor(2)
    expect(doors.map((d) => d.tier)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
    expect(doors.map((d) => [d.x, d.y])).toEqual(doorsOnFloor(1).map((d) => [d.x, d.y]))
  })

  it('FL3: the same tile is a different tier on each floor', () => {
    expect(tierDoorAt(1, 0, 1)).toBe(1)
    expect(tierDoorAt(1, 0, 2)).toBe(11)
    expect(tierDoorAt(19, 0, 1)).toBe(10)
    expect(tierDoorAt(19, 0, 2)).toBe(20)
    // 문이 아닌 칸은 2층에서도 null이다.
    const found = []
    for (let y = 0; y < HALL_HEIGHT; y++) {
      for (let x = 0; x < HALL_WIDTH; x++) {
        const tier = tierDoorAt(x, y, 2)
        if (tier !== null) found.push(`${tier}@${x},${y}`)
      }
    }
    expect(found).toEqual(doorsOnFloor(2).map((d) => `${d.tier}@${d.x},${d.y}`))
  })

  it('FL4: with 15 tiers open, all of floor 1 can be entered and floor 2 only up to door 15', () => {
    expect(tiersReached(15, 1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(tiersReached(15, 2)).toEqual([11, 12, 13, 14, 15])
  })

  it('FL5: floor 2 has no way out to the home, and its bottom row is a wall', () => {
    const spots = [...reachable(20, 2)].map((k) => k.split(',').map(Number))
    expect(spots.some(([x, y]) => isHallExit(x, y))).toBe(false)
    expect(spots.some(([, y]) => y === HALL_HEIGHT - 1)).toBe(false)

    const above = { x: HALL_EXIT.x, y: HALL_EXIT.y - 1, facing: 'left' }
    expect(stepInHall(above, 'down', 20, 2)).toEqual({ ...above, facing: 'down' })
    // 1층에서는 같은 걸음이 출구 칸으로 들어간다.
    expect(stepInHall(above, 'down', 20, 1)).toMatchObject({ x: HALL_EXIT.x, y: HALL_EXIT.y })
  })

  it('FL6a: the stairs tile is a floor tile you can step onto from three sides, in both floors', () => {
    const { x, y } = STAIRS
    const sides = [
      [{ x: x - 1, y, facing: 'up' }, 'right'],
      [{ x: x + 1, y, facing: 'up' }, 'left'],
      [{ x, y: y - 1, facing: 'left' }, 'down'],
    ]
    for (const floor of [1, 2]) {
      for (const [from, direction] of sides) {
        expect(stepInHall(from, direction, 20, floor)).toEqual({ x, y, facing: direction })
      }
    }
  })

  it('FL6b: onStairs is true on the stairs tile only, in both floors', () => {
    const { x, y } = STAIRS
    expect(onStairs(x, y)).toBe(true)
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1], [x + 1, y + 1]]) {
      expect(onStairs(nx, ny)).toBe(false)
    }
  })

  it('FL6c: after changing floor you stand on the stairs tile facing down, like coming back from the training room', () => {
    expect(STAIRS_ARRIVAL).toEqual({ ...STAIRS, facing: 'down' })
    expect(onStairs(STAIRS_ARRIVAL.x, STAIRS_ARRIVAL.y)).toBe(true)
    // 도착 칸에서 출발해도 두 층 모두 문까지 걸어갈 수 있다(reachable이 2층 시작 칸으로 쓴다).
    expect(reachable(20, 2).has(`${STAIRS.x},${STAIRS.y}`)).toBe(true)
  })

  it('FL7: the talent stand and the training ladder work only on floor 1', () => {
    const { x, y } = TALENT_STAND
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      expect(nearTalentStand(nx, ny, 1)).toBe(true)
      expect(nearTalentStand(nx, ny, 2)).toBe(false)
    }
    expect(onTrainingLadder(TRAINING_LADDER.x, TRAINING_LADDER.y, 1)).toBe(true)
    expect(onTrainingLadder(TRAINING_LADDER.x, TRAINING_LADDER.y, 2)).toBe(false)
  })

  it('FL8: the spot in front of door 11 is the spot in front of door 1, and 20 matches 10', () => {
    expect(spotInFront(11)).toEqual(spotInFront(1))
    expect(spotInFront(20)).toEqual(spotInFront(10))
  })
})
