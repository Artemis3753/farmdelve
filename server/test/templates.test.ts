// /api/templates의 단수 표. 던전 시작 창이 런을 열기 전에 제한 시간과 보상을 보여 줄 때 쓴다. 정답은 시드 숫자를
// 손으로 적는다 — 쿼리와 같은 식으로 만들면 둘이 같이 틀린다.
import { describe, it, expect } from 'vitest';
import { getTemplates } from '../services/templates.js';

describe('getTemplates upgrades', () => {
  it('UG2: success rates are 90 to 75, then 70, 40, then 50 for +11 to +15 and 40 for +16 to +20', async () => {
    const { upgrades } = await getTemplates();

    expect(upgrades.map((u) => u.successRate)).toEqual([
      90, 85, 80, 75, 70, 70, 70, 70, 40, 40, 50, 50, 50, 50, 50, 40, 40, 40, 40, 40,
    ]);
  });

  it('DT2a: +11 to +15 cost Heirloom Crests and 120 gold, +16 to +20 cost Prize Crests and 160 gold', async () => {
    const { upgrades, stacks } = await getTemplates();
    const nameOf = (id: number) => stacks.find((s) => s.stackTemplateId === id)?.name;

    expect(
      upgrades.slice(10).map((u) => [u.upgradeLevel, nameOf(u.crestStackTemplateId), u.crestAmount, u.goldCost]),
    ).toEqual([
      [11, 'Heirloom Crest', 1, 120],
      [12, 'Heirloom Crest', 1, 120],
      [13, 'Heirloom Crest', 2, 120],
      [14, 'Heirloom Crest', 2, 120],
      [15, 'Heirloom Crest', 3, 120],
      [16, 'Prize Crest', 1, 160],
      [17, 'Prize Crest', 1, 160],
      [18, 'Prize Crest', 2, 160],
      [19, 'Prize Crest', 2, 160],
      [20, 'Prize Crest', 3, 160],
    ]);
  });
});

describe('getTemplates tiers', () => {
  it('TT1: twenty tiers in order, and tier 1 is 300 seconds for 100 gold and 5 Seed Crests', async () => {
    const { tiers, stacks } = await getTemplates();
    const seedCrest = stacks.find((s) => s.name === 'Seed Crest');

    expect(tiers.map((t) => t.tier)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(tiers[0]).toEqual({
      tier: 1,
      timeLimitSeconds: 300,
      rewardGold: 100,
      rewardCrestStackTemplateId: seedCrest?.stackTemplateId,
      rewardCrestAmount: 5,
    });
  });

  it('TT2: time limits step 5 / 6 / 7 minutes by band, and gold grows from 100 to 405', async () => {
    const { tiers } = await getTemplates();

    expect(tiers.map((t) => t.timeLimitSeconds)).toEqual([
      300, 300, 300, 300, 360, 360, 360, 360, 420, 420, 420, 420, 420, 420, 420, 420, 420, 420, 420, 420,
    ]);
    // 100 × 몬스터 배율 반올림 — 1~4단 8%, 5단부터 12%(2026-12-06). 손으로 계산한 값이다:
    // 4단 배율이 1.08³ = 1.2597이라 5단은 100 × 1.2597 × 1.12 = 141, 10단은 100 × 1.2597 × 1.12⁶ = 249.
    // 11단부터는 10단 배율에 5%씩이다: 100 × 2.4864 × 1.05^(단 - 10).
    expect(tiers.map((t) => t.rewardGold)).toEqual([
      100, 108, 117, 126, 141, 158, 177, 198, 222, 249, 261, 274, 288, 302, 317, 333, 350, 367, 386, 405,
    ]);
  });

  it('DT2b: tiers 11-15 pay 5 Heirloom Crests, tiers 16-20 pay 5 Prize Crests', async () => {
    const { tiers, stacks } = await getTemplates();
    const nameOf = (id: number) => stacks.find((s) => s.stackTemplateId === id)?.name;

    expect(tiers.slice(10).map((t) => [nameOf(t.rewardCrestStackTemplateId), t.rewardCrestAmount])).toEqual([
      ...Array(5).fill(['Heirloom Crest', 5]),
      ...Array(5).fill(['Prize Crest', 5]),
    ]);
  });
});

// 몹 22 → 32마리(2026-12-16). 모든 팩이 4마리다. 배치 코드의 자리가 4개라 그 이상은 넣을 수 없다.
describe('getTemplates packs', () => {
  it('PA1: eight packs of four, 32 monsters, and pack 3 holds two Threshers', async () => {
    const { packs, monsters } = await getTemplates();
    const sizes = new Map<number, number>();
    for (const row of packs) sizes.set(row.packNumber, (sizes.get(row.packNumber) ?? 0) + row.amount);

    expect([...sizes.entries()].sort(([a], [b]) => a - b)).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8].map((packNumber) => [packNumber, 4]),
    );
    const thresher = monsters.find((m) => m.name === 'Thresher')!.monsterTemplateId;
    expect(packs.find((p) => p.packNumber === 3 && p.monsterTemplateId === thresher)?.amount).toBe(2);
  });
});

