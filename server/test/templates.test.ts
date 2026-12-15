// /api/templates의 단수 표. 던전 시작 창이 런을 열기 전에 제한 시간과 보상을 보여 줄 때 쓴다. 정답은 시드 숫자를
// 손으로 적는다 — 쿼리와 같은 식으로 만들면 둘이 같이 틀린다.
import { describe, it, expect } from 'vitest';
import { getTemplates } from '../services/templates.js';

describe('getTemplates upgrades', () => {
  it('UG2: success rates fall from 90 to 75 over the first four steps, then 70 and 40', async () => {
    const { upgrades } = await getTemplates();

    expect(upgrades.map((u) => u.successRate)).toEqual([90, 85, 80, 75, 70, 70, 70, 70, 40, 40]);
  });
});

describe('getTemplates tiers', () => {
  it('TT1: ten tiers in order, and tier 1 is 300 seconds for 100 gold and 5 Seed Crests', async () => {
    const { tiers, stacks } = await getTemplates();
    const seedCrest = stacks.find((s) => s.name === 'Seed Crest');

    expect(tiers.map((t) => t.tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(tiers[0]).toEqual({
      tier: 1,
      timeLimitSeconds: 300,
      rewardGold: 100,
      rewardCrestStackTemplateId: seedCrest?.stackTemplateId,
      rewardCrestAmount: 5,
    });
  });

  it('TT2: time limits step 5 / 6 / 7 minutes by band, and gold grows from 100 to 249', async () => {
    const { tiers } = await getTemplates();

    expect(tiers.map((t) => t.timeLimitSeconds)).toEqual([300, 300, 300, 300, 360, 360, 360, 360, 420, 420]);
    // 100 × 몬스터 배율 반올림 — 1~4단 8%, 5단부터 12%(2026-12-06). 손으로 계산한 값이다:
    // 4단 배율이 1.08³ = 1.2597이라 5단은 100 × 1.2597 × 1.12 = 141, 10단은 100 × 1.2597 × 1.12⁶ = 249.
    expect(tiers.map((t) => t.rewardGold)).toEqual([100, 108, 117, 126, 141, 158, 177, 198, 222, 249]);
  });
});
