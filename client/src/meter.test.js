import { describe, expect, test } from 'vitest'
import { createInitialState } from './combat/rules.js'
import { EMPTY_METER, meteredReducer } from './meter.js'

// 케이스 목록과 각 케이스를 왜 두는지는 docs/test-plan.md T절(DM1~DM8)에 있다.
// 정답은 rules.test.js와 같이 손으로 뽑은 숫자로 적는다 — 찌르기 50(공격력 10 × 5), 평타 40(× 4), 출혈 한 틱 50.

// 쥐 템플릿. 방어력이 0이라 피해가 깎이지 않는다.
const RAT = [{ monsterTemplateId: 1, hp: 30, armor: 0, autoAttack: 10, autoAttackSeconds: 2 }]

// 쥐 한 마리(체력 hp)와 붙어 싸우는 중. 플레이어 (9, 4)의 바로 오른쪽에 있고 대상으로 잡혀 있다. 양쪽 평타는
// 틱 1000으로 미뤄 두어, 케이스가 고른 피해만 나게 한다. changes는 몬스터 쪽, rest는 상태 쪽에 덮는다.
function fighting(hp = 1000, changes = {}, rest = {}) {
  const base = createInitialState(RAT, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }])
  return {
    ...base,
    meter: EMPTY_METER,
    player: { x: 9, y: 4, facing: 'right' },
    targetId: 0,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m) => ({
      ...m, x: 10, y: 4, hp, maxHp: hp, aggro: true, nextAttackTick: 1000, ...changes,
    })),
    ...rest,
  }
}

const tick = (state) => meteredReducer(state, { type: 'tick' })
const castFurious = (state) => meteredReducer(state, { type: 'useSkill', skill: 'furiousThrust' })

describe('damage meter (T)', () => {
  test('DM1: a Furious Thrust hit of 50 goes into the total and its own row', () => {
    expect(castFurious(fighting()).meter).toEqual({
      combatTicks: 0, total: 50, critTotal: 0, bySkill: { furiousThrust: 50 },
    })
  })

  test('DM2: a hit made between ticks is counted once, through another action and the next tick', () => {
    // 찌르기 사건은 다음 틱이 오기 전까지 사건 목록에 남는다. 그 사이의 이동 키는 아무것도 더하지 않고, 틱에서는
    // 그 틱의 평타(40)만 새로 더해져야 한다.
    const moved = meteredReducer(castFurious(fighting(1000, {}, { nextPlayerAttackTick: 1 })), { type: 'moveStart', direction: 'up' })
    expect(moved.meter.total).toBe(50)
    const after = tick(moved)
    expect(after.meter).toEqual({
      combatTicks: 1, total: 90, critTotal: 0, bySkill: { furiousThrust: 50, autoAttack: 40 },
    })
  })

  test('DM3: crits and bleed ticks add what their events say, the bleed under its own row', () => {
    const crit = castFurious(fighting(1000, {}, { playerCrit: 1e9, rngState: 1 }))
    expect(crit.meter.bySkill).toEqual({ furiousThrust: 100 })

    // 5c 출혈 한 틱은 (1 + 0.4 × 5) × 공격력 10 = 30.
    const bled = tick(fighting(1000, { bleed: { endTick: 60, nextTickTick: 1, points: 5 } }))
    expect(bled.meter).toEqual({ combatTicks: 1, total: 30, critTotal: 0, bySkill: { bleed: 30 } })
  })

  test('DM4: damage the player takes and a heal add nothing', () => {
    // 쥐의 평타 10이 이번 틱에 들어온다.
    const hurt = tick(fighting(1000, { nextAttackTick: 0 }))
    expect(hurt.playerHp).toBe(1990)
    expect(hurt.meter.total).toBe(0)

    // Whirling Slash 1포인트: 회전 한 번 100, 끝날 때 회복. 체력을 깎아 두어 회복이 실제로 오른다.
    let state = meteredReducer(fighting(1000, {}, { rage: 10, playerHp: 1000 }), { type: 'useSkill', skill: 'whirlingSlash' })
    for (let i = 0; i < 20; i++) state = tick(state)
    expect(state.playerHp).toBeGreaterThan(1000)
    expect(state.meter.bySkill.whirlingSlash).toBe(100)
  })

  test('DM5: a tick with an aggroed monster is combat time, a resting tick is not', () => {
    expect(tick(fighting()).meter.combatTicks).toBe(1)

    // 멀리 있고 어그로가 없는 쥐. 체력이 차오르는 휴식 틱이다.
    const resting = tick(fighting(1000, { x: 40, aggro: false }, { playerHp: 1000 }))
    expect(resting.playerHp).toBeGreaterThan(1000)
    expect(resting.meter.combatTicks).toBe(0)
  })

  test('DM6: the tick that kills the last aggroed monster and the tick that pulls a pack both count', () => {
    // 체력 10인 쥐를 이번 틱의 평타로 죽인다. 두 번째 팩이 멀리 남아 있어 클리어는 아니다.
    const base = createInitialState(RAT, [
      { packNumber: 1, monsterTemplateId: 1, amount: 1 },
      { packNumber: 2, monsterTemplateId: 1, amount: 1 },
    ])
    const killing = {
      ...base,
      meter: EMPTY_METER,
      player: { x: 9, y: 4, facing: 'right' },
      targetId: 0,
      nextPlayerAttackTick: 1,
      monsters: base.monsters.map((m) =>
        m.id === 0
          ? { ...m, x: 10, y: 4, hp: 10, aggro: true, nextAttackTick: 1000 }
          : { ...m, x: 40, y: 4, aggro: false },
      ),
    }
    const killed = tick(killing)
    expect(killed.monsters.some((m) => m.aggro)).toBe(false)
    expect(killed.meter.combatTicks).toBe(1)

    // 어그로 거리(5칸) 안의 쥐는 이번 틱에 끌려온다.
    const pulled = tick(fighting(1000, { x: 13, aggro: false }))
    expect(pulled.monsters[0].aggro).toBe(true)
    expect(pulled.meter.combatTicks).toBe(1)
  })

  test('DM8: a crit goes into critTotal and stays in its skill, direct hit or bleed tick', () => {
    const crit = { playerCrit: 1e9, rngState: 1 }

    // 찌르기 치명타 100. 총 피해는 100 그대로다 — critTotal은 그중 치명타가 얼마였는지이고 따로 더하지 않는다.
    const direct = castFurious(fighting(1000, {}, crit))
    expect(direct.meter).toEqual({
      combatTicks: 0, total: 100, critTotal: 100, bySkill: { furiousThrust: 100 },
    })

    // 5c 출혈 한 틱 30의 치명타.
    const bled = tick(fighting(1000, { bleed: { endTick: 60, nextTickTick: 1, points: 5 } }, crit))
    expect(bled.meter).toEqual({ combatTicks: 1, total: 60, critTotal: 60, bySkill: { bleed: 60 } })

    // 연습장은 시간을 따로 세는 갈래라 critTotal도 거기서 이어지는지 본다.
    const dummy = castFurious(fighting(1000, { dummy: true }, crit))
    expect(dummy.meter.critTotal).toBe(100)
  })

  test('DM7: other actions add no combat time, and a finished fight returns the same state', () => {
    const moved = meteredReducer(fighting(), { type: 'moveStart', direction: 'up' })
    expect(moved.meter.combatTicks).toBe(0)

    const dead = { ...fighting(), defeated: true }
    expect(tick(dead)).toBe(dead)
  })
})