// 씨앗 난사(PR 9, 2026-12-16). 원거리 몹인지는 이름이 아니라 is_ranged로 가른다.
describe('getTemplates monsters', () => {
  it('RA1: only the Seedspitter is ranged', async () => {
    const { monsters } = await getTemplates();

    expect(monsters.filter((m) => m.isRanged).map((m) => m.name)).toEqual(['Seedspitter']);
  });
});

// 조합 음식(2026-12-15). 재료와 능력치는 서버가 레시피·음식 한 줄 안에 배열로 묶어 보낸다. 정답은 손으로 적는다.
describe('getTemplates recipes and foods', () => {
  it('RC1: every recipe carries an ingredients array; Potato Pie needs 3 Potato and 3 Wheat, refining needs 5 Ironroot', async () => {
    const { recipes, stacks } = await getTemplates();
    const idOf = (name: string) => stacks.find((s) => s.name === name)?.stackTemplateId;
    const recipeMaking = (name: string) => recipes.find((r) => r.craftedStackTemplateId === idOf(name));

    for (const recipe of recipes) {
      expect(recipe.ingredients.length).toBeGreaterThan(0);
    }

    const sortById = (list: { stackTemplateId: number; amount: number }[]) =>
      [...list].sort((a, b) => a.stackTemplateId - b.stackTemplateId);
    expect(sortById(recipeMaking('Potato Pie')!.ingredients)).toEqual(
      sortById([
        { stackTemplateId: idOf('Potato')!, amount: 3 },
        { stackTemplateId: idOf('Wheat')!, amount: 3 },
      ]),
    );
    expect(recipeMaking('Refined Ironroot')!.ingredients).toEqual([
      { stackTemplateId: idOf('Ironroot'), amount: 5 },
    ]);
  });

  it('FT1: each food is one row with a bonuses array: Potato Pie HP 7 then crit 4, Spicy Mash HP 7 then attack 7, Bread crit 5 only', async () => {
    const { foods, stacks } = await getTemplates();
    const foodNamed = (name: string) =>
      foods.find((f) => f.stackTemplateId === stacks.find((s) => s.name === name)?.stackTemplateId);
    expect(foods.filter((f) => f.stackTemplateId === foodNamed('Potato Pie')?.stackTemplateId)).toHaveLength(1);
    // 화면이 줄 순서를 그대로 쓰므로 순서도 계약이다: HP, 공격력, 치명타.
    expect(foodNamed('Potato Pie')!.bonuses).toEqual([
      { stat: 'maxHp', bonusPercent: 7 },
      { stat: 'crit', bonusPercent: 4 },
    ]);
    expect(foodNamed('Spicy Mash')!.bonuses).toEqual([
      { stat: 'maxHp', bonusPercent: 7 },
      { stat: 'attackPower', bonusPercent: 7 },
    ]);
    expect(foodNamed('Bread')!.bonuses).toEqual([{ stat: 'crit', bonusPercent: 5 }]);
  });
});
