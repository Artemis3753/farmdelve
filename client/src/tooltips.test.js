import { describe, expect, test } from 'vitest'
import { gearTooltip, stackTooltip } from './tooltips.js'

// 호버 툴팁에 적는 값. 화면 없이 확인한다. 장비 숫자는 시드와 같고 강화 공식은 stats.js의 upgradedStat이다.

const TEMPLATES = {
  gear: [
    { gearTemplateId: 1, name: 'Solid Scythe', slot: 'weapon', baseAttackPower: 10, baseHealth: 0, baseArmor: 0, baseCrit: 10 },
    { gearTemplateId: 2, name: 'Straw Hat', slot: 'head', baseAttackPower: 0, baseHealth: 500, baseArmor: 28, baseCrit: 10 },
  ],
  stacks: [
    { stackTemplateId: 1, name: 'Seed Crest' },
    { stackTemplateId: 2, name: 'Sprout Crest' },
    { stackTemplateId: 3, name: 'Harvest Crest' },
    { stackTemplateId: 4, name: 'Wheat Seed' },
    { stackTemplateId: 5, name: 'Wheat' },
    { stackTemplateId: 6, name: 'Ironroot' },
    { stackTemplateId: 7, name: 'Refined Ironroot' },
    { stackTemplateId: 8, name: 'Potato Pie' },
  ],
  tiers: [
    { tier: 5, rewardCrestStackTemplateId: 2 },
    { tier: 8, rewardCrestStackTemplateId: 2 },
    { tier: 9, rewardCrestStackTemplateId: 3 },
    { tier: 10, rewardCrestStackTemplateId: 3 },
  ],
  crops: [{ seedStackTemplateId: 4, cropStackTemplateId: 5 }],
  recipes: [
    { craftedStackTemplateId: 2, ingredients: [{ stackTemplateId: 3, amount: 1 }] },
    { craftedStackTemplateId: 7, ingredients: [{ stackTemplateId: 6, amount: 5 }] },
    { craftedStackTemplateId: 8, ingredients: [{ stackTemplateId: 5, amount: 3 }] },
  ],
  foods: [
    {
      stackTemplateId: 8,
      bonuses: [
        { stat: 'maxHp', bonusPercent: 7 },
        { stat: 'crit', bonusPercent: 4 },
      ],
    },
  ],
}

const PLAYER = { stacks: [{ stackTemplateId: 3, amount: 3 }] }

const hat = (upgradeLevel) => ({ gearInstanceId: upgradeLevel + 100, gearTemplateId: 2, upgradeLevel })
const scythe = { gearInstanceId: 1, gearTemplateId: 1, upgradeLevel: 0 }

// 줄 하나를 [label, value, diff]로 줄여 비교한다.
const rows = (tooltip) => tooltip.lines.map((line) => [line.label, line.value ?? null, line.diff ?? null])

describe('gearTooltip', () => {
  test('G1: name, slot and only the stats the piece has', () => {
    const tip = gearTooltip(hat(0), null, TEMPLATES)

    expect(tip.title).toBe('Straw Hat')
    expect(tip.meta).toBe('Head')
    expect(tip.titleClass).toBeUndefined()
    expect(rows(tip)).toEqual([
      ['HP', 500, null],
      ['Armor', 28, null],
      ['Crit', 10, null],
    ])
  })

  test('G2: upgrades raise the numbers and mark the title', () => {
    const tip = gearTooltip(hat(3), null, TEMPLATES)

    expect(tip.title).toBe('Straw Hat +3')
    expect(rows(tip)).toEqual([
      ['HP', 650, null],
      ['Armor', 36, null],
      ['Crit', 13, null],
    ])
  })

  test('G2: the title takes the grade of the upgrade level', () => {
    expect(gearTooltip(hat(10), null, TEMPLATES).titleClass).toBe('grade-blue')
  })

  test('G3: the scythe has no HP or armor line', () => {
    expect(gearTooltip(scythe, null, TEMPLATES).meta).toBe('Weapon')
    expect(rows(gearTooltip(scythe, null, TEMPLATES))).toEqual([
      ['Attack', 10, null],
      ['Crit', 10, null],
    ])
  })

  test('G4: a better bag piece shows what it adds', () => {
    expect(rows(gearTooltip(hat(3), hat(0), TEMPLATES))).toEqual([
      ['HP', 650, 150],
      ['Armor', 36, 8],
      ['Crit', 13, 3],
    ])
  })

  test('G5: a worse bag piece shows what it takes away', () => {
    expect(rows(gearTooltip(hat(0), hat(3), TEMPLATES))).toEqual([
      ['HP', 500, -150],
      ['Armor', 28, -8],
      ['Crit', 10, -3],
    ])
  })

  test('G6: the same level shows no difference', () => {
    const other = { ...hat(3), gearInstanceId: 999 }

    expect(rows(gearTooltip(hat(3), other, TEMPLATES)).map(([, , diff]) => diff)).toEqual([null, null, null])
  })
})

describe('stackTooltip', () => {
  const tooltip = (name) => stackTooltip(name, PLAYER, TEMPLATES)

  test('S1: held amount, crest grade and the tiers that drop it', () => {
    expect(tooltip('Harvest Crest')).toEqual({
      title: 'Harvest Crest',
      titleClass: 'crest-harvest',
      meta: 'Owned 3',
      lines: [],
      sources: ['Tier 9–10'],
    })
  })

  test('S2: a crest that can also be converted lists both places', () => {
    expect(tooltip('Sprout Crest').sources).toEqual(['Tier 5–8', 'Smithy'])
  })

  test('S3, S4: seeds and crops come from the greenhouse', () => {
    expect(tooltip('Wheat Seed').sources).toEqual(['Greenhouse'])
    expect(tooltip('Wheat').sources).toEqual(['Greenhouse'])
    expect(tooltip('Wheat').titleClass).toBeUndefined()
  })

  test('S5: refined ironroot is made at the smithy', () => {
    expect(tooltip('Refined Ironroot').sources).toEqual(['Smithy'])
  })

  test('S6: food shows its bonuses and is cooked in the shelter', () => {
    expect(tooltip('Potato Pie').lines).toEqual([
      { label: 'HP +7%', className: 'food-maxHp' },
      { label: 'Crit +4%', className: 'food-crit' },
    ])
    expect(tooltip('Potato Pie').sources).toEqual(['Shelter'])
  })

  test('S7: something never held reads 0', () => {
    expect(tooltip('Seed Crest').meta).toBe('Owned 0')
  })
})
