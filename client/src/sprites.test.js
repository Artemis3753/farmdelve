// 스프라이트 계산의 테스트. 구현을 먼저 쓰고 나중에 붙였다(TDD 아님) — 대신 구현을 일부러 망가뜨려
// 각 테스트가 실패하는지 확인했다. idleRow와 restRow의 테스트는 구현보다 먼저 썼다.

import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import {
  bodyOffset, bossPose, bossSource, directionToward, empowerAuraIntensity, empowerTintAlpha, idleRow, pickupSource, pickupShown, lungeOffset, monsterFacing, spinDirection, walkSource,
  BOSS_FRAME_SIZE, BOSS_POSES, HERO_FRAME_HEIGHT, IDLE_STEPS, MONSTER_SHEETS,
} from './sprites.js'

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

  test('standing still shows the rest row it is given', () => {
    expect(walkSource('left', 5000, -Infinity, 16, 4)).toEqual({ sx: 2 * 16, sy: 4 * 16 })
    expect(walkSource('left', 5000, -Infinity, 20, 4).sy).toBe(4 * 20)
  })

  test('walking ignores the rest row', () => {
    for (const now of [5000, 5100, 5200, 5300]) {
      expect(walkSource('down', now, 4999, 16, 4)).toEqual(walkSource('down', now, 4999))
    }
  })
})

