import { describe, expect, it } from 'vitest'
import { bleedRatio } from './skills.js'
import { TICKS_PER_SECOND } from './combat/rules.js'

// 출혈 줄의 길이는 5c 출혈(14초)을 꽉 찬 줄로 잡는다.
const FULL = 14 * TICKS_PER_SECOND

describe('bleedRatio', () => {
  it('BR1: 5c 출혈이 막 걸렸을 때 줄이 가득 찬다', () => {
    expect(bleedRatio(100, 100 + FULL)).toBe(1)
  })

  it('BR2: 1c 출혈(6초)이 막 걸리면 14초 기준의 6/14만 찬다', () => {
    expect(bleedRatio(0, 6 * TICKS_PER_SECOND)).toBeCloseTo(6 / 14)
  })

  it('BR3: 갱신으로 5c 지속시간을 넘으면 1에서 자르고, 끝난 뒤에는 0이다', () => {
    expect(bleedRatio(0, FULL + 40)).toBe(1)
    expect(bleedRatio(500, 400)).toBe(0)
  })
})
