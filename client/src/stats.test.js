import { describe, expect, test } from 'vitest'
import { applyFood, gearStats, sheetDiff, sheetStats, talentKeys, upgradedStat } from './stats.js'

// 케이스 목록과 이유는 docs/test-plan.md의 Q절(GS1~GS8)에 있다. 정답은 백로그 공식
// base × (1 + 0.1 × 단계)에서 손으로 뽑은 숫자다.

// /api/templates의 gear 모양에서 필요한 필드만. 값은 시드와 같다(낫 공격력 10, 방어구 체력 500·방어력 28, 다섯 다 치명타 10).
const TEMPLATES = {
  gear: [
    { gearTemplateId: 1, baseAttackPower: 10, baseHealth: 0, baseArmor: 0, baseCrit: 10 },
    { gearTemplateId: 2, baseAttackPower: 0, baseHealth: 500, baseArmor: 28, baseCrit: 10 },
    { gearTemplateId: 3, baseAttackPower: 0, baseHealth: 500, baseArmor: 28, baseCrit: 10 },
    { gearTemplateId: 4, baseAttackPower: 0, baseHealth: 500, baseArmor: 28, baseCrit: 10 },
    { gearTemplateId: 5, baseAttackPower: 0, baseHealth: 500, baseArmor: 28, baseCrit: 10 },
  ],
}

// /api/player의 gear·equipped 모양. 모자 +3, 바지 +10, 나머지 +0이 끼워져 있고, 가방에 여분 모자 +3(6번)이 있다.
const PLAYER = {
  gear: [
    { gearInstanceId: 1, gearTemplateId: 1, upgradeLevel: 0 },
    { gearInstanceId: 2, gearTemplateId: 2, upgradeLevel: 3 },
    { gearInstanceId: 3, gearTemplateId: 3, upgradeLevel: 0 },
    { gearInstanceId: 4, gearTemplateId: 4, upgradeLevel: 10 },
    { gearInstanceId: 5, gearTemplateId: 5, upgradeLevel: 0 },
    { gearInstanceId: 6, gearTemplateId: 2, upgradeLevel: 3 },
  ],
  equipped: { weapon: 1, head: 2, chest: 3, legs: 4, feet: 5 },
}

describe('gear stats (Q)', () => {
  test('GS1: +0 keeps the base, +10 doubles it, +20 triples it, and 28 at +7 (47.6) rounds to 48', () => {
    expect(upgradedStat(500, 0)).toBe(500)
    expect(upgradedStat(10, 10)).toBe(20)
    expect(upgradedStat(10, 20)).toBe(30)
    expect(upgradedStat(28, 7)).toBe(48)
  })

  test('GS2: only the five equipped pieces count — the spare +3 hat in the bag does not', () => {
    // 체력: 모자 500 × 1.3 = 650, 바지 500 × 2 = 1000, 셔츠·신발 500씩 → 2650.
    // 방어력: 28 × 1.3 = 36.4 → 36, 28 × 2 = 56, 28 + 28 → 148. 여분 모자를 셌다면 3300·184가 된다.
    // 치명타: 모자 13, 바지 20, 낫·셔츠·신발 10씩 → 63.
    expect(gearStats(PLAYER, TEMPLATES)).toEqual({ attackPower: 10, maxHp: 2650, armor: 148, crit: 63 })
  })

  test('GS3: an empty slot is skipped', () => {
    const noHat = { ...PLAYER, equipped: { ...PLAYER.equipped, head: null } }

    // GS2에서 모자 몫(650, 36, 13)만 빠진다.
    expect(gearStats(noHat, TEMPLATES)).toEqual({ attackPower: 10, maxHp: 2000, armor: 112, crit: 50 })
  })

  test('GS8: crit comes from all five slots, the weapon included, with upgrades', () => {
    // 낫을 +5로: 10 × 1.5 = 15. 나머지는 GS2와 같아서 15 + 13 + 10 + 20 + 10 = 68.
    const sharpScythe = {
      ...PLAYER,
      gear: PLAYER.gear.map((g) => (g.gearInstanceId === 1 ? { ...g, upgradeLevel: 5 } : g)),
    }

    expect(gearStats(sharpScythe, TEMPLATES).crit).toBe(68)
  })
})

