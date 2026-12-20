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
  it('T1: a talent line is added only to the tooltip of the skill it changes', () => {
    const plain = tooltipLines('brutalSwing', 10)

    expect(tooltipLines('brutalSwing', 10, ['swing_extends_bleed'])).toEqual([...plain, ['Bleeding target', 'Bleed +1s']])
    expect(tooltipLines('brutalSwing', 10, ['channel_guard'])).toEqual(plain)
  })

  it('T2: two talents on one skill make two lines, and one without a condition is a single cell', () => {
    const plain = tooltipLines('whirlingSlash', 10)

    expect(tooltipLines('whirlingSlash', 10, ['bleed_spread', 'channel_guard']).slice(plain.length)).toEqual([
      ['Bleeding enemy dies', 'Bleed jumps 1 tile'],
      ['While spinning', 'Damage taken -30%'],
    ])
    expect(tooltipLines('packedLunch', 10, ['lunch_shield']).at(-1)).toEqual(['Overheal → Shield'])
  })
})

describe('talentEffect', () => {
  it('TE1: each talent names the skill it changes, when it applies, and what changes', () => {
    const rows = [
      ['thrust_execute', 'furiousThrust', 'Target 30% HP or less', 'Rage 1 → 2'],
      ['thrust_crit_rage', 'furiousThrust', 'On crit', 'Rage 1 → 1.5'],
      ['slam_vs_bleed', 'overheadSlam', 'Bleeding target', 'Damage +25%'],
      ['rage_cheap_slam', 'overheadSlam', 'Market Price Rage, 2+ Rage', 'Rage cost -1'],
      ['swing_extends_bleed', 'brutalSwing', 'Bleeding target', 'Bleed +1s'],
      ['tilling_bleed', 'tilling', null, 'Bleed 8s'],
      ['spin_momentum', 'brutalSwing', 'After full spin', 'Rage / target 0.5 → 1'],
      ['bleed_spread', 'whirlingSlash', 'Bleeding enemy dies', 'Bleed jumps 1 tile'],
      ['pickup_rage', 'pickup', null, 'Rage +1'],
      ['lunch_shield', 'packedLunch', null, 'Overheal → Shield'],
      ['channel_guard', 'whirlingSlash', 'While spinning', 'Damage taken -30%'],
      ['interrupt_lunch_reset', 'corkIt', 'On interrupt', 'Resets Packed Lunch'],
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
