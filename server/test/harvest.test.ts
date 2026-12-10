// 거두기의 씨앗 주사위. 화면의 확률표는 seedOdds를 그대로 그리므로, 굴리는 쪽(rollSeeds)과 말하는 쪽이 같은지 본다.
// 정답은 손으로 계산한 값이다: 20%면 +1, 10%면 +2 → 1개 0.8×0.9, 2개 0.2×0.9, 3개 0.8×0.1, 4개 0.2×0.1.
import { describe, it, expect } from 'vitest';
import { rollSeeds, seedOdds } from '../services/farm.js';
import { getTemplates } from '../services/templates.js';

// 부를 때마다 다음 값을 주는 가짜 난수.
const dice = (...values: number[]) => () => values.shift() as number;

describe('seed rolls', () => {
  it('SD1: each roll adds its own bonus', () => {
    expect(rollSeeds(dice(0.99, 0.99))).toBe(1);
    expect(rollSeeds(dice(0.19, 0.99))).toBe(2);
    expect(rollSeeds(dice(0.99, 0.09))).toBe(3);
    expect(rollSeeds(dice(0.19, 0.09))).toBe(4);
  });

  it('SD2: the chance itself is a miss', () => {
    expect(rollSeeds(dice(0.2, 0.1))).toBe(1);
  });

  it('SD3: the odds are 72 / 18 / 8 / 2', () => {
    expect(seedOdds()).toEqual([
      { seeds: 1, percent: 72 },
      { seeds: 2, percent: 18 },
      { seeds: 3, percent: 8 },
      { seeds: 4, percent: 2 },
    ]);
  });

  it('SD4: the templates carry the same odds', async () => {
    expect((await getTemplates()).seedOdds).toEqual(seedOdds());
  });
});