// 음식(2026-12-05, docs/test-plan.md X절). foods는 /api/templates의 모양이다. 2026-12-15부터 능력치는 bonuses
// 배열에 담긴다(조합 음식은 둘을 올린다).
describe('applyFood', () => {
  const BASE = { attackPower: 15, maxHp: 2000, armor: 112, crit: 50 }
  const food = (...bonuses) => ({ stackTemplateId: 1, bonuses })
  const bonus = (stat, bonusPercent) => ({ stat, bonusPercent })

  test('FD5: Mashed Potato raises health by 10% and nothing else', () => {
    expect(applyFood(BASE, food(bonus('maxHp', 10)))).toEqual({ ...BASE, maxHp: 2200 })
  })

  test('FD6: Chili Stew raises attack power by 10%, rounded', () => {
    // 15 × 1.1 = 16.5 → 17
    expect(applyFood(BASE, food(bonus('attackPower', 10)))).toEqual({ ...BASE, attackPower: 17 })
  })

  test('FD7: Bread adds 5 points of crit chance, not crit rating', () => {
    expect(applyFood(BASE, food(bonus('crit', 5)))).toEqual({ ...BASE, critBonus: 0.05 })
  })

  test('FD8: without food the stats are unchanged', () => {
    expect(applyFood(BASE, undefined)).toEqual(BASE)
  })

  test('FD10: Potato Pie raises health by 7% and adds 4 points of crit chance', () => {
    // 2000 × 1.07 = 2140
    expect(applyFood(BASE, food(bonus('maxHp', 7), bonus('crit', 4)))).toEqual({
      ...BASE,
      maxHp: 2140,
      critBonus: 0.04,
    })
  })

  test('FD11: Spicy Mash raises health and attack power together, each rounded', () => {
    // 2000 × 1.07 = 2140, 15 × 1.07 = 16.05 → 16
    expect(applyFood(BASE, food(bonus('maxHp', 7), bonus('attackPower', 7)))).toEqual({
      ...BASE,
      maxHp: 2140,
      attackPower: 16,
    })
  })
})

// 거처 능력치 판(2026-12-10). Power는 치명타까지 넣은 평균 한 방: 공격력 × (1 + 치명타 확률), 치명타가 2배라서다.
describe('sheetStats', () => {
  test('SH1: all five at +10', () => {
    // 치명타 0.05 + 100/1100, 감소 224/1224, Power 20 × 1.1409 = 22.8 → 23
    const sheet = sheetStats({ attackPower: 20, maxHp: 4000, armor: 224, crit: 100 })
    expect(sheet).toMatchObject({ power: 23, attackPower: 20, maxHp: 4000, armor: 224 })
    expect(sheet.critChance).toBeCloseTo(0.1409, 4)
    expect(sheet.reduction).toBeCloseTo(0.183, 4)
  })

  test('SH2: no crit rating and no armor leaves the base 5% and no reduction', () => {
    // 100 × 1.05 = 105
    const sheet = sheetStats({ attackPower: 100, maxHp: 2000, armor: 0, crit: 0 })
    expect(sheet).toMatchObject({ power: 105, critChance: 0.05, reduction: 0 })
  })
})

// 보유 특성은 id로 오고, 전투 규칙은 effectKey로 찾는다. 둘을 잇는 곳이 talentKeys다.
describe('talentKeys', () => {
  const TALENTS = {
    talents: [
      { talentTemplateId: 1, effectKey: 'brutal_swing_wide' },
      { talentTemplateId: 2, effectKey: 'whirling_slash_wide' },
      { talentTemplateId: 3, effectKey: 'overhead_slam_refund' },
    ],
  }

  test('maps the owned ids to effect keys in tree order', () => {
    expect(talentKeys({ talents: [3, 1] }, TALENTS)).toEqual(['brutal_swing_wide', 'overhead_slam_refund'])
  })

  test('is empty when nothing is owned', () => {
    expect(talentKeys({ talents: [] }, TALENTS)).toEqual([])
  })
})

describe('sheet difference for a bag piece', () => {
  // 모자 템플릿에 칸 이름이 있어야 어느 칸과 바꿀지 안다.
  const templates = {
    gear: TEMPLATES.gear.map((g, i) => ({ ...g, slot: ['weapon', 'head', 'chest', 'legs', 'feet'][i] })),
  }
  const player = (equippedHat, bagHat) => ({
    ...PLAYER,
    gear: PLAYER.gear.map((g) => {
      if (g.gearInstanceId === 2) return { ...g, upgradeLevel: equippedHat }
      if (g.gearInstanceId === 6) return { ...g, upgradeLevel: bagHat }
      return g
    }),
  })
  const diff = (equippedHat, bagHat) => {
    const who = player(equippedHat, bagHat)
    return sheetDiff(who, templates, who.gear[5])
  }

  test('a better hat raises HP, armor, crit and power but not attack', () => {
    const better = diff(0, 3)

    expect(better).toMatchObject({ maxHp: 150, armor: 8 })
    expect(better.critChance).toBeGreaterThan(0)
    expect(better).not.toHaveProperty('attackPower')
  })

  test('a worse hat gives negative numbers', () => {
    const worse = diff(3, 0)

    expect(worse).toMatchObject({ maxHp: -150, armor: -8 })
    expect(worse.critChance).toBeLessThan(0)
  })

  test('the piece replaces the one in its own slot', () => {
    // 가방의 +10 신발을 끼우면 +0 신발과 바뀐다. 모자 칸은 그대로다.
    const boots = { gearInstanceId: 7, gearTemplateId: 5, upgradeLevel: 10 }
    const who = { ...PLAYER, gear: [...PLAYER.gear, boots] }

    expect(sheetDiff(who, templates, boots)).toMatchObject({ maxHp: 500, armor: 28 })
  })

  test('an equal hat changes nothing', () => {
    expect(diff(3, 3)).toEqual({})
  })
})
