import { describe, expect, test } from 'vitest'
import { createInitialState } from './combat/rules.js'
import { EMPTY_METER, meteredReducer } from './meter.js'
import { createTrainingState, DUMMY_SPOTS } from './training.js'

// 케이스 목록과 각 케이스를 왜 두는지는 docs/test-plan.md V절(TR1~TR7)에 있다.
// 정답은 손으로 뽑은 숫자다 — 공격력 10, 시드 없음(치명타 없음): 평타 40, 출혈 한 틱 50, 회전 한 번 100.

const STATS = { attackPower: 10, maxHp: 2000, armor: 0, crit: 0 }

// 연습장 첫 상태에 미터를 얹은 것. x는 플레이어 자리(가운데 줄, 오른쪽을 봄).
function training(x, rest = {}) {
  return {
    ...createTrainingState(STATS, null),
    player: { x, y: 4, facing: 'right' },
    meter: EMPTY_METER,
    ...rest,
  }
}

function ticks(state, count) {
  let next = state
  for (let i = 0; i < count; i++) next = meteredReducer(next, { type: 'tick' })
  return next
}

const use = (state, skill) => meteredReducer(state, { type: 'useSkill', skill })

const positions = (state) => state.monsters.map((m) => ({ packNumber: m.packNumber, x: m.x, y: m.y }))

describe('training room (TR)', () => {
  test('TR1: dummies stay where they stand and never attack', () => {
    const state = ticks(training(2), 100)

    expect(state.monsters.every((m) => m.aggro)).toBe(true)
    expect(positions(state)).toEqual(DUMMY_SPOTS)
    expect(state.playerHp).toBe(2000)
    // 공격력이 0이라 체력만 보면 때려도 티가 안 난다 — 화면에 '0'이 뜨지 않게 사건 자체가 없어야 한다.
    expect(state.nextEventSeq).toBe(0)
  })

  test('TR2: direct hits and bleed ticks are counted but take no health', () => {
    // (2, 4)에서는 하나짜리(0번)만 사거리 안이다. 5포인트: 회전 5번 × 100, 출혈 14초 / 2초 = 7틱 × 35.
    let state = training(2, { targetId: 0, rage: 50, nextPlayerAttackTick: 10000 })
    state = ticks(use(state, 'whirlingSlash'), 200)

    expect(state.meter.bySkill).toEqual({ whirlingSlash: 500, bleed: 210 })
    expect(state.monsters.map((m) => m.hp)).toEqual([1000, 1000, 1000, 1000, 1000, 1000])
  })

  test('TR3: meter time runs from the first hit to the last one', () => {
    // 첫 틱에 평타, 20틱 뒤(21번째 틱)에 두 번째 평타.
    let state = ticks(training(2, { targetId: 0 }), 21)
    expect(state.meter).toMatchObject({ total: 80, combatTicks: 21 })

    // 대상을 풀고 서 있으면 시간이 더 흐르지 않는다.
    state = meteredReducer(state, { type: 'selectTarget', monsterId: 0 })
    state = ticks(state, 100)
    expect(state.meter).toMatchObject({ total: 80, combatTicks: 21 })
  })

  test('TR4: reset clears the meter, Rage, cooldowns and bleeds, and clears the target and keeps position', () => {
    let state = training(2, { targetId: 0, rage: 30 })
    state = use(state, 'marketPriceRage')
    state = use(state, 'tilling')
    state = ticks(use(state, 'whirlingSlash'), 8)
    expect(state.monsters[0].bleed).not.toBeNull()

    const reset = meteredReducer(state, { type: 'reset' })

    expect(reset.meter).toEqual(EMPTY_METER)
    expect(reset).toMatchObject({
      rage: 0,
      gcdReadyTick: 0,
      queuedSkill: null,
      channel: null,
      nextPlayerAttackTick: 0,
      marketPriceRage: { endTick: 0, readyTick: 0 },
      tilling: { endTick: 0, readyTick: 0 },
      targetId: null,
      player: { x: 2, y: 4 },
    })
    expect(reset.monsters.every((m) => m.bleed === null)).toBe(true)

    // 대상이 없으니 시간이 흘러도 미터는 비어 있다.
    const idle = ticks(reset, 40)
    expect(idle.meter).toEqual(EMPTY_METER)

    // 다시 고르면 그 타격부터 새로 센다.
    const again = meteredReducer(idle, { type: 'selectTarget', monsterId: 0 })
    expect(ticks(again, 1).meter).toMatchObject({ total: 40, combatTicks: 1 })
  })

  test('TR5: reset does nothing in a dungeon run', () => {
    const rat = [{ monsterTemplateId: 1, hp: 30, armor: 0, autoAttack: 10, autoAttackSeconds: 2 }]
    const run = {
      ...createInitialState(rat, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }]),
      rage: 30,
      marketPriceRage: { endTick: 150, readyTick: 300 },
      meter: { combatTicks: 5, total: 80, bySkill: { autoAttack: 80 } },
    }

    expect(meteredReducer(run, { type: 'reset' })).toBe(run)
  })

  test('TR-talents: the yard hands the owned talents to the rules, so a bought talent can be tried on dummies', () => {
    expect(createTrainingState(STATS, null, ['brutal_swing_wide']).talents).toEqual(['brutal_swing_wide'])
    expect(createTrainingState(STATS, null).talents).toEqual([])
  })

  test('TR6: Brutal Swing from (7, 4) reaches all five dummies in the cluster', () => {
    const state = use(training(7), 'brutalSwing')

    expect(state.events.filter((e) => e.type === 'damage').map((e) => e.target)).toEqual([1, 2, 3, 4, 5])
  })

  test('TR7: Whirling Slash from (7, 4) reaches all five dummies in the cluster', () => {
    const state = ticks(use(training(7, { rage: 10 }), 'whirlingSlash'), 7)

    expect(state.meter.total).toBe(500)
  })
})
