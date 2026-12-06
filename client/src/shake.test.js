// 화면 흔들림 계산의 테스트. 구현 뒤에 붙였고, 구현을 망가뜨려 실패하는지 확인했다.

import { describe, expect, test } from 'vitest'
import {
  BOSS_POWER,
  CRIT_POWER,
  pickShake,
  replaces,
  SHAKE_MS,
  shakeAmplitude,
  shakeOffset,
  SLAM_POWER,
} from './shake.js'

const hit = (seq, extra = {}) => ({ seq, type: 'damage', source: 'player', target: 3, ability: 'furiousThrust', amount: 50, crit: false, ...extra })

describe('pickShake', () => {
  test('a critical hit shakes, seeded by its seq', () => {
    expect(pickShake([hit(7, { crit: true })], null)).toEqual({ power: CRIT_POWER, seed: 7 })
  })

  test('Overhead Slam shakes even without a crit', () => {
    expect(pickShake([hit(2, { ability: 'overheadSlam' })], null)).toEqual({ power: SLAM_POWER, seed: 2 })
  })

  test('the boss dying shakes, any other death does not', () => {
    const death = (target) => ({ seq: 5, type: 'death', target })
    expect(pickShake([death(9)], 9)).toEqual({ power: BOSS_POWER, seed: 5 })
    expect(pickShake([death(4)], 9)).toBeNull()
    // 보스가 아직 없을 때(null) 죽은 몬스터는 보스로 치지 않는다.
    expect(pickShake([death(4)], null)).toBeNull()
  })

  test('an id of 0 still counts as the boss', () => {
    expect(pickShake([{ seq: 1, type: 'death', target: 0 }], 0)).toEqual({ power: BOSS_POWER, seed: 1 })
  })

  test('ordinary hits do not shake', () => {
    expect(pickShake([hit(1)], null)).toBeNull()
    expect(pickShake([{ seq: 2, type: 'cast', source: 'player', ability: 'overheadSlam' }], null)).toBeNull()
  })

  test('bleed does not shake, even on a crit', () => {
    expect(pickShake([hit(1, { ability: 'bleed', crit: true })], null)).toBeNull()
  })

  test('damage the player takes does not shake', () => {
    expect(pickShake([hit(1, { source: 3, target: 'player', crit: true })], null)).toBeNull()
    expect(pickShake([hit(2, { source: 'bursting', target: 'player', ability: 'bursting' })], null)).toBeNull()
  })

  test('the strongest event of the batch wins', () => {
    const batch = [hit(1, { crit: true }), { seq: 2, type: 'death', target: 9 }, hit(3, { ability: 'overheadSlam' })]
    expect(pickShake(batch, 9)).toEqual({ power: BOSS_POWER, seed: 2 })
  })

  test('no events, no shake', () => {
    expect(pickShake([], 9)).toBeNull()
  })
})

describe('shakeAmplitude', () => {
  test('starts at full power, halves midway, ends at zero', () => {
    expect(shakeAmplitude(0, 2)).toBe(2)
    expect(shakeAmplitude(SHAKE_MS / 2, 2)).toBe(1)
    expect(shakeAmplitude(SHAKE_MS, 2)).toBe(0)
    expect(shakeAmplitude(SHAKE_MS * 5, 2)).toBe(0)
  })

  // rAF의 now가 시작 시각보다 이를 수 있다(motion.js의 slideAt과 같은 사정).
  test('does not exceed full power before the start', () => {
    expect(shakeAmplitude(-30, 2)).toBe(2)
  })
})

describe('shakeOffset', () => {
  const sample = (power, seed, scale, dpr) => {
    const offsets = []
    for (let t = 0; t < SHAKE_MS; t += 5) offsets.push(shakeOffset(t, power, seed, scale, dpr))
    return offsets
  }

  test('is deterministic for the same seed and different for another', () => {
    expect(sample(2, 11, 3, 2)).toEqual(sample(2, 11, 3, 2))
    expect(sample(2, 11, 3, 2)).not.toEqual(sample(2, 12, 3, 2))
  })

  test('never leaves the amplitude and is whole screen pixels', () => {
    for (const dpr of [1, 2]) {
      for (const { x, y } of sample(2, 5, 3, dpr)) {
        expect(Math.abs(x)).toBeLessThanOrEqual(2 * 3)
        expect(Math.abs(y)).toBeLessThanOrEqual(2 * 3)
        // dpr 1이면 정수 px, 레티나(2)면 0.5px 단위여야 그림이 흐려지지 않는다.
        expect(Number.isInteger(x * dpr)).toBe(true)
        expect(Number.isInteger(y * dpr)).toBe(true)
      }
    }
  })

  test('actually moves, and scales with the tile scale', () => {
    const small = sample(2, 5, 1, 1).map(({ x, y }) => Math.abs(x) + Math.abs(y))
    const big = sample(2, 5, 4, 1).map(({ x, y }) => Math.abs(x) + Math.abs(y))
    expect(Math.max(...small)).toBeGreaterThan(0)
    expect(Math.max(...big)).toBeGreaterThan(Math.max(...small))
  })

  test('decays: the late half moves less than the early half', () => {
    const size = (list) => list.reduce((sum, { x, y }) => sum + Math.abs(x) + Math.abs(y), 0)
    const all = sample(2, 5, 4, 1)
    const half = all.length / 2
    expect(size(all.slice(half))).toBeLessThan(size(all.slice(0, half)))
  })

  test('is exactly still at and after the end, with no negative zero', () => {
    expect(shakeOffset(SHAKE_MS, 2, 5, 3, 2)).toEqual({ x: 0, y: 0 })
    expect(shakeOffset(SHAKE_MS + 100, 2, 5, 3, 2)).toEqual({ x: 0, y: 0 })
    for (let seed = 0; seed < 50; seed++) {
      for (let t = 0; t < SHAKE_MS; t += 10) {
        const { x, y } = shakeOffset(t, 1, seed, 1, 1)
        expect(Object.is(x, -0)).toBe(false)
        expect(Object.is(y, -0)).toBe(false)
      }
    }
  })

  test('is not stuck on one value within a shake', () => {
    expect(new Set(sample(2, 5, 4, 1).map(({ x }) => x)).size).toBeGreaterThan(2)
  })
})

describe('replaces', () => {
  test('anything replaces nothing', () => {
    expect(replaces(null, 0, 1)).toBe(true)
  })

  test('a stronger shake replaces a weaker running one', () => {
    expect(replaces({ power: CRIT_POWER }, 10, BOSS_POWER)).toBe(true)
  })

  test('an equal or weaker one leaves the running shake alone', () => {
    expect(replaces({ power: BOSS_POWER }, 0, BOSS_POWER)).toBe(false)
    expect(replaces({ power: BOSS_POWER }, 10, CRIT_POWER)).toBe(false)
  })

  test('a running shake that has nearly faded yields to a fresh weaker one', () => {
    expect(replaces({ power: BOSS_POWER }, SHAKE_MS - 10, CRIT_POWER)).toBe(true)
  })

  test('a finished shake yields to anything', () => {
    expect(replaces({ power: BOSS_POWER }, SHAKE_MS, CRIT_POWER)).toBe(true)
  })
})
