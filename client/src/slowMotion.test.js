// 보스를 잡은 뒤 느려지는 시계의 테스트(L1~L6, J 승인 2026-12-02). 구현을 `return now`로 바꿔 두고
// L3~L5가 실패하는 것을 확인했다. L1·L2·L6은 "건드리지 않는다"를 지키는 케이스라 그때도 통과한다.

import { describe, expect, test } from 'vitest'
import { slowedNow, SLOW_MS, SLOW_RATE } from './slowMotion.js'

const FROM = 10_000

describe('slowedNow', () => {
  // L1: 클리어 전에는 시작 시각이 없다.
  test('passes time through when there is no slow motion', () => {
    expect(slowedNow(12_345, null)).toBe(12_345)
  })

  // L2: rAF의 now는 프레임 시작 시각이라 slowFrom보다 이를 수 있다.
  test('passes time through before slow motion starts', () => {
    expect(slowedNow(FROM - 16, FROM)).toBe(FROM - 16)
  })

  // L3
  test('runs at SLOW_RATE inside the slow part', () => {
    expect(slowedNow(FROM + 1000, FROM)).toBeCloseTo(FROM + 1000 * SLOW_RATE)
  })

  // L4: 수치가 바뀌어도 맞도록 상수로 쓰되, 지금 값(0.3·1500)에서의 뜻을 하나 박아 둔다.
  test('ends the slow part SLOW_MS × SLOW_RATE later', () => {
    expect(slowedNow(FROM + SLOW_MS, FROM)).toBeCloseTo(FROM + SLOW_MS * SLOW_RATE)
    expect(SLOW_MS * SLOW_RATE).toBeCloseTo(450)
  })

  // L5: 결과창 뒤에서도 몸은 계속 숨 쉬므로 다시 1배로 흐른다.
  test('goes back to normal speed after the slow part', () => {
    expect(slowedNow(FROM + SLOW_MS + 1000, FROM)).toBeCloseTo(FROM + SLOW_MS * SLOW_RATE + 1000)
  })

  // L6: 시각이 뒤로 가면 진행도가 거꾸로 돌아 이펙트가 되감긴다.
  test('never goes backwards', () => {
    let last = -Infinity
    for (let now = FROM - 500; now <= FROM + SLOW_MS + 500; now += 50) {
      const t = slowedNow(now, FROM)
      expect(t).toBeGreaterThanOrEqual(last)
      last = t
    }
  })
})
