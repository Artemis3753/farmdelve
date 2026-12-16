import { describe, expect, test } from 'vitest'
import { createInitialState } from './combat/rules.js'
import { RECENT_CASTS_MAX, STOPPED_CAST_TICKS, addToRecentCasts } from './casts.js'
import { EMPTY_METER, meteredReducer } from './meter.js'
import { createTrainingState } from './training.js'

// 케이스 목록은 docs/test-plan.md의 CT1~CT5다. 시전 사건을 손으로 만들지 않고 실제 리듀서를 거치는데,
// 트래커가 틀릴 수 있는 곳이 사건을 읽는 시점(틱마다 목록이 비워진다)이라서다.

// 방어력 0, 안 죽는 쥐 하나와 붙어 있는 상태. 양쪽 평타는 틱 1000으로 미뤄 케이스가 고른 것만 일어나게 한다.
const RAT = [{ monsterTemplateId: 1, hp: 30, armor: 0, autoAttack: 10, autoAttackSeconds: 2 }]

function fighting(rest = {}) {
  const base = createInitialState(RAT, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }])
  return {
    ...base,
    meter: EMPTY_METER,
    recentCasts: [],
    player: { x: 9, y: 4, facing: 'right' },
    targetId: 0,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m) => ({
      ...m, x: 10, y: 4, hp: 100000, maxHp: 100000, aggro: true, nextAttackTick: 1000,
    })),
    ...rest,
  }
}

const tick = (state) => meteredReducer(state, { type: 'tick' })
const press = (state, skill) => meteredReducer(state, { type: 'useSkill', skill })
const abilities = (state) => state.recentCasts.map((c) => c.ability)
// GCD가 끝난 뒤에 누른다.
const pressAfterGcd = (state, skill) => {
  let next = state
  while (next.tick < next.gcdReadyTick) next = tick(next)
  return press(next, skill)
}

describe('cast tracker (CT)', () => {
  test('CT1: a skill that fires adds one entry, cooldowns Q and E included', () => {
    let state = press(fighting(), 'furiousThrust')
    expect(abilities(state)).toEqual(['furiousThrust'])
    state = press(state, 'marketPriceRage')
    state = press(state, 'tilling')
    expect(abilities(state)).toEqual(['furiousThrust', 'marketPriceRage', 'tilling'])
  })

  test('CT1: a queued press is recorded on the tick it fires, not when pressed', () => {
    let state = press(fighting(), 'furiousThrust')
    while (state.gcdReadyTick - state.tick > 1) state = tick(state)
    state = press(state, 'furiousThrust')
    expect(abilities(state)).toHaveLength(1)
    expect(abilities(tick(state))).toEqual(['furiousThrust', 'furiousThrust'])
  })

  test('CT2: a press with no target or not enough Rage changes nothing', () => {
    expect(abilities(press(fighting({ targetId: null }), 'furiousThrust'))).toEqual([])
    expect(abilities(press(fighting({ rage: 0 }), 'overheadSlam'))).toEqual([])
  })

  test('CT3: a cast is recorded once through another action and the next tick', () => {
    let state = press(fighting(), 'furiousThrust')
    state = meteredReducer(state, { type: 'moveStart', direction: 'up' })
    state = tick(state)
    expect(abilities(state)).toEqual(['furiousThrust'])
  })

  test('CT4: the sixth cast drops the oldest', () => {
    expect(RECENT_CASTS_MAX).toBe(5)
    let state = press(fighting(), 'brutalSwing')
    for (let i = 0; i < 5; i++) state = pressAfterGcd(state, 'furiousThrust')
    expect(abilities(state)).toEqual(Array(5).fill('furiousThrust'))
    // 화면의 key로 쓰므로 같은 스킬을 이어 써도 seq는 서로 달라야 한다.
    expect(new Set(state.recentCasts.map((c) => c.seq)).size).toBe(5)
  })

  test('CT5: auto-attacks and bleed ticks are not recorded', () => {
    const base = fighting({ nextPlayerAttackTick: 1 })
    const bleeding = {
      ...base,
      monsters: base.monsters.map((m) => ({ ...m, bleed: { endTick: 60, nextTickTick: 1, points: 5 } })),
    }
    const after = tick(bleeding)
    expect(after.meter.total).toBeGreaterThan(0)
    expect(abilities(after)).toEqual([])
  })

  test('CT5: a boss cast is not recorded', () => {
    const base = fighting()
    // 보스의 시전 예고는 source가 보스 id인 cast 사건이다.
    const prev = { ...base, nextEventSeq: 7 }
    const next = { ...prev, events: [{ seq: 7, type: 'cast', source: 0, ability: 'charge' }] }
    expect(addToRecentCasts([], prev, next)).toEqual([])
  })

  test('CT5: Reset in the training room empties the list', () => {
    const base = { ...createTrainingState({ attackPower: 10, maxHp: 2000, armor: 0, crit: 0 }, null), meter: EMPTY_METER }
    const used = press({ ...base, recentCasts: [{ seq: 0, ability: 'furiousThrust' }] }, 'brutalSwing')
    expect(abilities(used)).toEqual(['furiousThrust', 'brutalSwing'])
    expect(abilities(meteredReducer(used, { type: 'reset' }))).toEqual([])
  })
})

// 케이스는 docs/test-plan.md의 IF1~IF5다. 리듀서를 거치는 이유는 트래커와 같다.
const VOLLEY = { startTick: 0, nextShotTick: 5, endTick: 30 }
const casting = (extra) => {
  const base = fighting()
  return { ...base, stoppedCasts: [], monsters: base.monsters.map((m) => ({ ...m, ...extra })) }
}
const spitter = () => casting({ ranged: true, volley: VOLLEY, nextVolleyTick: 1000, volleyDamage: 25 })
const stopped = (state) => state.stoppedCasts.map((s) => s.target)
const ticks = (state, count) => Array.from({ length: count }).reduce(tick, state)

describe('interrupt feedback (IF)', () => {
  test('IF1: stopping a volley marks that monster', () => {
    const state = press(spitter(), 'corkIt')
    expect(stopped(state)).toEqual([0])
    // 같은 틱의 다른 액션이 같은 사건을 다시 읽어도 늘지 않는다.
    expect(stopped(meteredReducer(state, { type: 'moveStart', direction: 'up' }))).toEqual([0])
  })

  test('IF2: stopping the boss drain marks the boss', () => {
    const drain = { startTick: 0, nextHealTick: 10, endTick: 40 }
    expect(stopped(press(casting({ drain, nextDrainTick: 1000, empower: 0 }), 'corkIt'))).toEqual([0])
  })

  test('IF3: Cork It with nothing casting marks nothing', () => {
    expect(stopped(press(casting({}), 'corkIt'))).toEqual([])
  })

  test('IF4: a cast that runs out marks nothing', () => {
    const state = ticks(spitter(), VOLLEY.endTick)
    expect(state.monsters[0].volley).toBeNull()
    expect(stopped(state)).toEqual([])
  })

  test('IF5: the mark lasts one second', () => {
    expect(STOPPED_CAST_TICKS).toBe(10)
    const state = ticks(press(spitter(), 'corkIt'), STOPPED_CAST_TICKS - 1)
    expect(stopped(state)).toEqual([0])
    expect(stopped(tick(state))).toEqual([])
  })
})
