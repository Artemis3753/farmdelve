import { describe, expect, it } from 'vitest'
import { bleedRatio, tooltipLines } from './skills.js'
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

describe('tooltipLines', () => {
  it('T1-9: the Brutal Swing size cell reads 3×2, and 3×3 with the talent', () => {
    // 둘째 줄의 둘째 칸이 크기다(왼쪽은 피해, 오른쪽은 크기).
    expect(tooltipLines('brutalSwing', 10)[1][1]).toBe('3×2')
    expect(tooltipLines('brutalSwing', 10, ['brutal_swing_wide'])[1][1]).toBe('3×3')
  })

  it('T2-9: the Whirling Slash size cell reads 3×3, and 5×5 with the talent', () => {
    // 둘째 줄의 둘째 칸이 크기다(왼쪽은 이름, 오른쪽은 크기).
    expect(tooltipLines('whirlingSlash', 10)[1][1]).toBe('3×3')
    expect(tooltipLines('whirlingSlash', 10, ['whirling_slash_wide'])[1][1]).toBe('5×5')
  })
})
