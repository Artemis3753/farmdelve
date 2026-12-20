import { describe, expect, test } from 'vitest'
import { nextPoint, spentPoints, talentColumns, toggled } from './talentRows.js'

// 서버 templates와 같은 모양. 갈래와 비용은 seed.sql에서 몇 개만 가져왔다.
const TALENTS = [
  { talentTemplateId: 1, effectKey: 'thrust_execute', branch: 'single', pointCost: 1 },
  { talentTemplateId: 4, effectKey: 'rage_cheap_slam', branch: 'single', pointCost: 3 },
  { talentTemplateId: 7, effectKey: 'spin_momentum', branch: 'area', pointCost: 2 },
  { talentTemplateId: 9, effectKey: 'pickup_rage', branch: 'survival', pointCost: 1 },
]
const PRICES = [
  { pointNumber: 1, goldCost: 100, cropAmount: 3, requiredTierCleared: 2 },
  { pointNumber: 2, goldCost: 200, cropAmount: 6, requiredTierCleared: 4 },
]
const CROPS = [11, 12, 13]
const stacks = (amount) => CROPS.map((stackTemplateId) => ({ stackTemplateId, amount }))
const profile = (overrides = {}) => ({ gold: 0, highestTierCleared: 0, talentPoints: 0, talents: [], stacks: [], ...overrides })

describe('talentColumns', () => {
  test('TR1: three columns in the single, area, survival order, keeping the template order', () => {
    const columns = talentColumns(TALENTS, profile())

    expect(columns.map((column) => column.branch)).toEqual(['single', 'area', 'survival'])
    expect(columns[0].talents.map((talent) => talent.talentTemplateId)).toEqual([1, 4])
  })

  test('TR2: what is left of the points decides between available and short', () => {
    const [single, area, survival] = talentColumns(TALENTS, profile({ talentPoints: 3, talents: [1] }))

    expect(single.talents.map((talent) => talent.state)).toEqual(['selected', 'short'])
    expect(area.talents[0].state).toBe('available')
    expect(survival.talents[0].state).toBe('available')
  })

  test('TR3: spent points are the costs of the switched-on talents', () => {
    expect(spentPoints(TALENTS, [4, 7])).toBe(5)
    expect(spentPoints(TALENTS, [])).toBe(0)
  })

  test('TR4: a click adds the talent, and a second click takes it off', () => {
    expect(toggled([1], 7)).toEqual([1, 7])
    expect(toggled([1, 7], 1)).toEqual([7])
  })
})

describe('nextPoint', () => {
  test('TR5: the next price is the one after the bought points', () => {
    expect(nextPoint(PRICES, CROPS, profile({ talentPoints: 1 }))).toMatchObject({ pointNumber: 2, goldCost: 200 })
    expect(nextPoint(PRICES, CROPS, profile({ talentPoints: 2 }))).toEqual({ state: 'maxed' })
  })

  test('TR6: an uncleared tier is locked even with everything in the bag', () => {
    const rich = profile({ gold: 999, highestTierCleared: 1, stacks: stacks(99) })

    expect(nextPoint(PRICES, CROPS, rich).state).toBe('locked')
  })

  test('TR7: short gold or one short crop is short, and exactly enough is buyable', () => {
    const exact = profile({ gold: 100, highestTierCleared: 2, stacks: stacks(3) })
    const noChili = { ...exact, stacks: stacks(3).slice(0, 2) }

    expect(nextPoint(PRICES, CROPS, exact).state).toBe('buyable')
    expect(nextPoint(PRICES, CROPS, { ...exact, gold: 99 })).toMatchObject({ state: 'short', goldShort: true })
    expect(nextPoint(PRICES, CROPS, noChili).state).toBe('short')
    expect(nextPoint(PRICES, CROPS, noChili).crops.map((crop) => crop.short)).toEqual([false, false, true])
  })
})
