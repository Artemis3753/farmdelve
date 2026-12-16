import { describe, expect, test } from 'vitest'
import { talentRows } from './talentRows.js'

// 서버 templates.talents와 같은 모양. 순서는 seed.sql과 같다(단 1~5, 가격 100~500).
const TALENTS = [
  { talentTemplateId: 1, effectKey: 'brutal_swing_wide', tier: 1, goldCost: 100, requiredTierCleared: 1 },
  { talentTemplateId: 2, effectKey: 'whirling_slash_wide', tier: 2, goldCost: 200, requiredTierCleared: 2 },
  { talentTemplateId: 3, effectKey: 'overhead_slam_refund', tier: 3, goldCost: 300, requiredTierCleared: 3 },
  { talentTemplateId: 4, effectKey: 'tilling_double_rage', tier: 4, goldCost: 400, requiredTierCleared: 4 },
  { talentTemplateId: 5, effectKey: 'spender_always_crit', tier: 5, goldCost: 500, requiredTierCleared: 5 },
]
const profile = (overrides = {}) => ({ gold: 0, highestTierCleared: 0, talents: [], ...overrides })
const stateOf = (rows, effectKey) => rows.find((row) => row.effectKey === effectKey).state

describe('talentRows', () => {
  test('TR1: one row per talent, in the template order, keeping the price and the tier', () => {
    const rows = talentRows(TALENTS, profile())

    expect(rows.map((row) => row.effectKey)).toEqual(TALENTS.map((talent) => talent.effectKey))
    expect(rows[2]).toMatchObject({ talentTemplateId: 3, tier: 3, goldCost: 300, requiredTierCleared: 3 })
  })

  test('TR2: a talent whose tier is not cleared is locked, even with enough gold', () => {
    const rows = talentRows(TALENTS, profile({ gold: 9999, highestTierCleared: 2 }))

    expect(stateOf(rows, 'whirling_slash_wide')).toBe('buyable')
    expect(stateOf(rows, 'overhead_slam_refund')).toBe('locked')
  })

  test('TR3: a cleared tier with too little gold is short, and exactly enough gold is buyable', () => {
    expect(stateOf(talentRows(TALENTS, profile({ gold: 99, highestTierCleared: 1 })), 'brutal_swing_wide')).toBe('short')
    expect(stateOf(talentRows(TALENTS, profile({ gold: 100, highestTierCleared: 1 })), 'brutal_swing_wide')).toBe('buyable')
  })

  test('TR4: an owned talent is owned, before the tier and gold are looked at', () => {
    const rows = talentRows(TALENTS, profile({ talents: [3] }))

    expect(stateOf(rows, 'overhead_slam_refund')).toBe('owned')
    expect(stateOf(rows, 'brutal_swing_wide')).toBe('locked')
  })

  test('TR5: a locked talent stays locked when the gold is short too (the tier is the reason shown first)', () => {
    expect(stateOf(talentRows(TALENTS, profile({ gold: 0, highestTierCleared: 0 })), 'tilling_double_rage')).toBe('locked')
  })
})