describe('idleRow', () => {
  const HERO = 'Villager3WalkLegs'

  test('starts on the first row of the beat', () => {
    for (const name of Object.keys(IDLE_STEPS)) {
      expect(idleRow(name, 0, 0)).toBe(IDLE_STEPS[name][0][0])
    }
  })

  test('changes row exactly when the first beat is over', () => {
    expect(idleRow(HERO, 599, 0)).toBe(0)
    expect(idleRow(HERO, 600, 0)).toBe(4)
  })

  test('one breath later it is where it started', () => {
    for (const now of [0, 300, 599, 600, 1199]) {
      expect(idleRow(HERO, now + 1200, 0)).toBe(idleRow(HERO, now, 0))
    }
    expect(idleRow(HERO, 1199, 0)).toBe(4)
    expect(idleRow(HERO, 1200, 0)).toBe(0)
  })

  test('the bamboo leans one way, straightens, then leans the other', () => {
    const rows = []
    const whole = IDLE_STEPS.Bamboo.reduce((sum, [, ms]) => sum + ms, 0)
    for (let now = 0; now < whole; now += 10) {
      const row = idleRow('Bamboo', now, 0)
      if (rows.at(-1) !== row) rows.push(row)
    }
    expect(rows).toEqual([0, 4, 0, 5])
  })

  test('the offset moves one body along the beat without touching another', () => {
    expect(idleRow(HERO, 100, 0)).toBe(0)
    expect(idleRow(HERO, 100, 500)).toBe(4)
    expect(idleRow(HERO, 100, 500)).toBe(idleRow(HERO, 600, 0))
  })

  // 박자표와 그림이 따로 바뀌면 없는 줄을 오려서 몸이 사라진다. PNG의 세로 크기는 20번째 바이트부터 4바이트다.
  test('every beat stays inside the sheet, and the eyes match the body', () => {
    const rowsIn = (name, frameHeight) => {
      const file = new URL(`../public/art/sprites/${name}.png`, import.meta.url)
      return readFileSync(file).readUInt32BE(20) / frameHeight
    }
    const lastRow = (name) => Math.max(...IDLE_STEPS[name].map(([row]) => row))

    expect(Object.keys(IDLE_STEPS).sort()).toEqual([HERO, ...Object.values(MONSTER_SHEETS)].sort())
    expect(rowsIn(HERO, HERO_FRAME_HEIGHT)).toBe(lastRow(HERO) + 1)
    for (const name of Object.values(MONSTER_SHEETS)) {
      expect(rowsIn(name, 16)).toBe(lastRow(name) + 1)
      expect(rowsIn(`${name}Eyes`, 16)).toBe(lastRow(name) + 1)
    }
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

describe('bossPose', () => {
  const still = { windup: false, slidTiles: 0, lunging: false }

  test('a boss that does nothing idles', () => {
    expect(bossPose(still)).toBe('idle')
  })

  test('one tile is a walk and more than that is the charge', () => {
    expect(bossPose({ ...still, slidTiles: 1 })).toBe('walk')
    expect(bossPose({ ...still, slidTiles: 8 })).toBe('charge')
  })

  // 벽에 막힌 돌진은 짧지만 두 칸이면 걸음이 아니다.
  test('a charge cut short by the wall is still a charge', () => {
    expect(bossPose({ ...still, slidTiles: 2 })).toBe('charge')
  })

  test('the attack shows over a walk but not over the charge', () => {
    expect(bossPose({ ...still, slidTiles: 1, lunging: true })).toBe('attack')
    expect(bossPose({ ...still, slidTiles: 8, lunging: true })).toBe('charge')
  })

  test('the windup shows over everything', () => {
    expect(bossPose({ windup: true, slidTiles: 1, lunging: true })).toBe('windup')
  })
})

describe('bossSource', () => {
  test('each frame holds for its time and then the cycle starts over', () => {
    const [, frames, ms] = BOSS_POSES.idle
    expect(bossSource('idle', ms - 1)).toEqual({ name: 'GiantBambooIdle', sx: 0, sy: 0 })
    expect(bossSource('idle', ms).sx).toBe(BOSS_FRAME_SIZE)
    expect(bossSource('idle', ms * frames.length).sx).toBe(0)
  })

  test('every frame exists on its sheet', () => {
    for (const [name, frames] of Object.values(BOSS_POSES)) {
      const png = readFileSync(new URL(`../public/art/sprites/${name}.png`, import.meta.url))
      // PNG의 폭과 높이는 머리 16바이트 뒤에 있다.
      expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual((Math.max(...frames) + 1) * BOSS_FRAME_SIZE)
      expect(png.readUInt32BE(20)).toBe(BOSS_FRAME_SIZE)
    }
  })
})

describe('pickupSource — the sprout lying on the floor', () => {
  test('a new frame every 130 ms, back to the first after six', () => {
    expect([0, 129, 130, 650, 780].map((now) => pickupSource(now, 0).sx)).toEqual([0, 0, 16, 80, 0])
  })

  test('two pickups do not move in step', () => {
    expect(pickupSource(0, 1).sx).not.toBe(pickupSource(0, 0).sx)
  })

  test('the sheet holds exactly the six frames', () => {
    // PNG 머리말의 16~23번째 바이트가 폭과 높이다.
    const png = readFileSync(new URL('../public/art/sprites/Sprout.png', import.meta.url))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([6 * 16, 16])
  })
})

describe('pickupShown — the sprout waits for the light', () => {
  const pickup = { id: 0, x: 6, y: 4, readyTick: 15 }

  test('hidden while the light gathers, shown from the pop on', () => {
    // 떨어진 틱은 10(readyTick - 0.5초). 빛은 0.28초에 모이므로 3틱 뒤부터 보인다.
    expect(pickupShown(pickup, 10)).toBe(false)
    expect(pickupShown(pickup, 12)).toBe(false)
    expect(pickupShown(pickup, 13)).toBe(true)
    expect(pickupShown(pickup, 15)).toBe(true)
  })
})

describe('empowerTintAlpha — the boss grows redder with each drain', () => {
  test('EP1: no stack, no red', () => {
    expect(empowerTintAlpha(0)).toBe(0)
  })

  test('EP2: the red deepens every four stacks, never solid', () => {
    expect([1, 4, 5, 8, 9, 12, 13, 16].map(empowerTintAlpha)).toEqual([0.2, 0.2, 0.35, 0.35, 0.5, 0.5, 0.65, 0.65])
  })
})

describe('empowerAuraIntensity — the aura swells with the tint', () => {
  test('EP4: none without a stack, then a quarter more every four stacks', () => {
    expect([0, 1, 4, 5, 9, 13, 16].map(empowerAuraIntensity)).toEqual([0, 0.25, 0.25, 0.5, 0.75, 1, 1])
  })
})
