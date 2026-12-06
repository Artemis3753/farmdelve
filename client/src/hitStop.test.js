// 히트스톱 시계의 테스트. 시계가 지켜야 할 성질(뒤로 가지 않는다, 실제를 넘지 않는다, 따라잡으면 실제와 같다)을
// 여러 멈춤 배치에 대해 확인하고, 멈추는 동안·따라잡는 동안의 값을 숫자로 한두 개 박아 둔다.

import { describe, expect, test } from 'vitest'
import {
  CATCH_UP_RATE,
  HIT_STOP_MS,
  MAX_LAG_MS,
  hasHeavyHit,
  hitStopped,
  pruneStops,
  visualNow,
} from './hitStop.js'
import { SLOW_MS, slowedNow } from './slowMotion.js'

const T = 5_000
const stop = (at, duration = HIT_STOP_MS) => ({ at, duration })

// 실제 시각을 1ms씩 훑어 [실제, 그림] 쌍을 돌려준다.
function sweep(stops, from = T - 100, to = T + 2_000) {
  const values = []
  for (let now = from; now <= to; now++) values.push([now, hitStopped(now, stops)])
  return values
}

// 겹치는 것, 따로 떨어진 것, 따라잡는 도중에 또 오는 것, 상한을 치는 연타를 한 묶음으로 쓴다.
const LAYOUTS = {
  single: [stop(T)],
  same_instant: [stop(T), stop(T), stop(T)],
  overlapping: [stop(T), stop(T + 30), stop(T + 50, 20)],
  during_catch_up: [stop(T), stop(T + 100), stop(T + 190)],
  flurry: Array.from({ length: 12 }, (_, i) => stop(T + i * 70)),
  far_apart: [stop(T), stop(T + 1_500)],
}

describe('hitStopped', () => {
  test('passes time through with no stops', () => {
    expect(hitStopped(T, [])).toBe(T)
  })

  test('passes time through before the first stop', () => {
    expect(hitStopped(T - 16, [stop(T)])).toBe(T - 16)
  })

  test('stands still while the stop is on', () => {
    const stops = [stop(T)]
    expect(hitStopped(T + 20, stops)).toBeCloseTo(T)
    expect(hitStopped(T + HIT_STOP_MS, stops)).toBeCloseTo(T)
  })

  test('runs CATCH_UP_RATE times faster after the stop', () => {
    const stops = [stop(T)]
    const a = hitStopped(T + HIT_STOP_MS + 10, stops)
    const b = hitStopped(T + HIT_STOP_MS + 30, stops)
    expect((b - a) / 20).toBeCloseTo(CATCH_UP_RATE)
  })

  test('is back to real time exactly when the lag is paid off', () => {
    const stops = [stop(T)]
    const paid = T + HIT_STOP_MS + HIT_STOP_MS / (CATCH_UP_RATE - 1)
    expect(hitStopped(paid - 1, stops)).toBeLessThan(paid - 1)
    expect(hitStopped(paid, stops)).toBeCloseTo(paid)
    expect(hitStopped(paid + 500, stops)).toBeCloseTo(paid + 500)
  })

  test('folds stops that arrive during a stop into one (no stacking)', () => {
    // 같은 순간 세 건이어도, 멈춘 길이는 한 건과 같다.
    expect(hitStopped(T + 500, LAYOUTS.same_instant)).toBeCloseTo(hitStopped(T + 500, LAYOUTS.single))
    // 겹친 두 번째 멈춤은 더 늦게 끝나는 쪽으로 합쳐진다: 30ms 뒤에 와서 60ms → 90ms 지점에서 풀린다.
    const merged = [stop(T), stop(T + 30)]
    expect(hitStopped(T + 90, merged)).toBeCloseTo(T)
    expect(hitStopped(T + 100, merged)).toBeGreaterThan(T)
  })

  test('a short stop inside a long one does not release it early', () => {
    const nested = [stop(T), stop(T + 10, 20)]
    expect(hitStopped(T + 55, nested)).toBeCloseTo(T)
  })

  test('never lags more than MAX_LAG_MS, even in a flurry', () => {
    for (const [now, v] of sweep(LAYOUTS.flurry)) {
      expect(now - v).toBeLessThanOrEqual(MAX_LAG_MS + 1e-9)
    }
    // 상한에 실제로 닿는 입력이어야 위 검사가 뜻이 있다.
    const worst = Math.max(...sweep(LAYOUTS.flurry).map(([now, v]) => now - v))
    expect(worst).toBeCloseTo(MAX_LAG_MS)
  })

  for (const [name, stops] of Object.entries(LAYOUTS)) {
    describe(`layout: ${name}`, () => {
      const values = sweep(stops)

      test('never runs backwards', () => {
        for (let i = 1; i < values.length; i++) expect(values[i][1]).toBeGreaterThanOrEqual(values[i - 1][1])
      })

      test('never exceeds real time', () => {
        for (const [now, v] of values) expect(v).toBeLessThanOrEqual(now + 1e-9)
      })

      test('equals real time again after the catch-up ends', () => {
        const now = T + 5_000
        expect(hitStopped(now, stops)).toBeCloseTo(now)
      })
    })
  }

  test('ignores the order of unsorted stops without running backwards', () => {
    const values = sweep([stop(T + 100), stop(T)])
    for (let i = 1; i < values.length; i++) expect(values[i][1]).toBeGreaterThanOrEqual(values[i - 1][1])
  })
})

