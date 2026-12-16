// 사건을 소리 이름으로 바꾸는 계산의 테스트(S1~S20).실제 재생(audio.js)은 여기서 보지 않는다.

import { describe, expect, test } from 'vitest'
import { harvestSound, soundsFor } from './sounds.js'

const damage = (over) => ({ type: 'damage', source: 'player', target: 1, ability: 'autoAttack', amount: 10, ...over })
const cast = (ability) => ({ type: 'cast', source: 'player', ability })
const hurt = (source) => damage({ source, target: 'player' })
const death = (target) => ({ type: 'death', target })

describe('soundsFor', () => {
  test('S1: an auto attack plays the hit', () => {
    expect(soundsFor([damage()])).toEqual(['auto'])
  })

  // 실제 사건 순서대로 cast와 damage를 같이 넣는다. cast에서도 소리를 내면 한 번 눌러 두 번 난다.
  test('S2: single-target skills play their own sound once', () => {
    expect(soundsFor([cast('furiousThrust'), damage({ ability: 'furiousThrust' })])).toEqual(['thrust'])
    expect(soundsFor([cast('overheadSlam'), damage({ ability: 'overheadSlam' })])).toEqual(['slam'])
  })

  test('S3: a swing that hits nobody still sounds', () => {
    expect(soundsFor([cast('brutalSwing')])).toEqual(['swing'])
  })

  test('S3b: Packed Lunch sounds once when it is used', () => {
    expect(soundsFor([cast('packedLunch'), { type: 'heal', source: 'player', target: 'player', ability: 'packedLunch', amount: 600 }])).toEqual(['heal'])
  })

  test('S3c: taking a floor pickup has its own sound, and the sprout rising has one too', () => {
    expect(soundsFor([{ type: 'heal', source: 'player', target: 'player', ability: 'pickup', amount: 400 }])).toEqual(['pickup'])
    expect(soundsFor([{ type: 'drop', x: 6, y: 4 }])).toEqual(['sproutDrop'])
  })

  test('S4: a swing that hits five plays one swing and one hit', () => {
    const hits = [1, 2, 3, 4, 5].map((target) => damage({ target, ability: 'brutalSwing' }))
    expect(soundsFor([cast('brutalSwing'), ...hits])).toEqual(['swing', 'auto'])
  })

  test('S5: whirling slash damage is silent, since the spin has its own sound', () => {
    expect(soundsFor([cast('whirlingSlash'), damage({ ability: 'whirlingSlash' })])).toEqual([])
  })

  test('S7: both cooldowns sound', () => {
    expect(soundsFor([cast('marketPriceRage')])).toEqual(['rage'])
    expect(soundsFor([cast('tilling')])).toEqual(['till'])
  })

  test('S8: bleed damage is silent', () => {
    expect(soundsFor([damage({ ability: 'bleed' })])).toEqual([])
  })

  test('S9: three monsters hitting the player on one tick sound once', () => {
    expect(soundsFor([hurt(1), hurt(2), hurt(3)])).toEqual(['hurt'])
  })

  test('S10: a killing blow plays the hit and the death', () => {
    expect(soundsFor([damage(), death(1)])).toEqual(['auto', 'die'])
  })

  test('S11: a bleed kill plays only the death', () => {
    expect(soundsFor([damage({ ability: 'bleed' }), death(1)])).toEqual(['die'])
  })

  test('S12: the player dying plays the hurt and the loss', () => {
    expect(soundsFor([hurt(1), death('player')])).toEqual(['hurt', 'lose'])
  })

  test('S13: no events, no sounds', () => {
    expect(soundsFor([])).toEqual([])
  })

  test('S14: a monster enraging plays the alert', () => {
    expect(soundsFor([damage(), { type: 'enrage', target: 1 }])).toEqual(['auto', 'enrage'])
  })

  test('S15: a Bursting tick plays its own sound instead of the hurt', () => {
    const tick = { type: 'damage', source: 'bursting', target: 'player', ability: 'bursting', amount: 40 }
    expect(soundsFor([tick])).toEqual(['burstTick'])
  })

  // 처치 소리는 구슬이 닿을 때 이펙트가 낸다(skillEffects의 sound).
  test('S16: the burst event itself is silent', () => {
    expect(soundsFor([{ type: 'burst', source: 1, target: 'player' }])).toEqual([])
  })

  test('S17: a critical hit keeps the hit sound and adds the crit on top', () => {
    expect(soundsFor([damage({ crit: true })])).toEqual(['auto', 'crit'])
    expect(soundsFor([damage({ ability: 'furiousThrust', crit: true })])).toEqual(['thrust', 'crit'])
    expect(soundsFor([damage({ ability: 'overheadSlam', crit: true })])).toEqual(['slam', 'crit'])
  })

  test('S18: bleed and whirling slash crits stay silent', () => {
    expect(soundsFor([damage({ ability: 'bleed', crit: true })])).toEqual([])
    expect(soundsFor([damage({ ability: 'whirlingSlash', crit: true })])).toEqual([])
  })

  test('S19: two crits in one swing play one crit', () => {
    const hits = [1, 2, 3].map((target) => damage({ target, ability: 'brutalSwing', crit: target !== 2 }))
    expect(soundsFor([cast('brutalSwing'), ...hits])).toEqual(['swing', 'auto', 'crit'])
  })

  test('S20: each boss wind-up has its own warning', () => {
    const wind = (ability) => ({ type: 'cast', source: 9, ability })
    expect(soundsFor([wind('charge')])).toEqual(['chargeWarn'])
    expect(soundsFor([wind('roots')])).toEqual(['rootsWarn'])
  })

  // 끊어야 하는 시전은 같은 경고음을 쓴다 — 귀로 "F"를 알게 한다. 놓쳐서 보스가 세지면 분노 소리.
  test('SV3: the drain warns like a volley, and a missed one growls', () => {
    expect(soundsFor([{ type: 'cast', source: 9, ability: 'drain' }])).toEqual(['volleyWarn'])
    expect(soundsFor([{ type: 'empower', source: 9, stacks: 1, first: true }])).toEqual(['enrage'])
    expect(soundsFor([{ type: 'empower', source: 9, stacks: 2, first: false }])).toEqual([])
  })
})

describe('harvestSound', () => {
  test('SH1: 2, 3 and 4 seeds each have their own sound', () => {
    expect([1, 2, 3, 4].map(harvestSound)).toEqual(['harvest', 'seed2', 'seed3', 'seed4'])
  })
})

describe('soundsFor — the volley and Cork It', () => {
  // 연사는 한 발마다 총소리다. 맞는 목소리를 0.3초마다 내면 소음이 된다.
  test('SV2: each volley shot cracks instead of the hurt voice', () => {
    expect(soundsFor([damage({ source: 1, target: 'player', ability: 'volley' })])).toEqual(['volleyShot'])
  })

  test('SV1: a volley warns when it starts, and only a landed interrupt pops', () => {
    expect(soundsFor([{ type: 'cast', source: 1, ability: 'volley' }])).toEqual(['volleyWarn'])
    expect(soundsFor([cast('corkIt')])).toEqual([])
    expect(soundsFor([cast('corkIt'), { type: 'interrupt', source: 'player', target: 1, ability: 'corkIt' }])).toEqual(['cork'])
  })
})
