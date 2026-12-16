// 사건을 이펙트로 바꾸는 계산의 테스트. 그리는 것(canvas)은 여기서 보지 않는다.

import { describe, expect, test } from 'vitest'
import { effectsFor, rageAuraEffect, riftQuakeEffect, riftRuneEffect, spinCue, spinEffect, BURST_ORB_HIT, EFFECT_SCALE } from './skillEffects.js'

// 칸 (x, y)의 왼쪽 위(아트 픽셀).
const at = (x, y) => ({ x: x * 16, y: y * 16 })
const player = { x: 5, y: 5, facing: 'right' }

function run(events, bodies, who = player) {
  const places = { player: at(who.x, who.y), ...bodies }
  return effectsFor(events, who, (id) => places[id])
}

const damage = (over) => ({ type: 'damage', source: 'player', target: 1, ability: 'autoAttack', amount: 10, ...over })

// 이펙트 원본의 (0, -height)가 화면 어디에 그려지는가. 옮기고 돌리고 줄이는 순서는 pixelfx Painter의 toX·toY와 같다.
function drawnAt(spec, height) {
  const angle = spec.options.angle ?? 0
  return { x: spec.x + height * Math.sin(angle) * EFFECT_SCALE, y: spec.y - height * Math.cos(angle) * EFFECT_SCALE }
}