describe('visualNow', () => {
  test('is hitStopped when there is no slow motion', () => {
    expect(visualNow(T + 20, null, [stop(T)])).toBe(hitStopped(T + 20, [stop(T)]))
  })

  test('is slowedNow when there are no stops', () => {
    expect(visualNow(T + 700, T, [])).toBe(slowedNow(T + 700, T))
  })

  test('a stop during slow motion freezes the picture (stop times are real time)', () => {
    // 슬로모션 중에도 멈춤은 실제 시각 기준으로 걸려야 한다. 순서를 바꿔 느려진 시각에 멈춤을 걸면 단위가 섞여 안 멈춘다.
    const stops = [stop(T + 300)]
    expect(visualNow(T + 330, T, stops)).toBeCloseTo(visualNow(T + 300, T, stops))
  })

  test('slow motion starts after the stop releases, and the clock stays monotonic', () => {
    // 막타가 치명타: 멈춤과 슬로모션이 같은 순간에 시작한다.
    const stops = [stop(T)]
    expect(visualNow(T + HIT_STOP_MS, T, stops)).toBeCloseTo(T)
    let last = -Infinity
    for (let now = T - 50; now <= T + SLOW_MS + 500; now++) {
      const v = visualNow(now, T, stops)
      expect(v).toBeGreaterThanOrEqual(last)
      last = v
    }
    // 멈춤이 끝나고 한참 뒤에는 순수한 슬로모션과 같은 값이다(둘 다 1배 구간).
    expect(visualNow(T + SLOW_MS + 2_000, T, stops)).toBeCloseTo(slowedNow(T + SLOW_MS + 2_000, T))
  })
})

describe('pruneStops', () => {
  test('drops stops that are paid off long ago and keeps recent ones', () => {
    const kept = pruneStops([stop(T), stop(T + 10_000)], T + 10_000)
    expect(kept).toEqual([stop(T + 10_000)])
  })

  test('keeps a stop whose lag is not paid off yet', () => {
    const stops = [stop(T)]
    expect(pruneStops(stops, T + 100)).toEqual(stops)
  })

  test('keeps a stop that is followed by one arriving during its catch-up', () => {
    const stops = [stop(T), stop(T + 100)]
    expect(pruneStops(stops, T + 20_000)).toEqual([])
    expect(pruneStops(stops, T + 100 + 50)).toEqual(stops)
  })

  test('keeps an old stop while a later stop it feeds into is still unsettled', () => {
    // 첫 멈춤은 일찍 갚았어도, 따라잡는 도중에 온 둘째가 아직이면 둘 다 둔다(둘째의 lag는 첫째에서 이어진다).
    const stops = [stop(T), stop(T + 100)]
    expect(pruneStops(stops, T + 1_180)).toEqual(stops)
  })

  test('does not change the clock for any time after the cut', () => {
    const stops = [stop(T), stop(T + 40), stop(T + 3_000), stop(T + 3_050), stop(T + 9_000)]
    const now0 = T + 9_500
    const pruned = pruneStops(stops, now0)
    expect(pruned.length).toBeLessThan(stops.length)
    for (let now = now0; now < now0 + 600; now += 7) {
      expect(hitStopped(now, pruned)).toBeCloseTo(hitStopped(now, stops))
    }
  })

  test('keeps the list short over a long run of hits', () => {
    let stops = []
    for (let i = 0; i < 500; i++) {
      const at = T + i * 700
      stops = pruneStops([...stops, stop(at)], at)
    }
    expect(stops.length).toBeLessThanOrEqual(3)
  })
})

describe('hasHeavyHit', () => {
  const damage = (seq, extra) => ({ seq, type: 'damage', source: 'player', target: 1, ability: 'autoAttack', amount: 10, crit: false, ...extra })

  test('is true for a player crit', () => {
    expect(hasHeavyHit([damage(0, { crit: true })], -1)).toBe(true)
  })

  test('is true for Overhead Slam even without a crit', () => {
    expect(hasHeavyHit([damage(0, { ability: 'overheadSlam' })], -1)).toBe(true)
  })

  test('is false for plain hits, Whirling Slash and Furious Thrust', () => {
    const plain = [damage(0), damage(1, { ability: 'whirlingSlash' }), damage(2, { ability: 'furiousThrust' })]
    expect(hasHeavyHit(plain, -1)).toBe(false)
  })

  test('ignores bleed crits and damage taken by the player', () => {
    expect(hasHeavyHit([damage(0, { ability: 'bleed', crit: true })], -1)).toBe(false)
    expect(hasHeavyHit([{ seq: 1, type: 'damage', source: 3, target: 'player', ability: 'bite', amount: 5 }], -1)).toBe(false)
  })

  test('skips events already handled', () => {
    expect(hasHeavyHit([damage(4, { crit: true })], 4)).toBe(false)
    expect(hasHeavyHit([damage(4, { crit: true }), damage(5, { crit: true })], 4)).toBe(true)
  })
})
