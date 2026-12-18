import { describe, expect, it } from 'vitest'
import { bleedRatio, talentEffect, tooltipLines } from './skills.js'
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

  it('T3-9: only the 5-point Overhead Slam row gets a refund cell, and only with the talent', () => {
    // 첫 줄은 분노 범위, 그 아래가 1~5포인트 줄이다(5포인트는 여섯째).
    const without = tooltipLines('overheadSlam', 10)
    const withTalent = tooltipLines('overheadSlam', 10, ['overhead_slam_refund'])

    expect(without[5]).toHaveLength(1)
    expect(withTalent[5]).toHaveLength(2)
    expect(withTalent[4]).toHaveLength(1)
  })

  it('T4-12: the Brutal Swing Rage row gets an in-rift cell only with the talent', () => {
    // 첫 줄이 분노 줄이다(왼쪽 "분노 +0.5 / 대상", 오른쪽에 균열 안의 값).
    expect(tooltipLines('brutalSwing', 10)[0]).toHaveLength(1)
    expect(tooltipLines('brutalSwing', 10, ['tilling_double_rage'])[0]).toHaveLength(2)
  })

  it('T5-12: only the 5-point Overhead Slam row gets a crit cell, and only with the talent', () => {
    const without = tooltipLines('overheadSlam', 10)
    const withTalent = tooltipLines('overheadSlam', 10, ['spender_always_crit'])
    const both = tooltipLines('overheadSlam', 10, ['spender_always_crit', 'overhead_slam_refund'])

    expect(without[5]).toHaveLength(1)
    expect(withTalent[5]).toHaveLength(2)
    expect(withTalent[4]).toHaveLength(1)
    expect(both[5]).toHaveLength(3)
  })
})

describe('talentEffect', () => {
  it('TE1: each talent names the skill it changes, when it applies, and the number before and after', () => {
    const rows = [
      ['brutal_swing_wide', 'brutalSwing', null, 'Range 3×2 → 3×3'],
      ['whirling_slash_wide', 'whirlingSlash', null, 'Range 3×3 → 5×5'],
      ['overhead_slam_refund', 'overheadSlam', 'At 5 Rage', 'Rage refund 0 → 2'],
      ['tilling_double_rage', 'brutalSwing', 'In Tilling rift', 'Rage / target 0.5 → 1'],
      ['spender_always_crit', 'overheadSlam', 'At 5 Rage', 'Crit 100%'],
    ]
    for (const [effectKey, skill, condition, change] of rows) {
      expect(talentEffect(effectKey)).toEqual({ skill, condition, change })
    }
  })

  it('TE2: an unknown effect key gives null, so a talent added to the table before the screen knows it still lists', () => {
    expect(talentEffect('not_a_talent')).toBeNull()
  })
})

describe('tooltipLines — Cork It', () => {
  it('CT1: cooldown, then what it does', () => {
    expect(tooltipLines('corkIt', 10)).toEqual([['Cooldown 10s'], ['Interrupt']])
  })
})