describe('effectsFor', () => {
  test('each ability picks its effect', () => {
    const name = (event) => run([event], { 1: at(6, 5) }).map((s) => s.effect)
    expect(name(damage({ ability: 'furiousThrust' }))).toEqual(['thrust'])
    expect(name(damage({ ability: 'overheadSlam' }))).toEqual(['slamArc', 'slam'])
    expect(name(damage({ ability: 'autoAttack' }))).toEqual(['hit'])
    expect(name(damage({ ability: 'brutalSwing' }))).toEqual(['hit'])
    expect(name(damage({ ability: 'whirlingSlash' }))).toEqual(['hit'])
    expect(name(damage({ ability: 'bleed' }))).toEqual(['bleed'])
    expect(name({ type: 'death', target: 1 })).toEqual(['poof'])
    expect(name({ type: 'cast', source: 'player', ability: 'brutalSwing' })).toEqual(['swing'])
    expect(name({ type: 'cast', source: 'player', ability: 'marketPriceRage' })).toEqual(['rageBurst'])
  })

  // 시전은 맞은 피해가 대신 그린다. 땅 갈기 쿨기는 이펙트가 없다.
  test('other events draw nothing', () => {
    for (const ability of ['furiousThrust', 'overheadSlam', 'whirlingSlash', 'tilling']) {
      expect(run([{ type: 'cast', source: 'player', ability }], {})).toEqual([])
    }
    expect(run([{ type: 'death', source: 1, target: 'player' }], { 1: at(6, 5) })).toEqual([])
  })

  // 폭발은 주인공의 발밑(칸 바닥 가운데)에서 터지고 따라다니며, 빛을 모으는 앞부분(0.18초)은 건너뛴다.
  test('the rage burst starts under the hero and skips its gather', () => {
    const [spec] = run([{ type: 'cast', source: 'player', ability: 'marketPriceRage', seq: 3 }], {})
    expect(spec).toMatchObject({ x: 8, y: 16, body: 'player', skip: 0.18 })
  })

  test('the rage aura follows the hero at full size', () => {
    expect(rageAuraEffect()).toMatchObject({ effect: 'rageAura', x: 8, y: 16, body: 'player', options: { scale: 1 } })
  })

  // 균열은 쓴 칸에 고정이라 몸을 따라다니지 않고(body null) 복도의 자리에 그린다. 칸 (3, 2)의 바닥 가운데는 (56, 48).
  test('the rift quake opens at the floor of the tile Tilling was used on and stays there', () => {
    expect(riftQuakeEffect({ x: 3, y: 2, endTick: 90 })).toMatchObject({ effect: 'riftQuake', x: 56, y: 48, body: null, options: { seed: 90 } })
  })

  test('two rifts get different quakes, one rift always the same', () => {
    const seed = (endTick) => riftQuakeEffect({ x: 3, y: 2, endTick }).options.seed
    expect(seed(90)).not.toBe(seed(210))
    expect(seed(90)).toBe(seed(90))
  })

  // 룬 고리는 칸 한가운데보다 4픽셀 아래(원본의 위쪽 반짝이가 길어서)에 두고, 3칸 폭에 맞게 줄인다.
  test('the rift rune circle sits on the same tile, shrunk to three tiles wide', () => {
    expect(riftRuneEffect({ x: 3, y: 2, endTick: 90 })).toMatchObject({ effect: 'riftRune', x: 56, y: 44, body: null, options: { scale: 0.4 } })
  })

  test('a body nobody has seen draws nothing', () => {
    expect(run([damage({ target: 99 }), { type: 'death', target: 99 }], {})).toEqual([])
  })

  // 찌르기의 손(원본 높이 20)이 주인공 칸 한가운데에 있어야 어느 쪽을 찔러도 몸에서 나간다.
  test.each([
    ['right', at(6, 5), [1, 0]],
    ['left', at(4, 5), [-1, 0]],
    ['up', at(5, 4), [0, -1]],
    ['down', at(5, 6), [0, 1]],
    ['diagonal', at(4, 4), [-Math.SQRT1_2, -Math.SQRT1_2]],
  ])('thrust starts in the hero and points %s', (_, target, [dx, dy]) => {
    const [spec] = run([damage({ ability: 'furiousThrust' })], { 1: target })
    const hand = drawnAt(spec, 20)
    expect(hand.x).toBeCloseTo(88)
    expect(hand.y).toBeCloseTo(88)
    const side = spec.options.flip ? -1 : 1
    expect(side * Math.cos(spec.options.angle)).toBeCloseTo(dx)
    expect(side * Math.sin(spec.options.angle)).toBeCloseTo(dy)
  })

  // 끝이 대상에 닿는 길이. 대각선은 더 멀어서 더 길다.
  test('thrust reaches a diagonal target', () => {
    const reach = (target) => run([damage({ ability: 'furiousThrust' })], { 1: target })[0].options.reach
    expect((reach(at(6, 5)) + 9) * EFFECT_SCALE).toBeCloseTo(16 + 3)
    expect((reach(at(6, 6)) + 9) * EFFECT_SCALE).toBeCloseTo(16 * Math.SQRT2 + 3)
  })

  test('the slam lands on the target', () => {
    const spec = run([damage({ ability: 'overheadSlam' })], { 1: at(6, 4) }).find((s) => s.effect === 'slam')
    expect(drawnAt(spec, spec.options.height)).toEqual({ x: 104, y: 72 })
  })

  // 호가 먼저 그려지고, 맞은 자리의 터짐은 호가 대상을 지난 뒤에 나온다(Brutal Swing의 불꽃과 같은 관계).
  test('slam sparks wait for the arc', () => {
    const [arc, slam] = run([damage({ ability: 'overheadSlam' })], { 1: at(6, 5) })
    expect(arc.effect).toBe('slamArc')
    expect(arc.delay).toBe(0)
    expect(slam.delay).toBeGreaterThan(arc.delay)
  })

  // 호의 중심은 주인공이고, 바깥 테두리가 대상 한가운데를 조금 지나야 호가 대상 칸 위에 걸린다. 대각선은 더 멀다.
  test.each([
    ['right', at(6, 5), [1, 0], 16],
    ['left', at(4, 5), [-1, 0], 16],
    ['up', at(5, 4), [0, -1], 16],
    ['diagonal', at(6, 6), [Math.SQRT1_2, Math.SQRT1_2], 16 * Math.SQRT2],
    ['two tiles away', at(7, 5), [1, 0], 32],
  ])('the slam arc is centred on the hero and reaches the target (%s)', (_, target, [dx, dy], distance) => {
    const [arc] = run([damage({ ability: 'overheadSlam' })], { 1: target })
    expect(arc).toMatchObject({ effect: 'slamArc', body: 'player', x: 8, y: 8, options: { palette: expect.any(Array) } })
    const side = arc.options.flip ? -1 : 1
    expect(side * Math.cos(arc.options.angle)).toBeCloseTo(dx)
    expect(side * Math.sin(arc.options.angle)).toBeCloseTo(dy)
    expect(arc.options.radius * EFFECT_SCALE).toBeGreaterThan(distance)
    expect(arc.options.radius * EFFECT_SCALE).toBeLessThan(distance + 8)
  })

  test('the slam arc is red and the swing arc is steel', () => {
    const [arc] = run([damage({ ability: 'overheadSlam' })], { 1: at(6, 5) })
    const [swing] = run([{ type: 'cast', source: 'player', ability: 'brutalSwing' }], {})
    expect(arc.options.palette).not.toEqual(swing.options.palette)
    expect(arc.options.palette[3]).toBe('#ff7a2a')
  })

  // 호는 Overhead Slam에만 붙는다. 다른 기술이나 몬스터의 공격에는 없다.
  test('only the hero slam draws an arc', () => {
    const names = (events) => run(events, { 1: at(6, 5) }).map((s) => s.effect)
    expect(names([damage({ ability: 'furiousThrust' })])).not.toContain('slamArc')
    expect(names([damage({ ability: 'overheadSlam', source: 1, target: 'player' })])).not.toContain('slamArc')
  })

  test('a slam on a body nobody has seen draws no arc', () => {
    expect(run([damage({ ability: 'overheadSlam', target: 99 })], {})).toEqual([])
  })

  // 바닥이 가까우면 아래로 튄 불꽃이 튕겨 올라온다.
  test('a hit from above moves the floor away', () => {
    const up = run([damage()], { 1: at(5, 4) })[0]
    const down = run([damage()], { 1: at(5, 6) })[0]
    expect(down.options.height).toBeGreaterThan(up.options.height)
    expect(drawnAt(down, down.options.height).y).toBeCloseTo(6 * 16 + 8)
  })

  test('sparks fly along the blow', () => {
    const blow = (target) => {
      const { flip, aim } = run([damage()], { 1: target })[0].options
      return [(flip ? -1 : 1) * Math.cos(aim), Math.sin(aim)].map(Math.round)
    }
    expect(blow(at(6, 5))).toEqual([1, 0])
    expect(blow(at(4, 5))).toEqual([-1, 0])
    expect(blow(at(5, 4)).map(Math.abs)).toEqual([0, 1])
    expect(blow(at(5, 4))[1]).toBe(-1)
    expect(blow(at(5, 6))[1]).toBe(1)
  })

  test('a monster hits away from itself', () => {
    const { flip } = run([damage({ source: 1, target: 'player' })], { 1: at(6, 5) })[0].options
    expect(flip).toBe(true)
  })

  // 몬스터가 주인공 칸에 서면 때린 쪽이 없다. 바라보는 쪽으로 친다.
  test('a target on the hero tile is hit the way the hero faces', () => {
    const facing = (dir) => run([damage()], { 1: at(5, 5) }, { ...player, facing: dir })[0].options
    expect(facing('left').flip).toBe(true)
    expect(facing('right').flip).toBe(false)
  })

  // 겹친 몬스터 여덟을 한 번에 때리면 같은 자리의 불꽃 여덟이 하얀 덩어리가 된다.
  test('monsters sharing a tile share one spark', () => {
    const events = [1, 2, 3].map((target) => damage({ target, ability: 'whirlingSlash' }))
    expect(run(events, { 1: at(6, 5), 2: at(6, 5), 3: at(6, 6) })).toHaveLength(2)
  })

  test('deaths on one tile share one poof, and keep the spark', () => {
    const events = [1, 2].flatMap((target) => [damage({ target }), { type: 'death', target }])
    expect(run(events, { 1: at(6, 5), 2: at(6, 5) }).map((s) => s.effect)).toEqual(['hit', 'poof'])
  })

  // 새싹은 몬스터가 죽은 칸에 돋는다. 몬스터는 이미 지워졌으므로 몸이 아니라 사건의 칸으로 그린다(칸 바닥 가운데).
  test('a drop gathers light on the tile where it lies', () => {
    const [spec] = run([{ type: 'drop', x: 6, y: 4, seq: 1 }], {})
    expect(spec).toMatchObject({ effect: 'sproutGather', x: 104, y: 80, body: null })
  })

  test('taking one bursts on the tile it lay on, not on the hero', () => {
    const [spec] = run([{ type: 'heal', ability: 'pickup', target: 'player', amount: 400, x: 7, y: 3, seq: 2 }], {})
    expect(spec).toMatchObject({ effect: 'collect', x: 120, y: 64, body: null })
    expect(spec.speed).toBeGreaterThan(1)
    expect(spec.stopAfter).toBeGreaterThan(0)
  })

  test('SD1: each drain heal bursts on the boss', () => {
    const [spec] = run([{ type: 'drain', source: 1, amount: 84, seq: 3 }], { 1: at(10, 4) })
    expect(spec).toMatchObject({ effect: 'collect', x: 168, y: 80 })
  })

  test('the lunch heal draws no burst', () => {
    expect(run([{ type: 'heal', ability: 'packedLunch', target: 'player', amount: 600 }], {})).toEqual([])
  })

  test('two drops on one tile share one gather', () => {
    const events = [1, 2].map((seq) => ({ type: 'drop', x: 6, y: 4, seq }))
    expect(run(events, {})).toHaveLength(1)
  })

  test('swing sparks wait for the blade', () => {
    expect(run([damage({ ability: 'brutalSwing' })], { 1: at(6, 5) })[0].delay).toBeGreaterThan(0)
    expect(run([damage()], { 1: at(6, 5) })[0].delay).toBe(0)
  })

  // 호의 중심이 내 칸이어야 판정(내 줄과 앞 1줄)과 겹친다. 자리는 몸의 왼쪽 위에서 잰 값이다.
  test.each([['right', 1, 0], ['left', -1, 0], ['up', 0, -1], ['down', 0, 1]])('the swing faces %s', (facing, dx, dy) => {
    const [spec] = run([{ type: 'cast', source: 'player', ability: 'brutalSwing' }], {}, { ...player, facing })
    expect(spec).toMatchObject({ body: 'player', x: 8, y: 8 })
    const side = spec.options.flip ? -1 : 1
    expect(side * Math.cos(spec.options.angle)).toBeCloseTo(dx)
    expect(side * Math.sin(spec.options.angle)).toBeCloseTo(dy)
    expect(spec.options.radius * EFFECT_SCALE).toBeCloseTo(25)
  })

  // 반 바퀴 돌리면 위아래까지 뒤집혀 빛과 호의 도는 방향이 거꾸로 된다.
  test('left is mirrored, not turned upside down', () => {
    const [swing] = run([{ type: 'cast', source: 'player', ability: 'brutalSwing' }], {}, { ...player, facing: 'left' })
    const [thrust] = run([damage({ ability: 'furiousThrust' })], { 1: at(4, 5) })
    for (const { options } of [swing, thrust]) {
      expect(options.flip).toBe(true)
      expect(options.angle).toBeCloseTo(0)
    }
  })

  test('every bleeding monster on a tile bleeds', () => {
    const events = [1, 2].map((target) => damage({ target, ability: 'bleed' }))
    expect(run(events, { 1: at(6, 5), 2: at(6, 5) })).toHaveLength(2)
  })

  test('the bleed follows its monster and stops', () => {
    const [spec] = run([damage({ ability: 'bleed' })], { 1: at(6, 5) })
    expect(spec.body).toBe(1)
    expect(spec.stopAfter).toBeGreaterThan(0)
  })

  test('an enraged monster gets the mark over its head, and it follows the monster', () => {
    const [spec] = run([{ type: 'enrage', target: 1 }], { 1: at(6, 5) })
    expect(spec).toMatchObject({ effect: 'enrage', body: 1, sound: null })
  })

  // 보스는 3×3칸이라 머리가 한 칸짜리 몬스터보다 훨씬 위에 있다.
  test('EP3: a boss that gains a drain stack gets the mark, higher than a monster', () => {
    // 같은 시전의 나머지 틱에는 다시 띄우지 않는다.
    expect(run([{ type: 'empower', source: 1, stacks: 2, first: false }], { 1: at(6, 5) })).toEqual([])
    const [mark] = run([{ type: 'empower', source: 1, stacks: 1, first: true }], { 1: at(6, 5) })
    const [enraged] = run([{ type: 'enrage', target: 1 }], { 1: at(6, 5) })
    expect(mark).toMatchObject({ effect: 'enrage', body: 1, sound: null })
    expect(mark.y).toBeLessThan(enraged.y - 16)
  })

  // 구슬은 주인공의 몸을 기준으로 놓인다: 죽은 몬스터의 한가운데에서 떠나 주인공 칸의 한가운데(8, 8)에서 터진다.
  test.each([
    ['right', at(8, 5)],
    ['diagonal', at(3, 7)],
  ])('a burst orb flies from the corpse to the hero (%s)', (_, corpse) => {
    const [spec] = run([{ type: 'burst', source: 1, target: 'player', seq: 4 }], { 1: corpse })
    expect(spec).toMatchObject({ effect: 'burstOrb', body: 'player', sound: 'burst', soundAt: BURST_ORB_HIT })
    expect(spec.x).toBeCloseTo(corpse.x - at(5, 5).x + 8)
    expect(spec.y).toBeCloseTo(corpse.y - at(5, 5).y + 8)
    const { reach, angle } = spec.options
    expect(spec.x + Math.cos(angle) * reach * EFFECT_SCALE).toBeCloseTo(8)
    expect(spec.y + Math.sin(angle) * reach * EFFECT_SCALE).toBeCloseTo(8)
  })

  // 셋을 한 번에 잡으면 구슬 셋이 날아오지만, 같은 순간 같은 소리는 하나만 남긴다(J 결정, 2026-12-01).
  test('three kills send three orbs and one sound', () => {
    const events = [1, 2, 3].map((source) => ({ type: 'burst', source, target: 'player' }))
    const specs = run(events, { 1: at(6, 5), 2: at(6, 4), 3: at(4, 5) })
    expect(specs.map((s) => s.effect)).toEqual(['burstOrb', 'burstOrb', 'burstOrb'])
    expect(specs.map((s) => s.sound)).toEqual(['burst', null, null])
  })
})

// 고리가 닫히는 순간(약 0.2초)에 피해가 들어가야 하므로 틱보다 2틱 먼저 돈다.
describe('spinCue', () => {
  test('no channel, no spin', () => {
    expect(spinCue(null, 100)).toBe(null)
  })

  test('the cue comes two ticks before the damage', () => {
    const channel = { ticksLeft: 2, nextTickTick: 57 }
    expect(spinCue(channel, 54)).toBe(null)
    expect(spinCue(channel, 55)).toBe(57)
    expect(spinCue(channel, 56)).toBe(57)
  })
})

// 특성 whirling_slash_wide가 있으면 고리가 3×3에서 5×5로 커진다(반지름이 5/3배).
describe('spinEffect', () => {
  test('T2-10: the ring is 5/3 as wide with the talent', () => {
    const base = spinEffect([]).options.radius

    expect(spinEffect(['whirling_slash_wide']).options.radius).toBeCloseTo((base * 5) / 3)
  })
})

// 원거리 몹(씨뱉이)의 공격(2026-12-16). 규칙서가 shot을 붙인 피해만 씨앗이 날아오는 그림이다.
describe('effectsFor — the seed shot', () => {
  const hurt = (ability, over) => ({ type: 'damage', source: 1, target: 'player', ability, amount: 200, ...over })
  const names = (events, bodies) => run(events, bodies).map((s) => s.effect)

  test('SS1: a volley flies from the caster to the hero, however close', () => {
    expect(names([hurt('volley')], { 1: at(13, 5) })).toEqual(['seedShot'])
    expect(names([hurt('volley')], { 1: at(6, 5) })).toEqual(['seedShot'])
  })

  test('SS2: an auto-attack flies only when the rules say it was a shot', () => {
    expect(names([hurt('autoAttack', { shot: true })], { 1: at(9, 5) })).toEqual(['seedShot'])
    expect(names([hurt('autoAttack')], { 1: at(6, 6) })).toEqual(['hit'])
  })

  // 붙는 틱에 때린 몬스터는 규칙상으로는 옆 칸이지만 그림은 아직 두 칸 밖에서 미끄러져 온다. 그림의 거리로
  // 판정하면 쥐가 처음 붙을 때마다 씨앗을 쏜다(2026-12-16 J 발견).
  test('SS3: a melee hit from a body still sliding in is not a shot', () => {
    expect(names([hurt('autoAttack')], { 1: at(7, 6) })).toEqual(['hit'])
  })
})
