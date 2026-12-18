import { describe, expect, test } from 'vitest'
import { affixesFor, bossMechanicsFor, combatReducer, createInitialState, critChance, inRoots, inSpinArea, inSwingArea, skillNumbers, tierScale } from './rules.js'

// 케이스 목록과 각 케이스를 왜 두는지는 docs/test-plan.md에 있다(A1~A5, B1~B7).
// 이 파일은 그 목록에 승인된 케이스만 담는다.
//
// 정답은 코드의 상수를 가져다 계산하지 않고 백로그 규칙(세로 9칸, 초당 2칸,
// 팩 간격 10칸)에서 손으로 뽑은 숫자로 적는다. 코드와 같은 식으로 정답을 만들면
// 코드가 틀려도 테스트가 같이 틀려서 통과해 버린다.

// 서버 /api/templates가 주는 모양을 흉내 낸 입력. 필요한 필드만 넣었다.
//
// autoAttack은 한 번에 주는 피해, autoAttackSeconds는 공격 간격(초)이다. 숫자는 일부러
// 실제 시드와 다르게(10, 20) 두어 코드가 템플릿 값을 그대로 쓰는지 볼 수 있게 한다.
//
// armor는 몬스터 방어력이다. 1번(쥐)은 0, 2번(엘리트)은 백로그의 250이다.
const MONSTERS = [
  { monsterTemplateId: 1, hp: 30, armor: 0, autoAttack: 10, autoAttackSeconds: 2 },
  { monsterTemplateId: 2, hp: 80, armor: 250, autoAttack: 20, autoAttackSeconds: 2 },
  // 3번과 4번은 방어력 감소가 정수로 딱 떨어지지 않는 경우(반올림 확인용)이다.
  { monsterTemplateId: 3, hp: 80, armor: 100, autoAttack: 20, autoAttackSeconds: 2 },
  { monsterTemplateId: 4, hp: 80, armor: 300, autoAttack: 20, autoAttackSeconds: 2 },
  // 5번은 스킬 피해의 반올림이 "내림과 올림 둘 다와 다른" 경우(53.33)이다.
  { monsterTemplateId: 5, hp: 80, armor: 500, autoAttack: 20, autoAttackSeconds: 2 },
]

// 몬스터가 없는 빈 복도. 이동 규칙만 볼 때 쓴다. 플레이어는 (0, 4)에서 시작한다.
function emptyCorridor() {
  return createInitialState([], [])
}

// 틱을 n번 연달아 흘려보낸 뒤의 상태.
function runTicks(state, n) {
  let next = state
  for (let i = 0; i < n; i++) {
    next = combatReducer(next, { type: 'tick' })
  }
  return next
}

// 방향 키를 누르자마자(틱이 한 번도 흐르기 전에) 떼는 "톡 치기".
function tap(state, direction) {
  const pressed = combatReducer(state, { type: 'moveStart', direction })
  return combatReducer(pressed, { type: 'moveStop', direction })
}

// "x,y" 문자열 목록. 칸이 겹치는지 볼 때 쓴다.
function cellsOf(state) {
  return state.monsters.map((m) => `${m.x},${m.y}`)
}

// 객체를 깊게 얼린다. 얼린 객체를 고치려 하면 에러가 나므로, 리듀서가 받은
// 상태를 몰래 고치는지 확인할 수 있다.
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}


describe('createInitialState — initial layout (seam A)', () => {
  test('A1: one monster in pack 2 stands at x = 20, in the middle row, with its template hp', () => {
    const state = createInitialState(MONSTERS, [
      { packNumber: 2, monsterTemplateId: 1, amount: 1 },
    ])

    // 공격력은 템플릿의 autoAttack(10), 간격은 autoAttackSeconds(2초 = 20틱)이다.
    // 첫 공격 시각 0은 "처음부터 칠 수 있다"는 뜻이다.
    expect(state.monsters).toEqual([
      {
        id: 0,
        monsterTemplateId: 1,
        packNumber: 2,
        x: 20,
        y: 4,
        hp: 30,
        maxHp: 30,
        armor: 0,
        aggro: false,
        attackDamage: 10,
        attackTicks: 20,
        nextAttackTick: 0,
        // 출혈은 아직 걸리지 않았다.
        bleed: null,
        // 1단이라 분노 어픽스가 없고, 체력도 가득이다.
        enraged: false,
      },
    ])
  })

  test('A2: a pack of four fills four different tiles inside the corridor', () => {
    const state = createInitialState(MONSTERS, [
      { packNumber: 1, monsterTemplateId: 1, amount: 4 },
    ])

    expect(state.monsters).toHaveLength(4)
    // 대형의 정확한 모양은 백로그에 없는 코드 쪽 결정이라 위치 리터럴로 박지 않는다.
    // 대신 "겹치지 않고, 복도 안이며, 팩 자리 근처"라는 성질만 고정한다.
    expect(new Set(cellsOf(state)).size).toBe(4)
    for (const m of state.monsters) {
      expect(m.y).toBeGreaterThanOrEqual(0)
      expect(m.y).toBeLessThanOrEqual(8)
      expect(m.x).toBeGreaterThanOrEqual(10)
      expect(m.x).toBeLessThanOrEqual(13)
    }
  })

  test('A3: a second row in the same pack continues after the first row instead of overlapping it', () => {
    const state = createInitialState(MONSTERS, [
      { packNumber: 3, monsterTemplateId: 1, amount: 2 },
      { packNumber: 3, monsterTemplateId: 2, amount: 1 },
    ])

    expect(state.monsters).toHaveLength(3)
    // 둘째 행이 첫 자리부터 다시 채우면 같은 칸에 두 마리가 선다.
    expect(new Set(cellsOf(state)).size).toBe(3)
    // 둘째 행은 두 번째 템플릿(hp 80)이다.
    expect(state.monsters[2].monsterTemplateId).toBe(2)
    expect(state.monsters[2].hp).toBe(80)
  })

  test('A4: packs 1 and 2 each start at their own x, and every monster gets a unique id', () => {
    const state = createInitialState(MONSTERS, [
      { packNumber: 1, monsterTemplateId: 1, amount: 2 },
      { packNumber: 2, monsterTemplateId: 2, amount: 1 },
    ])

    expect(state.monsters.map((m) => m.id)).toEqual([0, 1, 2])
    // 2번 팩의 첫 마리는 1번 팩이 몇 칸을 썼든 상관없이 자기 기준점에 선다.
    expect(state.monsters[2]).toMatchObject({ packNumber: 2, x: 20, y: 4 })
  })

  test('A6: tiers 1-4 grow 8% per tier and tier 5 on grow 12%, health and damage rounded, armor left alone', () => {
    // 손으로 쓴 정답: 4단 = 1.08³ = 1.2597, 5단 = 1.2597 × 1.12 = 1.4108, 10단 = 1.08³ × 1.12⁶ = 1.2597 × 1.9738 = 2.4864.
    expect(tierScale(1)).toBe(1)
    expect(tierScale(4)).toBeCloseTo(1.2597, 4)
    expect(tierScale(5)).toBeCloseTo(1.4109, 4)
    expect(tierScale(10)).toBeCloseTo(2.4864, 4)

    // 몬스터 2번은 체력 80·공격 20·방어 250. 80 × 2.4864 = 198.9 → 199, 20 × 2.4864 = 49.7 → 50.
    const state = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 2, amount: 1 }], true, 10)

    expect(state.monsters[0]).toMatchObject({ hp: 199, maxHp: 199, armor: 250, attackDamage: 50 })
  })

  test('DT1: from tier 11 each tier grows 5%, and tiers 1-10 keep their numbers', () => {
    // 손으로 쓴 정답: 10단 2.4864에서 11단 = × 1.05 = 2.6108, 15단 = × 1.05⁵ = 3.1734, 20단 = × 1.05¹⁰ = 4.0502.
    expect(tierScale(10)).toBeCloseTo(2.4864, 4)
    expect(tierScale(11)).toBeCloseTo(2.6108, 4)
    expect(tierScale(15)).toBeCloseTo(3.1734, 4)
    expect(tierScale(20)).toBeCloseTo(4.0502, 4)
  })

  test('A-talents: the owned effect keys are kept in state, and default to none', () => {
    const owned = createInitialState(MONSTERS, [], true, 1, undefined, null, ['brutal_swing_wide'])
    const none = createInitialState(MONSTERS, [])

    expect(owned.talents).toEqual(['brutal_swing_wide'])
    expect(none.talents).toEqual([])
  })

  test('A5: the player starts at the left end of the corridor, in the middle row, facing right', () => {
    const state = createInitialState(MONSTERS, [])

    expect(state.player).toEqual({ x: 0, y: 4, facing: 'right' })
    expect(state.tick).toBe(0)
    expect(state.heldDirections).toEqual([])
    // 체력은 백로그의 시작 체력 2000(잠정)이고, 아직 죽지 않았다.
    expect(state.playerHp).toBe(2000)
    expect(state.playerMaxHp).toBe(2000)
    expect(state.defeated).toBe(false)
    // 대상은 아직 없고, 플레이어의 첫 공격 시각 0은 "처음부터 칠 수 있다"는 뜻이다.
    expect(state.targetId).toBeNull()
    expect(state.nextPlayerAttackTick).toBe(0)
    // 분노는 비어 있고, GCD는 돌고 있지 않으며, 기억해 둔 스킬 입력은 없다.
    expect(state.rage).toBe(0)
    expect(state.gcdReadyTick).toBe(0)
    expect(state.queuedSkill).toBeNull()
    // 채널 중인 스킬도 없다.
    expect(state.channel).toBeNull()
    // 쿨기 둘은 처음부터 쓸 수 있고(readyTick 0), 켜져 있지 않다(endTick 0).
    expect(state.marketPriceRage).toEqual({ endTick: 0, readyTick: 0 })
    expect(state.tilling).toEqual({ endTick: 0, readyTick: 0, x: 0, y: 0 })
  })
})


describe('combatReducer — movement (seam B)', () => {
  test('B1: holding a direction steps at once, then once every 4 ticks (2.5 tiles per second)', () => {
    const held = combatReducer(emptyCorridor(), { type: 'moveStart', direction: 'right' })

    // 누르는 순간 첫 걸음, 이후 4틱(0.4초)마다 한 칸. 백로그: 초당 2.5칸.
    expect(held.player.x).toBe(1)
    expect(runTicks(held, 3).player.x).toBe(1)
    expect(runTicks(held, 4).player.x).toBe(2)
    expect(runTicks(held, 8).player.x).toBe(3)
    expect(runTicks(held, 20).player.x).toBe(6)
  })

  test('B2: with no key held, time passes but the player stays put', () => {
    const state = runTicks(emptyCorridor(), 5)

    expect(state.tick).toBe(5)
    expect(state.player).toEqual({ x: 0, y: 4, facing: 'right' })
  })

  test('B3: the corridor edge blocks the player, who still turns toward it', () => {
    // 왼쪽 끝(x = 0)에서 왼쪽으로.
    const atLeftEnd = combatReducer(emptyCorridor(), { type: 'moveStart', direction: 'left' })
    expect(runTicks(atLeftEnd, 1).player).toEqual({ x: 0, y: 4, facing: 'left' })

    // 위쪽 끝(y = 0)에서 위로. 상태를 직접 만들어 끝자리에 세운다.
    const atTop = {
      ...emptyCorridor(),
      player: { x: 5, y: 0, facing: 'right' },
      heldDirections: ['up'],
    }
    expect(runTicks(atTop, 1).player).toEqual({ x: 5, y: 0, facing: 'up' })

    // 오른쪽 끝(x = 89)에서 오른쪽으로.
    const atRightEnd = {
      ...emptyCorridor(),
      player: { x: 89, y: 4, facing: 'up' },
      heldDirections: ['right'],
    }
    expect(runTicks(atRightEnd, 1).player).toEqual({ x: 89, y: 4, facing: 'right' })
  })

  test('B4: a monster does not block the player — a held step lands on its tile', () => {
    // 1번 팩의 첫 마리가 (10, 4)에 선다. 플레이어를 그 바로 위 (10, 3)에 놓고 아래로 민다.
    const base = createInitialState(MONSTERS, [
      { packNumber: 1, monsterTemplateId: 1, amount: 1 },
    ])
    const pushing = {
      ...base,
      player: { x: 10, y: 3, facing: 'right' },
      heldDirections: ['down'],
    }

    const after = runTicks(pushing, 1)

    // 걸음을 썼으므로 다음 걸음은 4틱 뒤(틱 1 + 4)다.
    expect(after.player).toEqual({ x: 10, y: 4, facing: 'down' })
    expect(after.nextMoveTick).toBe(5)
  })

  test('B5: the direction pressed last wins', () => {
    let state = emptyCorridor()
    state = combatReducer(state, { type: 'moveStart', direction: 'right' })
    state = combatReducer(state, { type: 'moveStart', direction: 'up' })

    // 오른쪽 누름으로 이미 한 걸음(x = 1)을 갔고, 다음 걸음은 4틱 뒤다.
    // 그때 가는 방향이 나중에 누른 위여야 한다.
    const after = runTicks(state, 4)

    expect(after.player).toEqual({ x: 1, y: 3, facing: 'up' })
  })

  test('B6: releasing a direction that is not being walked changes nothing, releasing the only one stops', () => {
    // 오른쪽 → 위 순서로 누른 상태.
    let state = emptyCorridor()
    state = combatReducer(state, { type: 'moveStart', direction: 'right' })
    state = combatReducer(state, { type: 'moveStart', direction: 'up' })

    // 오른쪽을 먼저 떼도 아직 누르고 있는 위로는 계속 간다(다음 걸음은 4틱 뒤다).
    const onlyUp = combatReducer(state, { type: 'moveStop', direction: 'right' })
    expect(runTicks(onlyUp, 4).player).toEqual({ x: 1, y: 3, facing: 'up' })

    // 남은 위까지 떼면 멈춘다.
    const none = combatReducer(onlyUp, { type: 'moveStop', direction: 'up' })
    expect(runTicks(none, 10).player).toEqual({ x: 1, y: 4, facing: 'right' })
  })

  test('B7: the reducer never modifies the state it receives', () => {
    const withMonster = createInitialState(MONSTERS, [
      { packNumber: 1, monsterTemplateId: 1, amount: 1 },
    ])
    // 움직이는 경로와 막히는 경로를 둘 다 지나도록 두 상태를 얼린다.
    const walking = deepFreeze({ ...withMonster, heldDirections: ['right'] })
    const blocked = deepFreeze({
      ...withMonster,
      player: { x: 10, y: 3, facing: 'right' },
      heldDirections: ['down'],
    })
    // 어그로를 붙이는 경로(pulling)와 추격하는 경로(chasing)도 지나게 한다.
    // 틱 3에서 한 번 더 흘리면 틱 4(= 추격 박자)가 된다.
    const pulling = deepFreeze({
      ...withMonster,
      player: { x: 5, y: 4, facing: 'right' },
      tick: 3,
    })
    const chasing = deepFreeze({
      ...pulling,
      monsters: withMonster.monsters.map((m) => ({ ...m, aggro: true })),
    })
    // 공격하는 경로(attacking), 체력이 0이 되는 경로(dying), 죽은 뒤(defeated)도 지나게 한다.
    const attacking = deepFreeze({ ...chasing, player: { x: 9, y: 4, facing: 'right' } })
    const dying = deepFreeze({ ...attacking, playerHp: 5 })
    const defeated = deepFreeze({ ...attacking, playerHp: 0, defeated: true })
    // 대상을 때리는 경로(hunting)와 처치하는 경로(killing)도 지나게 한다.
    // hunting은 hp가 높아 맞고도 살아남는 경로, killing은 한 방에 죽는 경로다. 몬스터의 다음
    // 공격 시각을 멀리(1000) 두어 이번 틱에는 몬스터가 안 때리게 한다 — 때리면 몬스터 객체가 먼저
    // 복사되어, 플레이어 공격이 얼린 원본을 고치는지 확인할 수 없다.
    const hunting = deepFreeze({
      ...attacking,
      targetId: 0,
      monsters: attacking.monsters.map((m) => ({ ...m, hp: 100, nextAttackTick: 1000 })),
    })
    const killing = deepFreeze({
      ...hunting,
      monsters: hunting.monsters.map((m) => ({ ...m, hp: 10 })),
    })
    // 스킬 경로: hunting에서 바로 쓰는 경로(GCD 안 돎), GCD가 2틱 남아 입력을 기억해 두는 경로
    // (queuing), 기억해 둔 스킬이 틱 4에 나가는 경로(queuedCast)도 지나게 한다.
    const queuing = deepFreeze({ ...hunting, gcdReadyTick: 5 })
    const queuedCast = deepFreeze({ ...hunting, gcdReadyTick: 4, queuedSkill: 'furiousThrust' })
    // 출혈 경로: 분노 2c로 Whirling Slash를 거는 경로(applying), 이미 걸린 출혈을 갱신하는 경로
    // (refreshing, 틱 19에서 한 틱 흐르면 20이라 출혈 틱도 나간다), 출혈 틱으로 죽는 경로(bleedKilling).
    const applying = deepFreeze({ ...hunting, rage: 20 })
    const refreshing = deepFreeze({
      ...applying,
      tick: 19,
      monsters: applying.monsters.map((m) => ({ ...m, bleed: { endTick: 100, nextTickTick: 20, points: 5 } })),
    })
    const bleedKilling = deepFreeze({
      ...refreshing,
      monsters: refreshing.monsters.map((m) => ({ ...m, hp: 10 })),
    })
    // 쿨기 경로: 두 쿨기가 켜진 채 때리는 경로(buffed, 균열이 몬스터 칸을 덮는다).
    const buffed = deepFreeze({
      ...hunting,
      marketPriceRage: { endTick: 100, readyTick: 600 },
      tilling: { endTick: 100, readyTick: 300, x: 9, y: 4 },
    })
    const actions = [
      { type: 'useSkill', skill: 'furiousThrust' },
      { type: 'useSkill', skill: 'whirlingSlash' },
      { type: 'useSkill', skill: 'marketPriceRage' },
      { type: 'useSkill', skill: 'tilling' },
      { type: 'tick' },
      { type: 'moveStart', direction: 'left' },
      // 누르는 즉시 걷는 경로(walking)와 막히는 경로(blocked)를 각각 지나게 한다.
      { type: 'moveStart', direction: 'right' },
      { type: 'moveStart', direction: 'down' },
      { type: 'moveStop', direction: 'right' },
      { type: 'moveStop', direction: 'up' },
      { type: 'selectTarget', monsterId: 0 },
      { type: 'selectTarget', monsterId: 99 },
      { type: 'somethingUnknown' },
    ]

    const states = [
      walking, blocked, pulling, chasing, attacking, dying, defeated, hunting, killing,
      queuing, queuedCast, applying, refreshing, bleedKilling, buffed,
    ]
    for (const state of states) {
      const snapshot = structuredClone(state)
      for (const action of actions) {
        // 얼린 객체를 고치면 TypeError가 나서 여기서 실패한다.
        expect(() => combatReducer(state, action)).not.toThrow()
      }
      expect(state).toEqual(snapshot)
    }
  })

  test('B8: pressing a direction steps at once, even if the key is released before any tick', () => {
    const tapped = tap(emptyCorridor(), 'right')

    expect(tapped.player).toEqual({ x: 1, y: 4, facing: 'right' })
  })

  test('B9: tapping cannot beat the step interval — a tap 3 ticks later does nothing, one 4 ticks later steps', () => {
    const first = tap(emptyCorridor(), 'right') // x = 1

    expect(tap(runTicks(first, 3), 'right').player.x).toBe(1)
    expect(tap(runTicks(first, 4), 'right').player.x).toBe(2)
  })

  test('B10: pressing toward a monster steps onto its tile at once', () => {
    // B4와 같은 배치: 몬스터가 (10, 4), 플레이어가 그 바로 위 (10, 3).
    const base = createInitialState(MONSTERS, [
      { packNumber: 1, monsterTemplateId: 1, amount: 1 },
    ])
    const beside = { ...base, player: { x: 10, y: 3, facing: 'right' } }

    const pressed = combatReducer(beside, { type: 'moveStart', direction: 'down' })

    expect(pressed.player).toEqual({ x: 10, y: 4, facing: 'down' })
    expect(pressed.nextMoveTick).toBe(4)
  })

  // 누른 방향을 하나만 기억하던 때는 오른쪽을 누른 채 위를 눌렀다 떼면 멈췄다(B11이 그 경우다).
  function press(...directions) {
    return directions.reduce((s, direction) => combatReducer(s, { type: 'moveStart', direction }), emptyCorridor())
  }

  function release(state, ...directions) {
    return directions.reduce((s, direction) => combatReducer(s, { type: 'moveStop', direction }), state)
  }

  test('B11: releasing the newest direction goes back to the one still held, without an extra step', () => {
    const back = release(press('right', 'up'), 'up')

    // 떼는 순간에는 걷지 않는다. 걸음 간격(4틱)을 지켜 오른쪽으로 이어 간다.
    expect(back.player).toEqual({ x: 1, y: 4, facing: 'right' })
    expect(runTicks(back, 3).player.x).toBe(1)
    expect(runTicks(back, 4).player).toEqual({ x: 2, y: 4, facing: 'right' })

    // 벽을 밀고 있으면 걸음 간격이 이미 지나 있다. 그때 떼도 걸음은 다음 틱에 나간다.
    const atWall = { ...emptyCorridor(), player: { x: 0, y: 0, facing: 'right' }, heldDirections: ['right', 'up'] }
    const offWall = release(runTicks(atWall, 1), 'up')
    expect(offWall.player).toEqual({ x: 0, y: 0, facing: 'up' })
    expect(runTicks(offWall, 1).player).toEqual({ x: 1, y: 0, facing: 'right' })
  })

  test('B12: with three held, releases fall back one at a time, newest first', () => {
    const three = press('right', 'up', 'left')

    expect(runTicks(three, 4).player.facing).toBe('left')
    expect(runTicks(release(three, 'left'), 4).player.facing).toBe('up')
    expect(runTicks(release(three, 'left', 'up'), 4).player.facing).toBe('right')
  })

  test('B13: pressing a held direction again moves it to the front, and one release clears it', () => {
    const again = press('right', 'up', 'right')
    // 목록에는 방향마다 하나만 남는다. keyup을 잃은 키를 다시 눌러도 쌓이지 않는다.
    expect(again.heldDirections).toEqual(['up', 'right'])
    expect(runTicks(again, 4).player).toEqual({ x: 2, y: 4, facing: 'right' })

    expect(runTicks(release(again, 'right'), 4).player).toEqual({ x: 1, y: 3, facing: 'up' })
    expect(runTicks(release(again, 'right', 'up'), 10).player).toEqual({ x: 1, y: 4, facing: 'right' })
  })

  test('B14: releasing all four directions stops, whichever were held (the window lost focus)', () => {
    const stopped = release(press('right', 'up'), 'up', 'down', 'left', 'right')

    expect(stopped.heldDirections).toEqual([])
    expect(runTicks(stopped, 10).player).toEqual({ x: 1, y: 4, facing: 'right' })
  })
})


// 어그로와 추격. 규칙(백로그 + 2026-11-17 합의): 어그로 반경 5칸을 정사각형(칸 차이의
// 큰 쪽이 5 이하)으로 재고, 한 마리가 걸리면 같은 팩 전체가 붙는다. 붙은 몬스터는
// 플레이어와 같은 속도(4틱에 한 칸)로 쫓아오고, leash가 없어 끝까지 따라오며, 플레이어
// 곁(대각선 포함 1칸)에서 멈춘다.
//
// 1번 팩의 첫 마리는 (10, 4)에 선다(팩 번호 × 10, 세로 가운데). 플레이어를 상대 위치에
// 직접 세워서 거리를 정확히 맞춘다.

// 1번 팩 한 개를 세우고 플레이어를 (x, y)에 놓은 상태.
function packOneWithPlayerAt(amount, x, y) {
  const base = createInitialState(MONSTERS, [
    { packNumber: 1, monsterTemplateId: 1, amount },
  ])
  return { ...base, player: { x, y, facing: 'right' } }
}

// 칸 차이의 큰 쪽. 테스트 안에서 거리를 직접 확인할 때 쓴다.
function distance(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
}

describe('combatReducer — aggro and chase (seam C)', () => {
  test('C1: a pack stays idle while the player is more than 5 tiles away', () => {
    // 몬스터 (10, 4), 플레이어 (4, 4): 거리 6.
    const after = runTicks(packOneWithPlayerAt(1, 4, 4), 20)

    expect(after.monsters[0]).toMatchObject({ x: 10, y: 4, aggro: false })
  })

  test('C2: one monster inside the radius pulls its whole pack, and only its pack', () => {
    const base = createInitialState(MONSTERS, [
      { packNumber: 1, monsterTemplateId: 1, amount: 4 },
      { packNumber: 2, monsterTemplateId: 2, amount: 2 },
    ])
    const state = { ...base, player: { x: 5, y: 4, facing: 'right' } }

    // 준비 확인: 1번 팩에는 반경 밖에 선 몬스터가 있어야 "팩 단위"가 의미가 있다.
    const outOfOwnRange = state.monsters.filter(
      (m) => m.packNumber === 1 && distance(m, state.player) > 5,
    )
    expect(outOfOwnRange.length).toBeGreaterThan(0)

    const after = runTicks(state, 1)

    const pack1 = after.monsters.filter((m) => m.packNumber === 1)
    const pack2 = after.monsters.filter((m) => m.packNumber === 2)
    expect(pack1.every((m) => m.aggro)).toBe(true)
    expect(pack2.every((m) => !m.aggro)).toBe(true)
  })

  test('C3: the radius is a square — distance 5 is in, 6 is out, and the diagonal (5, 4) is in', () => {
    // 몬스터 (10, 4). 가로로 정확히 5칸.
    expect(runTicks(packOneWithPlayerAt(1, 5, 4), 1).monsters[0].aggro).toBe(true)
    // 가로로 6칸.
    expect(runTicks(packOneWithPlayerAt(1, 4, 4), 1).monsters[0].aggro).toBe(false)
    // 가로 5, 세로 4칸 차이. 직선거리는 약 6.4지만 정사각형 규칙에서는 5다.
    expect(runTicks(packOneWithPlayerAt(1, 5, 0), 1).monsters[0].aggro).toBe(true)
  })

  test('C4: an aggroed monster closes in one tile every 4 ticks', () => {
    const state = packOneWithPlayerAt(1, 5, 4) // 거리 5: 첫 틱에 어그로가 붙는다.

    expect(runTicks(state, 3).monsters[0].x).toBe(10)
    expect(runTicks(state, 4).monsters[0].x).toBe(9)
    expect(runTicks(state, 8).monsters[0].x).toBe(8)
  })

  test('C5: there is no leash — the monster keeps following however far the player walks', () => {
    // 8번 팩의 첫 마리는 (80, 4). 거리 5에서 어그로를 붙인 뒤 왼쪽으로 걸어 나간다.
    const base = createInitialState(MONSTERS, [
      { packNumber: 8, monsterTemplateId: 1, amount: 1 },
    ])
    const pulled = runTicks({ ...base, player: { x: 75, y: 4, facing: 'right' } }, 1)
    const walking = combatReducer(pulled, { type: 'moveStart', direction: 'left' })

    const after = runTicks(walking, 100)

    // 100틱이면 몬스터가 25칸을 걷는다. 스폰(80)에서 15칸 넘게 떨어져도 계속 쫓는다.
    expect(after.monsters[0].aggro).toBe(true)
    expect(after.monsters[0].x).toBeLessThanOrEqual(65)
  })

  test('C6: a chasing monster stops next to the player, diagonals included', () => {
    // 정면에서 다가와 바로 옆(1칸)에 선다.
    const approached = runTicks(packOneWithPlayerAt(1, 5, 4), 100)
    expect(distance(approached.monsters[0], approached.player)).toBe(1)

    // 이미 대각선으로 붙어 있으면(거리 1) 어그로는 붙어도 움직이지 않는다.
    const diagonal = runTicks(packOneWithPlayerAt(1, 9, 3), 50)
    expect(diagonal.monsters[0]).toMatchObject({ x: 10, y: 4, aggro: true })
  })

  test('C7: chasing monsters may share a tile, but never step onto the player', () => {
    // 두 몬스터가 같은 칸을 동시에 노리는 배치. 플레이어가 (0, 0)이면 (6, 5)는 가로로,
    // (5, 6)은 세로로 한 걸음 가서 둘 다 (5, 5)에 닿는다. 틱 3에서 한 번 더 흘리면 추격 박자(틱 4)다.
    const two = packOneWithPlayerAt(2, 0, 0)
    const converging = {
      ...two,
      tick: 3,
      monsters: [
        { ...two.monsters[0], x: 6, y: 5, aggro: true },
        { ...two.monsters[1], x: 5, y: 6, aggro: true },
      ],
    }

    expect(cellsOf(combatReducer(converging, { type: 'tick' }))).toEqual(['5,5', '5,5'])

    // 네 마리가 플레이어에게 붙을 때까지 쫓아도 플레이어 칸에는 서지 않는다.
    const chased = runTicks(packOneWithPlayerAt(4, 5, 4), 100)
    expect(cellsOf(chased)).not.toContain('5,4')
    for (const m of chased.monsters) expect(distance(m, chased.player)).toBe(1)
  })
})


// 몬스터 공격과 죽음. 규칙(백로그 + 2026-11-17 합의): 어그로가 붙은 몬스터는 사거리 1칸
// (대각선 포함) 안에서 사거리에 닿는 즉시 한 대 때리고, 이후 자기 간격(20틱)마다 때린다.
// 스윙 타이머는 사거리 밖에서도 흐른다. 체력이 0이 되면 전투가 멈춘다.
//
// 피해는 템플릿 값 그대로다(기본 능력치는 방어력이 0이다 — 플레이어 방어력은 GS6가 따로 본다). 아래 숫자는 MONSTERS 입력의
// autoAttack에서 손으로 뽑은 값이다: 쥐 10, 엘리트 20, 시작 체력 1000.

describe('combatReducer — monster attacks and defeat (seam D)', () => {
  test('D1: a monster hits the moment it reaches range, and not before', () => {
    // 몬스터 (10, 4), 플레이어 (5, 4). 어그로가 첫 틱에 붙고, 4·8·12·16틱에 한 칸씩 와서
    // 16틱에 거리 1에 닿는다.
    const state = packOneWithPlayerAt(1, 5, 4)

    expect(runTicks(state, 15).playerHp).toBe(2000)
    expect(runTicks(state, 16).playerHp).toBe(1990)
  })

  test('D2: after the first hit it hits again every 20 ticks', () => {
    // 이미 붙어 있는 배치: 몬스터 (10, 4), 플레이어 (9, 4).
    const state = packOneWithPlayerAt(1, 9, 4)

    expect(runTicks(state, 1).playerHp).toBe(1990)
    expect(runTicks(state, 20).playerHp).toBe(1990)
    expect(runTicks(state, 21).playerHp).toBe(1980)
    expect(runTicks(state, 41).playerHp).toBe(1970)
  })

  test('D3: each monster hits for its own damage', () => {
    // 쥐(10)와 엘리트(20)를 플레이어 곁에 직접 세운다.
    const base = createInitialState(MONSTERS, [
      { packNumber: 1, monsterTemplateId: 1, amount: 1 },
      { packNumber: 1, monsterTemplateId: 2, amount: 1 },
    ])
    const state = {
      ...base,
      player: { x: 5, y: 4, facing: 'right' },
      monsters: [
        { ...base.monsters[0], x: 6, y: 4, aggro: true },
        { ...base.monsters[1], x: 6, y: 3, aggro: true },
      ],
    }

    expect(runTicks(state, 1).playerHp).toBe(1970)
  })

  test('D4: arriving does not reset the swing timer — a monster that just swung waits out its interval', () => {
    // 몬스터가 거리 2에서 출발하고, 마지막 공격 뒤 다음 공격 시각이 30틱이다.
    // 4틱에 곁에 와도 30틱이 되기 전에는 때리지 않는다.
    const base = packOneWithPlayerAt(1, 5, 4)
    const state = {
      ...base,
      monsters: [{ ...base.monsters[0], x: 7, y: 4, aggro: true, nextAttackTick: 30 }],
    }

    expect(runTicks(state, 29).playerHp).toBe(2000)
    expect(runTicks(state, 30).playerHp).toBe(1990)
  })

  test('D5: health stops at 0 and the player is defeated', () => {
    const adjacent = packOneWithPlayerAt(1, 9, 4)

    // 체력 10에서 10을 맞으면 정확히 0.
    const exact = runTicks({ ...adjacent, playerHp: 10 }, 1)
    expect(exact.playerHp).toBe(0)
    expect(exact.defeated).toBe(true)

    // 체력 5에서 10을 맞아도 음수가 되지 않는다.
    const overkill = runTicks({ ...adjacent, playerHp: 5 }, 1)
    expect(overkill.playerHp).toBe(0)
    expect(overkill.defeated).toBe(true)

    // 살아 있는 동안은 defeated가 아니다.
    expect(runTicks(adjacent, 1).defeated).toBe(false)
  })

  test('D6: once defeated, nothing moves, attacks or ticks any more', () => {
    const adjacent = packOneWithPlayerAt(1, 9, 4)
    const dead = runTicks({ ...adjacent, playerHp: 10 }, 1)

    // 같은 객체를 그대로 돌려받아야 한다(아무 일도 일어나지 않았다는 뜻).
    expect(combatReducer(dead, { type: 'tick' })).toBe(dead)
    expect(combatReducer(dead, { type: 'moveStart', direction: 'left' })).toBe(dead)
    expect(combatReducer(dead, { type: 'moveStop', direction: 'left' })).toBe(dead)
    expect(runTicks(dead, 100)).toEqual(dead)
  })
})


// 플레이어 자동공격, 대상 선택, 처치. 규칙(백로그·spec-note + 2026-11-17 합의): 주 대상 한
// 마리만 사거리 1칸 안에서 2초(20틱)마다 40 피해(방어력 적용, 반올림)를 준다. 첫 공격은
// 사거리에 닿는 즉시이고 타이머는 사거리 밖에서도 흐른다. 한 틱 안에서는 몬스터 공격이 먼저,
// 플레이어 공격이 나중이다. hp가 0 이하면 몬스터는 사라지고, 대상이었다면 어그로 붙은
// 몬스터 중 가장 가까운 것이 새 대상이 된다(동률은 id가 낮은 것, 없으면 대상 없음).
//
// 피해 40과 방어력 감소(250 → 20%)는 백로그 공식 armor / (armor + 1000)에서 손으로 뽑았다.

// 1번 팩 몬스터 한 마리(hp)를 대상으로 잡은 상태. 플레이어는 (x, y)에 선다.
function huntingOne(hp, x, y) {
  const base = packOneWithPlayerAt(1, x, y)
  return { ...base, monsters: [{ ...base.monsters[0], hp }], targetId: 0 }
}

// 플레이어를 (5, 4)에 세우고 몬스터를 specs대로 놓은 상태. 0번 몬스터가 대상이다.
// specs의 각 칸은 그 몬스터에 덮어쓸 값(x, y, hp, aggro, packNumber)이다.
function huntWith(specs) {
  const base = createInitialState(MONSTERS, [
    { packNumber: 1, monsterTemplateId: 1, amount: specs.length },
  ])
  return {
    ...base,
    player: { x: 5, y: 4, facing: 'right' },
    targetId: 0,
    monsters: base.monsters.map((m, i) => ({ ...m, ...specs[i] })),
  }
}

describe('combatReducer — player auto-attack, targeting and kills (seam E)', () => {
  test('E1: selecting a monster targets it, selecting it again clears it, unknown ids are ignored', () => {
    // 몬스터는 10칸 밖이다. 선택은 거리와 상관없이 된다(사거리는 때릴 때만 따진다).
    const state = packOneWithPlayerAt(1, 0, 4)

    const selected = combatReducer(state, { type: 'selectTarget', monsterId: 0 })
    expect(selected.targetId).toBe(0)

    expect(combatReducer(selected, { type: 'selectTarget', monsterId: 0 }).targetId).toBeNull()
    expect(combatReducer(state, { type: 'selectTarget', monsterId: 99 })).toBe(state)
  })

  test('E2: the target takes 40 on the first tick in range, then 40 every 20 ticks', () => {
    // 몬스터 hp 100, 방어력 0. 곁에 붙어 있다.
    const state = huntingOne(100, 9, 4)

    expect(runTicks(state, 1).monsters[0].hp).toBe(60)
    expect(runTicks(state, 20).monsters[0].hp).toBe(60)
    expect(runTicks(state, 21).monsters[0].hp).toBe(20)
  })

  test('E3: only the target is hit, not the monster standing next to it', () => {
    const state = huntWith([
      { x: 6, y: 4, hp: 100, aggro: true },
      { x: 6, y: 3, hp: 100, aggro: true },
    ])
    // 1번 몬스터를 대상으로 바꾼다.
    const aimed = { ...state, targetId: 1 }

    expect(runTicks(aimed, 1).monsters.map((m) => m.hp)).toEqual([100, 60])
  })

  test('E4: with no target nobody is hit, even when a monster stands right there', () => {
    const state = { ...huntingOne(100, 9, 4), targetId: null }

    expect(runTicks(state, 25).monsters[0].hp).toBe(100)
  })

  test('E5: a target is hit the tick it reaches range, and the swing timer runs while it walks', () => {
    // 몬스터가 (10, 4)에서 16틱에 곁에 온다(D1과 같은 배치).
    const state = huntingOne(100, 5, 4)
    expect(runTicks(state, 15).monsters[0].hp).toBe(100)
    expect(runTicks(state, 16).monsters[0].hp).toBe(60)

    // 마지막 공격 뒤 다음 공격 시각이 30틱이면, 곁에 와도 30틱이 되기 전에는 안 때린다.
    const recentlySwung = { ...state, nextPlayerAttackTick: 30 }
    expect(runTicks(recentlySwung, 29).monsters[0].hp).toBe(100)
    expect(runTicks(recentlySwung, 30).monsters[0].hp).toBe(60)
  })

  test('E6: armor cuts the damage and the result is rounded — 250 gives 32, 100 gives 36, 300 gives 31', () => {
    // 해당 템플릿의 몬스터(hp 100)를 곁에 세우고 대상으로 잡아 첫 틱에 입는 피해를 돌려준다.
    const damageTakenBy = (templateId) => {
      const base = createInitialState(MONSTERS, [
        { packNumber: 1, monsterTemplateId: templateId, amount: 1 },
      ])
      const state = {
        ...base,
        player: { x: 9, y: 4, facing: 'right' },
        monsters: [{ ...base.monsters[0], hp: 100 }],
        targetId: 0,
      }
      return 100 - runTicks(state, 1).monsters[0].hp
    }

    // 40 × (1 − armor / (armor + 1000))를 손으로 계산한 값이다.
    expect(damageTakenBy(1)).toBe(40) // 방어력 0
    expect(damageTakenBy(2)).toBe(32) // 방어력 250: 정확히 32
    expect(damageTakenBy(3)).toBe(36) // 방어력 100: 36.36 → 반올림 36 (올림이면 37)
    expect(damageTakenBy(4)).toBe(31) // 방어력 300: 30.77 → 반올림 31 (내림이면 30)
  })

  test('E7: a monster at 0 health or below is removed', () => {
    // 정확히 40(= 한 방)과 그보다 적은 hp(초과 피해) 둘 다 사라진다.
    expect(runTicks(huntingOne(40, 9, 4), 1).monsters).toHaveLength(0)
    expect(runTicks(huntingOne(10, 9, 4), 1).monsters).toHaveLength(0)
    // 41이면 한 방에는 안 죽는다.
    expect(runTicks(huntingOne(41, 9, 4), 1).monsters).toHaveLength(1)
  })

  test('E8: when the target dies, the nearest aggroed monster becomes the target', () => {
    // 대상(0번)은 hp 10이라 첫 틱에 죽는다. 남은 것 중 어그로 붙은 가장 가까운 것이 새 대상이다.
    // (a) 2번이 거리 2, 1번이 거리 4 → 2번.
    const nearest = huntWith([
      { x: 6, y: 4, hp: 10, aggro: true },
      { x: 9, y: 4, hp: 100, aggro: true },
      { x: 7, y: 4, hp: 100, aggro: true },
    ])
    expect(runTicks(nearest, 1).targetId).toBe(2)

    // (b) 둘 다 거리 2로 같으면 id가 낮은 1번.
    const tie = huntWith([
      { x: 6, y: 4, hp: 10, aggro: true },
      { x: 7, y: 3, hp: 100, aggro: true },
      { x: 7, y: 5, hp: 100, aggro: true },
    ])
    expect(runTicks(tie, 1).targetId).toBe(1)

    // (c) 어그로 없는 몬스터(2번 팩, 거리 7)가 더 가까워도 뽑지 않고, 멀리서 쫓아오는
    // 어그로 몬스터(거리 20)를 뽑는다.
    const ignoresIdle = huntWith([
      { x: 6, y: 4, hp: 10, aggro: true },
      { x: 25, y: 4, hp: 100, aggro: true },
      { x: 12, y: 4, hp: 100, aggro: false, packNumber: 2 },
    ])
    expect(runTicks(ignoresIdle, 1).targetId).toBe(1)

    // (d) 어그로 붙은 몬스터가 없으면 대상 없음.
    const none = huntWith([
      { x: 6, y: 4, hp: 10, aggro: true },
      { x: 12, y: 4, hp: 100, aggro: false, packNumber: 2 },
    ])
    expect(runTicks(none, 1).targetId).toBeNull()
  })

  test('E9: a defeated player cannot select targets or swing, even on the tick that kills them', () => {
    const dead = runTicks({ ...packOneWithPlayerAt(1, 9, 4), playerHp: 10 }, 1)
    expect(combatReducer(dead, { type: 'selectTarget', monsterId: 0 })).toBe(dead)

    // 몬스터의 공격으로 이번 틱에 죽으면, 같은 틱의 플레이어 공격은 나가지 않는다.
    const dying = { ...huntingOne(100, 9, 4), playerHp: 10 }
    expect(runTicks(dying, 1).monsters[0].hp).toBe(100)
  })
})


// 스킬, 분노, GCD. 규칙(spec-note + 백로그 + 2026-11-17 합의): Furious Thrust는 대상이 사거리
// 1칸 안일 때 80 피해(방어력 적용, 반올림)를 주고 분노 1c를 만든다. 분노는 정수 단위(1c = 10)이고
// 최대 5c(50)다. GCD는 10틱이고, 끝나기 3틱 안에 누른 입력은 기억했다가 끝나는 틱에 쓴다.
// 쓸 수 없으면(대상 없음·사거리 밖) 아무 일도 없고 GCD도 안 쓴다. 자동공격은 GCD와 무관하다.
//
// 피해 50과 방어력 감소는 백로그 공식(armor / (armor + 1000))에서 손으로 뽑은 값이다.

// 사거리 1칸 안의 몬스터(hp)를 대상으로 잡았고, 몬스터 공격과 플레이어 자동공격은 멀리(1000)
// 미뤄 둔 상태. 스킬만 따로 볼 수 있게 한다. 플레이어는 (x, y).
function skillReady(hp = 1000, x = 9, y = 4) {
  const base = huntingOne(hp, x, y)
  return {
    ...base,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m) => ({ ...m, aggro: true, nextAttackTick: 1000 })),
  }
}

// specs의 몬스터를 놓고 플레이어는 (5, 4)에서 facing을 본다. 대상은 targetId(기본 없음).
// 몬스터 공격과 플레이어 자동공격은 멀리(1000) 미뤄 둔다. 몬스터는 모두 어그로 상태, hp 1000.
function swingWith(specs, { facing = 'right', targetId = null } = {}) {
  // 한 팩은 최대 4마리라서 4마리씩 팩을 나눠 만든다. 팩 번호는 어그로를 직접 켜 두므로 상관없고,
  // id는 specs 순서(0부터)다.
  const packs = []
  for (let i = 0; i < specs.length; i += 4) {
    packs.push({
      packNumber: i / 4 + 1,
      monsterTemplateId: 1,
      amount: Math.min(4, specs.length - i),
    })
  }
  const base = createInitialState(MONSTERS, packs)
  return {
    ...base,
    player: { x: 5, y: 4, facing },
    targetId,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m, i) => ({
      ...m,
      hp: 1000,
      aggro: true,
      nextAttackTick: 1000,
      ...specs[i],
    })),
  }
}

const castFurious = (state) => combatReducer(state, { type: 'useSkill', skill: 'furiousThrust' })

describe('combatReducer — skills, Rage and the GCD (seam F)', () => {
  test('F1: Furious Thrust hits the target at once for 50 and adds 1c of Rage', () => {
    const after = castFurious(skillReady())

    expect(after.monsters[0].hp).toBe(950)
    expect(after.rage).toBe(10)
  })

  test('F2: with no target, or a target out of range, nothing happens', () => {
    const noTarget = { ...skillReady(), targetId: null }
    expect(castFurious(noTarget)).toEqual(noTarget)

    // 몬스터는 (10, 4)인데 플레이어가 (5, 4)에 있다 — 5칸 밖.
    const farAway = skillReady(1000, 5, 4)
    expect(castFurious(farAway)).toEqual(farAway)
  })

  test('F3: during the GCD an early press does nothing; the cast works the tick the GCD ends', () => {
    const first = castFurious(skillReady()) // 틱 0에 쓴다. GCD는 틱 10까지.

    // 5틱 시점(5틱 남음)에 누르면 3틱 창 밖이라 버려진다 — 기억되었다면 틱 10에 나갔을 것이다.
    const early = castFurious(runTicks(first, 5))
    expect(runTicks(early, 5).monsters[0].hp).toBe(950)

    // 정확히 틱 10에는 바로 쓴다.
    expect(castFurious(runTicks(first, 10)).monsters[0].hp).toBe(900)
  })

  test('F4: a press in the last 3 ticks of the GCD is remembered; an earlier one is dropped', () => {
    const first = castFurious(skillReady()) // GCD는 틱 10까지.

    // 틱 7(3틱 남음)에 누르면 기억했다가 틱 10에 나간다. 틱 9까지는 안 나간다.
    const queued = castFurious(runTicks(first, 7))
    expect(runTicks(queued, 2).monsters[0].hp).toBe(950)
    expect(runTicks(queued, 3).monsters[0].hp).toBe(900)

    // 틱 6(4틱 남음)에 누르면 버려진다.
    const tooEarly = castFurious(runTicks(first, 6))
    expect(runTicks(tooEarly, 4).monsters[0].hp).toBe(950)

    // 같은 키를 여러 번 눌러도 한 번만 나가고, 그 GCD 안에서 또 나가지는 않는다.
    const mashed = castFurious(castFurious(castFurious(runTicks(first, 7))))
    expect(runTicks(mashed, 13).monsters[0].hp).toBe(900)
  })

  test('F5: a remembered skill is dropped if it cannot be used when the GCD ends, and the GCD is not spent', () => {
    const first = castFurious(skillReady())
    const queued = castFurious(runTicks(first, 7))

    // 기억해 둔 사이 대상이 사라졌다. 틱 10이 되어도 안 나가고 분노도 그대로다.
    const dropped = runTicks({ ...queued, targetId: null }, 3)
    expect(dropped.monsters[0].hp).toBe(950)
    expect(dropped.rage).toBe(10)

    // GCD를 쓰지 않았으므로 대상을 다시 잡고 바로 누르면 나간다(쓴 거였다면 틱 20까지 막힌다).
    const recast = castFurious({ ...dropped, targetId: 0 })
    expect(recast.monsters[0].hp).toBe(900)

    // 버려진 입력이 남아 있다가 틱 20에 또 나가면 안 된다.
    expect(runTicks(recast, 10).monsters[0].hp).toBe(900)
  })

  test('F6: armor cuts the damage and it is rounded — 250 gives 40, 200 gives 42, 500 gives 33', () => {
    const damageTakenBy = (templateId, armor) => {
      const base = createInitialState(MONSTERS, [
        { packNumber: 1, monsterTemplateId: templateId, amount: 1 },
      ])
      const state = {
        ...base,
        player: { x: 9, y: 4, facing: 'right' },
        monsters: [{ ...base.monsters[0], hp: 1000, aggro: true, nextAttackTick: 1000, ...(armor === undefined ? {} : { armor }) }],
        targetId: 0,
        nextPlayerAttackTick: 1000,
      }
      return 1000 - castFurious(state).monsters[0].hp
    }

    // 50 × (1 − armor / (armor + 1000))를 손으로 계산한 값이다.
    expect(damageTakenBy(1)).toBe(50) // 방어력 0
    expect(damageTakenBy(2)).toBe(40) // 250: 정확히 40
    expect(damageTakenBy(1, 200)).toBe(42) // 200: 41.67 → 반올림 42 (내림이면 41)
    expect(damageTakenBy(5)).toBe(33) // 500: 33.33 → 반올림 33 (올림이면 34)
  })

  test('F7: Rage stops at 5c', () => {
    let state = skillReady()
    for (let i = 0; i < 6; i++) {
      state = runTicks(castFurious(state), 10) // 한 번 쓰고 GCD가 끝날 때까지 기다린다.
      if (i === 4) expect(state.rage).toBe(50)
    }

    expect(state.rage).toBe(50)
  })

  test('F8: a kill by skill removes the monster and moves the target on', () => {
    const state = huntWith([
      { x: 6, y: 4, hp: 50, aggro: true },
      { x: 9, y: 4, hp: 100, aggro: true },
    ])

    const after = castFurious(state)

    expect(after.monsters).toHaveLength(1)
    expect(after.targetId).toBe(1)
  })

  test('F9: a defeated player cannot use skills', () => {
    const dead = { ...skillReady(), defeated: true, playerHp: 0 }

    expect(castFurious(dead)).toBe(dead)

    // 기억해 둔 스킬이 나가는 틱에 몬스터에게 죽으면(몬스터가 먼저 때린다) 그 스킬도 안 나간다.
    const base = skillReady()
    const dying = {
      ...base,
      playerHp: 10,
      gcdReadyTick: 1,
      queuedSkill: 'furiousThrust',
      monsters: base.monsters.map((m) => ({ ...m, nextAttackTick: 0 })),
    }
    const after = runTicks(dying, 1)
    expect(after.defeated).toBe(true)
    expect(after.monsters[0].hp).toBe(1000)
  })

  test('F10: the auto-attack keeps swinging during the GCD', () => {
    // 자동공격을 켠 상태(타이머 0). 스킬을 쓰면 950, 1틱 뒤 자동공격이 40을 더 깎는다.
    const state = { ...skillReady(), nextPlayerAttackTick: 0 }
    const cast = castFurious(state)

    expect(runTicks(cast, 1).monsters[0].hp).toBe(910)
    // 틱 21의 두 번째 자동공격까지: 스킬 50 + 자동공격 40 × 2 = 130.
    expect(runTicks(cast, 21).monsters[0].hp).toBe(870)
  })

  // Overhead Slam(2026-11-17 합의). 단일 대상 스펜더: 가진 분노를 정수 포인트만큼 전부 쓰고
  // 피해는 140 × 쓴 포인트다(2026-12-05). 포인트마다 같은 만큼 늘어 5c가 가장 세다. 사거리 1칸과 GCD·큐 규칙은 Furious Thrust와 같다.
  //
  // 기댓값은 공식이 아니라 손으로 뽑은 표(1c 140, 2c 280, 3c 420, 4c 560, 5c 700)에서 가져온다.
  const castSlam = (state) => combatReducer(state, { type: 'useSkill', skill: 'overheadSlam' })
  const withRage = (state, rage) => ({ ...state, rage })

  test('F11: Overhead Slam spends all whole points; damage is 140, 280, 420, 560, 700 for 1c to 5c', () => {
    const table = [
      { rage: 10, damage: 140 },
      { rage: 20, damage: 280 },
      { rage: 30, damage: 420 },
      { rage: 40, damage: 560 },
      { rage: 50, damage: 700 },
    ]

    for (const { rage, damage } of table) {
      const after = castSlam(withRage(skillReady(), rage))
      expect(after.monsters[0].hp).toBe(1000 - damage)
      expect(after.rage).toBe(0)
    }

    // GCD도 쓴다: 바로 Furious Thrust를 눌러도(10틱 남음, 큐 창 밖) 버려지고, 10틱 뒤에야 나간다.
    const slammed = castSlam(withRage(skillReady(), 50))
    const early = castFurious(slammed)
    expect(early.monsters[0].hp).toBe(300)
    expect(castFurious(runTicks(slammed, 10)).monsters[0].hp).toBe(250)
  })

  test('F12: half a point is left behind — 2.5c spends 2c and keeps 0.5c', () => {
    const after = castSlam(withRage(skillReady(), 25))

    expect(after.monsters[0].hp).toBe(1000 - 280)
    expect(after.rage).toBe(5)
  })

  test('F13: with less than 1c nothing happens and the GCD is not spent', () => {
    const empty = withRage(skillReady(), 0)
    expect(castSlam(empty)).toEqual(empty)

    const half = withRage(skillReady(), 5)
    expect(castSlam(half)).toEqual(half)

    // GCD를 안 썼으므로 바로 Furious Thrust가 나간다.
    expect(castFurious(castSlam(half)).monsters[0].hp).toBe(950)
  })

  test('F14: with no target, or a target out of range, nothing happens and the Rage is kept', () => {
    const noTarget = withRage({ ...skillReady(), targetId: null }, 50)
    expect(castSlam(noTarget)).toEqual(noTarget)

    const farAway = withRage(skillReady(1000, 5, 4), 50)
    expect(castSlam(farAway)).toEqual(farAway)
  })

  test('F15: armor cuts the damage and it is rounded — 3c vs 250 gives 336, 3c vs 100 gives 382, 2c vs 300 gives 215', () => {
    const damageTakenBy = (templateId, rage) => {
      const base = createInitialState(MONSTERS, [
        { packNumber: 1, monsterTemplateId: templateId, amount: 1 },
      ])
      const state = {
        ...base,
        player: { x: 9, y: 4, facing: 'right' },
        monsters: [{ ...base.monsters[0], hp: 1000, aggro: true, nextAttackTick: 1000 }],
        targetId: 0,
        nextPlayerAttackTick: 1000,
        rage,
      }
      return 1000 - castSlam(state).monsters[0].hp
    }

    // 스펜더 값 × (1 − armor / (armor + 1000))를 손으로 계산한 값이다.
    expect(damageTakenBy(2, 30)).toBe(336) // 420 × 0.8 = 336
    expect(damageTakenBy(3, 30)).toBe(382) // 420 × 1000/1100 = 381.82 → 382 (내림이면 381)
    expect(damageTakenBy(4, 20)).toBe(215) // 280 × 1000/1300 = 215.38 → 215 (올림이면 216)
  })

  test('F16: the key is remembered in the last 3 ticks of the GCD and spends the Rage held when it fires', () => {
    // Furious Thrust로 분노가 40에서 50이 되고 GCD는 틱 10까지다.
    const first = castFurious(withRage(skillReady(), 40))
    expect(first.rage).toBe(50)

    // 틱 7에 눌러 기억하면 틱 10에 나간다. 틱 9까지는 안 나간다.
    const queued = castSlam(runTicks(first, 7))
    expect(runTicks(queued, 2).monsters[0].hp).toBe(950)
    const fired = runTicks(queued, 3)
    expect(fired.monsters[0].hp).toBe(950 - 700)
    expect(fired.rage).toBe(0)

    // 기억해 둔 사이 분노가 줄었다면 누른 때가 아니라 나가는 때의 분노로 쓴다: 3c → 420.
    expect(runTicks({ ...queued, rage: 30 }, 3).monsters[0].hp).toBe(950 - 420)

    // 나갈 때 1c도 없으면 버려지고 분노는 그대로다.
    const dropped = runTicks({ ...queued, rage: 5 }, 3)
    expect(dropped.monsters[0].hp).toBe(950)
    expect(dropped.rage).toBe(5)

    // 4틱 이상 남았을 때 누른 입력은 버려진다.
    const tooEarly = castSlam(runTicks(first, 6))
    expect(runTicks(tooEarly, 4).monsters[0].hp).toBe(950)
  })

  test('F17: a kill by Overhead Slam removes the monster, spends the Rage and moves the target on', () => {
    const state = withRage(
      huntWith([
        { x: 6, y: 4, hp: 300, aggro: true },
        { x: 9, y: 4, hp: 100, aggro: true },
      ]),
      30,
    )

    const after = castSlam(state)

    expect(after.monsters).toHaveLength(1)
    expect(after.targetId).toBe(1)
    expect(after.rage).toBe(0)
  })

  test('F18: the auto-attack keeps swinging after Overhead Slam', () => {
    // 자동공격을 켠 상태(타이머 0). 5c 스펜더 700, 1틱 뒤 자동공격 40.
    const state = withRage({ ...skillReady(), nextPlayerAttackTick: 0 }, 50)
    const cast = castSlam(state)

    expect(runTicks(cast, 1).monsters[0].hp).toBe(1000 - 700 - 40)
    // 틱 21의 두 번째 자동공격까지: 스펜더 700 + 자동공격 40 × 2.
    expect(runTicks(cast, 21).monsters[0].hp).toBe(1000 - 700 - 80)
  })

  // Brutal Swing(2026-11-17 합의). 광역 빌더: 내가 선 줄 3칸과 바라보는 쪽 앞 1줄 3칸(6칸, 2026-11-30에
  // 앞 2줄에서 바꿈)의 모든 적을 최대 5명까지 때리고, 맞힌 한 명마다 분노 0.5c(5 단위)를 만든다. 한 명당 피해는 Furious Thrust의
  // 절반인 25(백로그: AoE 효율 0.5, 2명부터 이득)이고 방어력을 적용한다. 대상 선택은 필요 없고,
  // 범위가 비어도 발동해서 GCD를 쓴다(헛스윙). 범위에 5명이 넘게 있으면 선택한 대상(범위 안일 때)을
  // 먼저 넣고 나머지는 플레이어에게 가까운 순, 같으면 id가 낮은 순이다.
  //
  // 플레이어는 (5, 4)에 서서 오른쪽을 본다: 범위는 x 5~6, y 3~5의 여섯 칸이다.
  const castSwing = (state) => combatReducer(state, { type: 'useSkill', skill: 'brutalSwing' })

  const SWING_AREA = [
    [5, 3], [5, 4], [5, 5],
    [6, 3], [6, 4], [6, 5],
  ]

  test('F19: Brutal Swing hits the six tiles, the player\'s own row of three and the row ahead, and nothing else', () => {
    // 안쪽 여섯 칸에 한 마리씩은 5명 상한에 걸리므로, 칸마다 따로 휘두른다.
    for (const [x, y] of SWING_AREA) {
      expect(castSwing(swingWith([{ x, y }])).monsters[0].hp).toBe(975)
    }

    // 바깥: 두 칸 앞(가운데·구석), 앞줄의 옆 2칸, 내 줄의 옆 2칸, 바로 뒤와 뒤 구석.
    const outside = [
      [7, 4], [7, 3], [7, 5], [6, 2], [6, 6], [5, 2], [5, 6], [4, 4], [4, 3], [4, 5],
    ]
    for (const [x, y] of outside) {
      const after = castSwing(swingWith([{ x, y }]))
      expect(after.monsters[0].hp).toBe(1000)
      expect(after.rage).toBe(0)
    }

    // 셋을 맞히면 분노 1.5c다.
    expect(castSwing(swingWith([{ x: 5, y: 3 }, { x: 6, y: 4 }, { x: 6, y: 5 }])).rage).toBe(15)
  })

  test('F20: the area turns with the player — up, down and left each hit their own corner and miss the next tile', () => {
    // 각 방향마다 앞줄의 구석 한 칸과 내 줄의 옆 칸(맞음), 앞 2칸과 바로 뒤(안 맞음)를 놓는다.
    const cases = [
      { facing: 'up', inside: [{ x: 6, y: 3 }, { x: 4, y: 4 }], outside: [{ x: 5, y: 2 }, { x: 5, y: 5 }] },
      { facing: 'down', inside: [{ x: 4, y: 5 }, { x: 6, y: 4 }], outside: [{ x: 5, y: 6 }, { x: 5, y: 3 }] },
      { facing: 'left', inside: [{ x: 4, y: 3 }, { x: 5, y: 5 }], outside: [{ x: 3, y: 4 }, { x: 6, y: 4 }] },
    ]

    for (const { facing, inside, outside } of cases) {
      const after = castSwing(swingWith([...inside, ...outside], { facing }))
      expect(after.monsters.map((m) => m.hp)).toEqual([975, 975, 1000, 1000])
    }
  })

  test('F21: each enemy hit makes 0.5c of Rage, and Rage stops at 5c', () => {
    const rageAfter = (hits, rage = 0) => {
      const specs = SWING_AREA.slice(0, hits).map(([x, y]) => ({ x, y }))
      return castSwing({ ...swingWith(specs), rage }).rage
    }

    expect(rageAfter(1)).toBe(5)
    expect(rageAfter(2)).toBe(10)
    expect(rageAfter(5)).toBe(25)
    expect(rageAfter(2, 45)).toBe(50) // 45 + 10 = 55 → 50
  })

  test('F22: armor cuts each hit and it is rounded — 250 gives 20, 100 gives 23, 300 gives 19', () => {
    const damageTakenBy = (templateId) => {
      const base = createInitialState(MONSTERS, [
        { packNumber: 1, monsterTemplateId: templateId, amount: 1 },
      ])
      // 템플릿에서 온 방어력만 가져온다. 나머지(위치, hp, 타이머)는 swingWith의 것이다.
      const state = swingWith([{ x: 6, y: 4, armor: base.monsters[0].armor }])
      return 1000 - castSwing(state).monsters[0].hp
    }

    // 25 × (1 − armor / (armor + 1000))를 손으로 계산한 값이다(E6과 같은 표).
    expect(damageTakenBy(1)).toBe(25) // 방어력 0
    expect(damageTakenBy(2)).toBe(20) // 250: 정확히 20
    expect(damageTakenBy(3)).toBe(23) // 100: 22.73 → 반올림 23 (내림이면 22)
    expect(damageTakenBy(4)).toBe(19) // 300: 19.23 → 반올림 19 (올림이면 20)
  })

  test('F23: a swing with nobody in the area still happens — no damage, no Rage, and the GCD is spent', () => {
    // 대상이 (5, 1)로 세 칸 위다. 휘두르면 위로 돌지만 범위(앞 1칸) 밖이라 아무도 안 맞고 GCD는 간다.
    // (바로 옆의 대상은 자동 회전으로 맞으므로 헛스윙이 되지 않는다.)
    const state = { ...swingWith([{ x: 5, y: 1 }], { targetId: 0 }), rage: 20 }

    const whiffed = castSwing(state)
    expect(whiffed.monsters[0].hp).toBe(1000)
    expect(whiffed.rage).toBe(20)

    // GCD를 썼으므로 바로 Furious Thrust를 눌러도(10틱 남음) 버려지고, 10틱 뒤에 나간다.
    expect(castFurious(whiffed).monsters[0].hp).toBe(1000)
    expect(castFurious(runTicks(whiffed, 10)).monsters[0].hp).toBe(950)

    // 대상도 몬스터도 없어도 발동한다.
    const empty = castSwing({ ...swingWith([]), targetId: null })
    expect(empty.gcdReadyTick).toBe(10)
  })

  test('F24: more than five in the area — the target comes first, then the nearest, then the lower id', () => {
    const hpsAfter = (specs, targetId) =>
      castSwing(swingWith(specs, { targetId })).monsters.map((m) => m.hp)

    // 범위 안에서 거리는 0(내 칸) 아니면 1(나머지)이다. 옆 칸 다섯이 id 0~4, 내 칸에 겹친 것이 id 5.
    // 대상 없음: 내 칸이 먼저, 나머지는 id가 낮은 네 마리. id 순이었다면 5번이 빠졌을 것이다.
    const onePileOnMe = [
      { x: 5, y: 3 }, { x: 5, y: 5 }, { x: 6, y: 3 }, { x: 6, y: 4 }, { x: 6, y: 5 },
      { x: 5, y: 4 },
    ]
    expect(hpsAfter(onePileOnMe, null)).toEqual([975, 975, 975, 975, 1000, 975])

    // 빠질 뻔한 id 4를 대상으로 잡으면 대상이 먼저 들어가고, 옆 칸에서는 id 3이 빠진다.
    expect(hpsAfter(onePileOnMe, 4)).toEqual([975, 975, 975, 1000, 975, 975])

    // 모든 경우에 분노는 5명 몫이다.
    expect(castSwing(swingWith(onePileOnMe)).rage).toBe(25)
  })

  test('F25: a press in the last 3 ticks of the GCD is remembered and hits whoever is in the area when it fires', () => {
    // 두 마리: 0번(대상, 바로 앞)과 1번(범위 안). Furious Thrust로 시작해서 GCD는 틱 10까지다.
    const first = castFurious(swingWith([{ x: 6, y: 4 }, { x: 6, y: 5 }], { targetId: 0 }))
    expect(first.monsters[0].hp).toBe(950)

    // 틱 7에 누르면 기억했다가 틱 10에 나간다. 틱 9까지는 안 나간다.
    const queued = castSwing(runTicks(first, 7))
    expect(runTicks(queued, 2).monsters[0].hp).toBe(950)

    // 기억해 둔 사이 1번이 멀리 가 버렸다면 나가는 때의 범위로 맞힌다: 0번만 맞는다.
    const moved = { ...queued, monsters: queued.monsters.map((m) => (m.id === 1 ? { ...m, x: 20 } : m)) }
    const fired = runTicks(moved, 3)
    expect(fired.monsters.map((m) => m.hp)).toEqual([925, 1000])
    expect(fired.rage).toBe(15) // Furious Thrust 1c + 0.5c

    // 4틱 이상 남았을 때 누른 입력은 버려진다.
    const tooEarly = castSwing(runTicks(first, 6))
    expect(runTicks(tooEarly, 4).monsters[0].hp).toBe(950)
  })

  test('F26: a kill by Brutal Swing removes every dead monster, counts them for Rage, and moves the target on', () => {
    // 0번(대상)과 1번이 범위 안에서 한 방에 죽는다. 2번은 범위 밖에서 쫓아오는 중이다.
    const state = swingWith(
      [
        { x: 6, y: 4, hp: 25 },
        { x: 6, y: 5, hp: 25 },
        { x: 9, y: 4 },
      ],
      { targetId: 0 },
    )

    const after = castSwing(state)

    expect(after.monsters.map((m) => m.id)).toEqual([2])
    expect(after.targetId).toBe(2)
    expect(after.rage).toBe(10)

    // 대상이 살아 있으면 다른 몬스터가 죽어도 대상은 그대로다. 0번은 죽고, 더 가까운 1번이
    // 살아 있어도 멀리 있는 2번(대상)이 유지된다.
    const targetSurvives = castSwing(
      swingWith(
        [
          { x: 6, y: 4, hp: 25 },
          { x: 6, y: 5 },
          { x: 12, y: 4 },
        ],
        { targetId: 2 },
      ),
    )
    expect(targetSurvives.monsters.map((m) => m.id)).toEqual([1, 2])
    expect(targetSurvives.targetId).toBe(2)

    // 대상 없이 휘둘러 죽여도 선택이 생기지는 않는다.
    const noTarget = castSwing(swingWith([{ x: 6, y: 4, hp: 25 }, { x: 12, y: 4 }]))
    expect(noTarget.monsters.map((m) => m.id)).toEqual([1])
    expect(noTarget.targetId).toBeNull()
  })

  // 물러나며 휘두르는 동안 쫓아오는 몬스터는 두 칸 뒤에 있다. 앞 2줄이던 때는 거의 안 맞으면서 매번 맞힐 수
  // 있었다(2026-11-30에 잰 것: 33초에 7마리 중 4마리). 대상으로 잡아서 그쪽으로 돌아도 안 맞아야 한다.
  test('F27: a chaser two tiles behind is out of the area, even as the target', () => {
    for (const [x, y] of [[3, 4], [3, 3], [3, 5], [5, 2], [5, 6]]) {
      const after = castSwing(swingWith([{ x, y }], { targetId: 0 }))
      expect(after.monsters[0].hp).toBe(1000)
      expect(after.rage).toBe(0)
    }
  })
})


// Whirling Slash(2026-11-17 합의). 채널 스펜더: 가진 정수 포인트를 전부 쓰고, 포인트당 0.7초(7틱)
// 동안 돌면서 0.7초마다 한 번(포인트당 한 틱) 사거리 1칸 안의 모든 적에게 100(방어력 적용)을 준다.
// 틱마다 그 순간의 범위를 새로 확인해서, 걸어 나가면 그 틱은 헛되고 돌아오면 이어진다. 대상도
// 사거리 검사도 필요 없고 범위가 비어도 시작한다. 회복은 없다(2026-12-10 J).
// 채널은 끝날 때까지 GCD를 잡고(1c는 0.7초가 아니라 GCD 1초), 그동안 이동과 평타는 막지 않는다.
// 출혈은 이번 슬라이스가 아니다.
//
// 플레이어는 (5, 4). 바로 옆 칸(6, 4)의 적은 사거리 1 안이다.
const castSpin = (state) => combatReducer(state, { type: 'useSkill', skill: 'whirlingSlash' })
const spinWith = (specs, { rage = 50, ...options } = {}) => ({ ...swingWith(specs, options), rage })
const hpsOf = (state) => state.monsters.map((m) => m.hp)
// 채널 피해만 보는 G 테스트용: 누른 직후 출혈을 지운다. 출혈이 범위 안 모두에게 걸리게 된 뒤(2026-12-06)로는
// 대상을 안 골라도 출혈이 섞여서, 채널 틱 숫자를 읽는 케이스가 출혈 틱에 흔들린다. 출혈은 H 시임이 따로 본다.
const castSpinOnly = (state) => {
  const cast = castSpin(state)
  return { ...cast, monsters: cast.monsters.map((m) => ({ ...m, bleed: null })) }
}

describe('combatReducer — Whirling Slash channel (seam G)', () => {
  test('G1: 3c spends all the Rage, deals nothing at once, then 100 at ticks 7, 14 and 21 and stops', () => {
    const state = spinWith([{ x: 6, y: 4 }], { rage: 30 })

    const cast = castSpinOnly(state)
    expect(cast.rage).toBe(0)
    expect(cast.monsters[0].hp).toBe(1000)

    expect(runTicks(cast, 6).monsters[0].hp).toBe(1000)
    expect(runTicks(cast, 7).monsters[0].hp).toBe(900)
    expect(runTicks(cast, 13).monsters[0].hp).toBe(900)
    expect(runTicks(cast, 14).monsters[0].hp).toBe(800)
    expect(runTicks(cast, 20).monsters[0].hp).toBe(800)
    expect(runTicks(cast, 21).monsters[0].hp).toBe(700)
    // 세 틱이 끝이다: 한참 뒤에도 더 깎이지 않는다.
    expect(runTicks(cast, 60).monsters[0].hp).toBe(700)
  })

  test('G2: one tick per point — 1c to 5c deal 100, 200, 300, 400, 500 and take 0.7 s per point', () => {
    for (let points = 1; points <= 5; points++) {
      const cast = castSpinOnly(spinWith([{ x: 6, y: 4 }], { rage: points * 10 }))
      expect(runTicks(cast, 60).monsters[0].hp).toBe(1000 - 100 * points)
    }

    // 5c는 34틱에 네 번째 틱까지, 35틱에 마지막 틱이다.
    const five = castSpinOnly(spinWith([{ x: 6, y: 4 }], { rage: 50 }))
    expect(runTicks(five, 34).monsters[0].hp).toBe(600)
    expect(runTicks(five, 35).monsters[0].hp).toBe(500)
  })

  test('G3: the range is checked on every tick — a tick spent out of range is lost, and coming back resumes', () => {
    const cast = castSpinOnly(spinWith([{ x: 6, y: 4 }], { rage: 30 }))
    const first = runTicks(cast, 7)
    expect(first.monsters[0].hp).toBe(900)

    // 두 번째 틱 전에 멀리(30칸) 가 있다가, 세 번째 틱 전에 돌아온다.
    const away = { ...first, monsters: first.monsters.map((m) => ({ ...m, x: 30 })) }
    const second = runTicks(away, 7)
    expect(second.monsters[0].hp).toBe(900)

    const back = { ...second, monsters: second.monsters.map((m) => ({ ...m, x: 6, y: 4 })) }
    expect(runTicks(back, 7).monsters[0].hp).toBe(800) // 세 틱 중 두 틱만 맞았다
  })

  test('G4: every enemy within range 1 is hit, diagonals included, with no cap — and one at range 2 is not', () => {
    // 플레이어(5, 4)를 8칸이 둘러싸고, 바깥(8, 4)에 한 마리가 더 있다. 몬스터끼리 막지 않으므로
    // 거리 3에서 시작해야 첫 채널 틱(7) 때 거리 2다(추격은 틱 4에 한 칸).
    const ring = [
      { x: 4, y: 3 }, { x: 5, y: 3 }, { x: 6, y: 3 },
      { x: 4, y: 4 },                 { x: 6, y: 4 },
      { x: 4, y: 5 }, { x: 5, y: 5 }, { x: 6, y: 5 },
    ]
    const state = spinWith([...ring, { x: 8, y: 4 }], { rage: 10 })

    const after = runTicks(castSpin(state), 7)

    expect(hpsOf(after)).toEqual([900, 900, 900, 900, 900, 900, 900, 900, 1000])
  })

  test('G5: armor cuts each tick and it is rounded — 250 gives 80, 100 gives 91, 300 gives 77', () => {
    const damageTakenBy = (templateId) => {
      const base = createInitialState(MONSTERS, [
        { packNumber: 1, monsterTemplateId: templateId, amount: 1 },
      ])
      const state = spinWith([{ x: 6, y: 4, armor: base.monsters[0].armor }], { rage: 10 })
      return 1000 - runTicks(castSpin(state), 7).monsters[0].hp
    }

    // 100 × (1 − armor / (armor + 1000))를 손으로 계산한 값이다(방어력은 E6과 같은 표).
    expect(damageTakenBy(1)).toBe(100) // 방어력 0
    expect(damageTakenBy(2)).toBe(80) // 250: 정확히 80
    expect(damageTakenBy(3)).toBe(91) // 100: 90.91 → 반올림 91 (내림이면 90)
    expect(damageTakenBy(4)).toBe(77) // 300: 76.92 → 반올림 77 (내림이면 76)
  })

  test('G6: it heals nothing, even when every tick connected', () => {
    const cast = castSpin({ ...spinWith([{ x: 6, y: 4 }], { rage: 20 }), playerHp: 500 })

    // 2c는 틱 14에 끝난다.
    expect(runTicks(cast, 14).playerHp).toBe(500)
  })

  test('G7: it starts even with nobody in range, needs 1c, and leaves a half point behind', () => {
    // 범위가 비어도 시작한다: 분노는 쓰고 GCD는 5c의 3.5초(35틱) 동안 잡힌다.
    const empty = castSpin(spinWith([], { rage: 50 }))
    expect(empty.rage).toBe(0)
    expect(empty.gcdReadyTick).toBe(35)

    // 1c가 안 되면(0, 0.5c) 아무 일도 없고 GCD도 안 쓴다.
    const none = spinWith([{ x: 6, y: 4 }], { rage: 0 })
    expect(castSpin(none)).toEqual(none)
    const half = spinWith([{ x: 6, y: 4 }], { rage: 5 })
    expect(castSpin(half)).toEqual(half)

    // 2.5c는 2c만 쓰고 0.5c가 남는다. 틱도 두 번이다.
    const leftover = castSpinOnly(spinWith([{ x: 6, y: 4 }], { rage: 25 }))
    expect(leftover.rage).toBe(5)
    expect(runTicks(leftover, 40).monsters[0].hp).toBe(800)
  })

  test('G8: the channel holds the GCD until it ends; a press in the last 3 ticks is remembered', () => {
    const state = spinWith([{ x: 6, y: 4 }], { rage: 50, targetId: 0 })
    const cast = castSpin(state) // 5c: 틱 35까지

    // 5틱에 누른 Furious Thrust는 끝나려면 30틱이 남아 버려진다: 틱 피해(5 × 100 = 500)만 남는다.
    // (사거리 안이라 5c 출혈도 걸린다: 40틱까지 출혈 틱 20·40의 30 × 2 = 60이 더 깎인다. 출혈은 H에서 본다.)
    const early = castFurious(runTicks(cast, 5))
    expect(runTicks(early, 40).monsters[0].hp).toBe(440)

    // 틱 32(3틱 남음)에 누르면 기억했다가 마지막 틱(35) 뒤에 나간다: 34틱까지는 400, 35틱에 500 + 50.
    // 여기에 출혈 틱 20의 30이 더 들어가 있다.
    const queued = castFurious(runTicks(cast, 32))
    expect(runTicks(queued, 2).monsters[0].hp).toBe(570)
    const fired = runTicks(queued, 3)
    expect(fired.monsters[0].hp).toBe(420)
    expect(fired.rage).toBe(10)

    // 1c는 0.7초(7틱)가 아니라 GCD 1초(10틱)다: 틱 7에 누른 입력은 틱 10에 나간다.
    const one = castSpin(spinWith([{ x: 6, y: 4 }], { rage: 10, targetId: 0 }))
    const queuedOne = castFurious(runTicks(one, 7))
    expect(runTicks(queuedOne, 2).monsters[0].hp).toBe(900)
    expect(runTicks(queuedOne, 3).monsters[0].hp).toBe(850)

    // 기억해 둔 것이 또 Whirling Slash여도 앞 채널의 마지막 틱이 먼저 끝난 뒤에 시작한다(마지막 틱이
    // 덮어써져 사라지면 안 된다). 틱 32에 분노를 2c로 채워 누르면: 틱 35에 앞 채널이 끝나며 500과
    // 곧바로 새 채널이 시작해 분노가 0이 되고, 틱 49에 둘째 채널(2틱)이 끝난다.
    // 체력은 5c 출혈 틱 20의 30이 더 깎여 있다: 틱 35에 470, 틱 49에 252(틱 32의 2c 갱신이 출혈 포인트를 2로 바꾼다).
    const hurt = { ...state, playerHp: 500 }
    const refilled = castSpin({ ...runTicks(castSpin(hurt), 32), rage: 20 })
    const atEnd = runTicks(refilled, 3)
    expect(atEnd.monsters[0].hp).toBe(470)
    expect(atEnd.playerHp).toBe(500)
    expect(atEnd.rage).toBe(0)
    const secondDone = runTicks(refilled, 17)
    // 틱 32의 2c 갱신이 포인트를 2로 바꿔서 틱 40의 출혈은 18이다: 500 + 30 + 18 + 둘째 채널 200을 뺀 252.
    expect(secondDone.monsters[0].hp).toBe(252)
    expect(secondDone.playerHp).toBe(500)
  })

  test('G9: the player can walk while channeling, and the channel keeps running', () => {
    // 적은 (6, 4)에서 쫓아오고, 플레이어는 위로 걷는다. 3c = 틱 21까지.
    const state = spinWith([{ x: 6, y: 4 }], { rage: 30, targetId: 0 })
    const walking = combatReducer(castSpin(state), { type: 'moveStart', direction: 'up' })

    // 누르자마자 한 걸음(y 3), 틱 4에 두 걸음째(y 2). 첫 틱(7)은 걸으면서도 맞는다.
    const after7 = runTicks(walking, 7)
    expect(after7.player.y).toBe(2)
    expect(after7.monsters[0].hp).toBe(900)

    // 걷는 중에 누른 Furious Thrust(틱 10, 11틱 남음)는 버려진다: 끝까지 틱 피해 300만 들어가고, 걸어서
    // 멀어져도 출혈은 돌아 3c 출혈 틱 20의 22가 더 깎인다.
    const pressed = castFurious(runTicks(walking, 10))
    expect(runTicks(pressed, 11).monsters[0].hp).toBe(678)
  })

  test('G10: an enemy killed by a tick is removed, and the target moves on only if the target died', () => {
    // 0번(대상)과 1번이 첫 틱에 죽고(hp 40), 2번만 남는다.
    const targetDies = castSpin(
      spinWith(
        [{ x: 6, y: 4, hp: 40 }, { x: 6, y: 3, hp: 40 }, { x: 6, y: 5 }],
        { rage: 10, targetId: 0 },
      ),
    )
    const killed = runTicks(targetDies, 7)
    expect(killed.monsters.map((m) => m.id)).toEqual([2])
    expect(killed.targetId).toBe(2)

    // 살아 있는 2번이 대상이면 0번이 죽어도 그대로다.
    const targetLives = castSpin(
      spinWith([{ x: 6, y: 4, hp: 40 }, { x: 6, y: 5 }], { rage: 10, targetId: 1 }),
    )
    expect(runTicks(targetLives, 7).targetId).toBe(1)

    // 대상이 없으면 죽여도 선택이 생기지 않는다.
    const noTarget = castSpin(spinWith([{ x: 6, y: 4, hp: 40 }, { x: 6, y: 5 }], { rage: 10 }))
    expect(runTicks(noTarget, 7).targetId).toBeNull()
  })

  test('G11: a player killed on a channel tick does not spin, and a dead player stops channeling', () => {
    // 몬스터가 틱 7에 때려 체력 10을 0으로 만든다. 몬스터 공격이 먼저라 같은 틱의 채널 틱은 안 나간다.
    const state = { ...spinWith([{ x: 6, y: 4, nextAttackTick: 7 }], { rage: 30 }), playerHp: 10 }
    const dead = runTicks(castSpin(state), 7)

    expect(dead.defeated).toBe(true)
    expect(dead.monsters[0].hp).toBe(1000)

    // 죽은 뒤에는 시간이 흘러도 아무 일도 없다.
    expect(runTicks(dead, 30).monsters[0].hp).toBe(1000)
  })

  test('G12: the auto-attack keeps swinging while the channel runs', () => {
    // 자동공격을 켠 상태(타이머 0). 틱 1에 평타 40, 틱 21에 다시 40, 채널 틱은 7·14·21에 100씩.
    const state = { ...spinWith([{ x: 6, y: 4 }], { rage: 50, targetId: 0 }), nextPlayerAttackTick: 0 }
    const cast = castSpin(state)

    expect(runTicks(cast, 1).monsters[0].hp).toBe(960)
    expect(runTicks(cast, 21).monsters[0].hp).toBe(1000 - 80 - 300 - 30) // 마지막 30은 5c 출혈 틱 20

    // 같은 틱(7)에 채널 틱과 평타가 겹치면 채널 틱이 먼저다. 0번(대상, hp 40)이 채널 틱에 죽고
    // 대상이 1번으로 넘어가서, 평타는 1번을 때린다: 채널 100 + 평타 40 = 860. (평타가 먼저였다면
    // 0번을 죽이고, 채널 틱은 1번만 때려서 900이 된다.)
    const sameTick = {
      ...spinWith([{ x: 6, y: 4, hp: 40 }, { x: 6, y: 3 }], { rage: 10, targetId: 0 }),
      nextPlayerAttackTick: 7,
    }
    expect(runTicks(castSpin(sameTick), 7).monsters.map((m) => m.hp)).toEqual([860])
  })
})


// Whirling Slash의 출혈(2026-11-18 합의, 2026-12-06 J 변경). 채널을 누르는 순간 사거리 1칸 안의 모든 적에게
// 출혈을 건다(대상 선택은 필요 없다). 지속시간은 4초 + 쓴 포인트당 2초, 2초(20틱)마다 한 번
// (1 + 0.5 × 포인트) × 공격력(공격력 10이면 1c 15, 3c 25, 5c 35), 방어력을 무시한다. 이미 걸려 있으면
// pandemic: 새 만료 = 지금 + 새 지속시간 + min(남은 시간, 새 지속시간의 30%), 다음 틱 시각은 그대로, 포인트는
// 새 값으로 바뀐다. 부분 틱은 없다(틱은 다음 틱 시각이 만료 이전일 때만 나간다). 사거리는 거는 순간에만 본다.
// 출혈은 몬스터 객체의 bleed 필드에 { endTick, nextTickTick, points }로 든다.
//
// 아래 1c 기준의 숫자는 누른 틱이 0이고, 1c 채널(틱 7에 100)이 끼어 있다: 출혈 틱은 20·40·60.
const castBleed = (specs, rage, options = {}) => castSpin(spinWith(specs, { rage, targetId: 0, ...options }))

describe('combatReducer — Whirling Slash bleed (seam H)', () => {
  test('H1: pressing with a target in range puts a bleed on it, timed from the tick of the press', () => {
    const cast = castBleed([{ x: 6, y: 4 }], 10)
    expect(cast.monsters[0].bleed).toEqual({ endTick: 60, nextTickTick: 20, points: 1 })

    // 누른 틱이 0이 아니면 그 틱부터 센다.
    const later = castSpin({ ...runTicks(spinWith([{ x: 6, y: 4 }], { rage: 10, targetId: 0 }), 3) })
    expect(later.monsters[0].bleed).toEqual({ endTick: 63, nextTickTick: 23, points: 1 })
  })

  test('H2: the duration is 4 s plus 2 s per point — 1c 6 s, 3c 10 s, 5c 14 s', () => {
    expect(castBleed([{ x: 6, y: 4 }], 10).monsters[0].bleed.endTick).toBe(60)
    expect(castBleed([{ x: 6, y: 4 }], 30).monsters[0].bleed.endTick).toBe(100)
    expect(castBleed([{ x: 6, y: 4 }], 50).monsters[0].bleed.endTick).toBe(140)
  })

  test('H3: it hits for 14 every 20 ticks, the last tick lands on the end, and then the bleed is gone', () => {
    const cast = castBleed([{ x: 6, y: 4 }], 10)

    // 채널 틱 100이 틱 7에 먼저 들어가 있다. 1c 출혈 틱은 (1 + 0.4) × 10 = 14.
    expect(runTicks(cast, 19).monsters[0].hp).toBe(900)
    expect(runTicks(cast, 20).monsters[0].hp).toBe(886)
    expect(runTicks(cast, 39).monsters[0].hp).toBe(886)
    expect(runTicks(cast, 40).monsters[0].hp).toBe(872)
    expect(runTicks(cast, 59).monsters[0].hp).toBe(872)

    // 마지막 틱(60)이 만료 시각에 나가고, 그 뒤에는 출혈이 없다.
    const done = runTicks(cast, 60)
    expect(done.monsters[0].hp).toBe(858)
    expect(done.monsters[0].bleed).toBeNull()
    expect(runTicks(cast, 200).monsters[0].hp).toBe(858)

    // 5c: 채널 500 + 출혈 7틱 210(틱 30).
    const five = castBleed([{ x: 6, y: 4 }], 50)
    expect(runTicks(five, 200).monsters[0].hp).toBe(290)
  })

  test('H3b: the tick damage is (1 + 0.4 × points) × attack power — 14, 18, 22, 26, 30 for 1c to 5c', () => {
    // 포인트가 틱 피해로 들어가는지 본다. 채널 틱(7)이 끼므로 틱 7 직후의 체력을 기준으로 첫 출혈 틱(20)의 차이를 읽는다.
    for (let points = 1; points <= 5; points++) {
      const cast = castBleed([{ x: 6, y: 4 }], points * 10)
      const before = runTicks(cast, 19).monsters[0].hp
      const after = runTicks(cast, 20).monsters[0].hp
      expect(before - after).toBe(10 + 4 * points)
    }
  })

  test('H4: the bleed ignores armor, while the channel tick next to it does not', () => {
    // 방어력 500: 채널 틱은 100 × (1 − 500/1500) = 66.67 → 67이고, 출혈은 방어력과 무관하게 14 × 3.
    const cast = castBleed([{ x: 6, y: 4, armor: 500 }], 10)

    expect(runTicks(cast, 60).monsters[0].hp).toBe(1000 - 67 - 42)
  })

  test('H5: every enemy within range 1 is bled, the selected target or not', () => {
    const cast = castBleed([{ x: 6, y: 4 }, { x: 6, y: 3 }], 10)

    expect(cast.monsters[0].bleed).toEqual({ endTick: 60, nextTickTick: 20, points: 1 })
    expect(cast.monsters[1].bleed).toEqual({ endTick: 60, nextTickTick: 20, points: 1 })
    // 둘 다 채널 틱 100과 출혈 3틱 42를 맞는다.
    expect(hpsOf(runTicks(cast, 60))).toEqual([858, 858])
  })

  test('H6: only enemies within range 1 are bled — with no target they still are, and one out of range is not', () => {
    // 대상이 없어도 범위 안의 적은 출혈이다(2026-12-06 전에는 대상이 없으면 아무도 안 걸렸다).
    const noTarget = castBleed([{ x: 6, y: 4 }], 10, { targetId: null })
    expect(noTarget.monsters[0].bleed).toEqual({ endTick: 60, nextTickTick: 20, points: 1 })
    expect(noTarget.rage).toBe(0)
    expect(runTicks(noTarget, 60).monsters[0].hp).toBe(858)

    // 사거리 밖이다: 거리 4, 그리고 사거리 바로 밖인 거리 2.
    const far = castBleed([{ x: 9, y: 4 }], 10)
    expect(far.monsters[0].bleed).toBeNull()
    expect(runTicks(far, 60).monsters[0].hp).toBe(1000)
    expect(castBleed([{ x: 7, y: 4 }], 10).monsters[0].bleed).toBeNull()

    // 선택한 대상이 멀어도 사거리 안의 다른 적은 출혈이고, 먼 대상은 아니다.
    const other = castBleed([{ x: 6, y: 4 }, { x: 9, y: 4 }], 10, { targetId: 1 })
    expect(other.monsters.map((m) => m.bleed === null)).toEqual([false, true])
    expect(hpsOf(runTicks(other, 60))).toEqual([858, 1000])
  })

  test('H7: once applied, the bleed keeps ticking after the target leaves the range', () => {
    const cast = castBleed([{ x: 6, y: 4 }], 10)
    const away = { ...cast, monsters: cast.monsters.map((m) => ({ ...m, x: 30 })) }

    // 채널 틱은 헛되고(100 없음), 출혈 3틱 42만 들어간다.
    expect(runTicks(away, 59).monsters[0].bleed).not.toBeNull()
    expect(runTicks(away, 60).monsters[0].hp).toBe(958)
  })

  test('H8: refreshing in the last 30% carries all the time left over and keeps the tick schedule', () => {
    const first = runTicks(castBleed([{ x: 6, y: 4 }], 10), 45) // 틱 20·40이 지났고 남은 시간은 15틱
    const refreshed = castSpin({ ...first, rage: 10 })

    // 새 만료 = 45 + 60 + 15. 다음 틱 시각은 첫 출혈의 60 그대로다(새로 45 + 20이 아니다).
    expect(refreshed.monsters[0].bleed).toEqual({ endTick: 120, nextTickTick: 60, points: 1 })

    // 틱 60·80·100·120 네 번이 더 나간다: 채널 100 두 번과 출혈 6틱 84를 뺀 716.
    expect(runTicks(refreshed, 200).monsters[0].hp).toBe(716)
  })

  test('H9: refreshing earlier carries only 30% of the new duration, and there is no partial tick', () => {
    const first = runTicks(castBleed([{ x: 6, y: 4 }], 50), 40) // 틱 40까지 지났고 남은 시간은 100틱

    // 5c로 다시 걸면 14초의 30% = 42틱만 이어 붙는다: 40 + 140 + 42.
    expect(castSpin({ ...first, rage: 50 }).monsters[0].bleed).toEqual({ endTick: 222, nextTickTick: 60, points: 5 })

    // 1c로 다시 걸면 6초의 30% = 18틱: 40 + 60 + 18 = 118. 다음 틱이 60·80·100이고 120은 만료(118)
    // 뒤라서 나가지 않는다. 포인트도 1로 바뀌어서 남은 세 틱은 14다: 채널 500 + 100, 출혈 5c의 두 틱
    // 60 + 1c의 세 틱 42를 뺀 298. 부분 틱이 있다면 더 깎인다.
    const short = castSpin({ ...first, rage: 10 })
    expect(short.monsters[0].bleed).toEqual({ endTick: 118, nextTickTick: 60, points: 1 })
    const done = runTicks(short, 200)
    expect(done.monsters[0].hp).toBe(298)
    expect(done.monsters[0].bleed).toBeNull()
  })

  test('H10: a monster killed by a bleed tick is removed, and the target moves on if it was the target', () => {
    // 0번(대상)은 채널 틱(7)에 hp 14가 되고, 출혈 틱(20)에 정확히 0이 되어 죽는다(0도 죽음이다).
    const cast = castBleed([{ x: 6, y: 4, hp: 114 }, { x: 6, y: 3 }], 10)

    expect(runTicks(cast, 19).monsters.map((m) => m.id)).toEqual([0, 1])
    const dead = runTicks(cast, 20)
    expect(dead.monsters.map((m) => m.id)).toEqual([1])
    expect(dead.targetId).toBe(1)
  })

  test('H11: on a tick where the channel and a bleed both land, the channel comes first', () => {
    // 틱 7에 채널과 출혈이 겹치고, hp 40인 적은 채널 틱(100)에 죽는다. 출혈이 먼저였다면 사건 목록에 출혈 피해가
    // 채널 피해보다 앞에 남는다.
    const state = spinWith(
      [{ x: 6, y: 4, hp: 40, bleed: { endTick: 100, nextTickTick: 7, points: 1 } }],
      { rage: 10 },
    )
    const after = runTicks(castSpin(state), 7)

    expect(after.monsters).toEqual([])
    expect(eventsOf(after)).toEqual([
      { type: 'damage', source: 'player', target: 0, ability: 'whirlingSlash', amount: 100, crit: false },
      { type: 'death', target: 0 },
    ])
  })

  test('H12: a press remembered in the GCD is applied when it fires, counted from that tick', () => {
    // Furious Thrust(틱 0, 분노 1c → 2c) 뒤 틱 8에 누른 Whirling Slash는 틱 10에 나간다. 2c라서
    // 지속시간은 8초: 10 + 80 = 90, 첫 틱은 10 + 20 = 30.
    const first = castFurious(spinWith([{ x: 6, y: 4 }], { rage: 10, targetId: 0 }))
    const queued = castSpin(runTicks(first, 8))
    expect(queued.monsters[0].bleed).toBeNull()

    expect(runTicks(queued, 2).monsters[0].bleed).toEqual({ endTick: 90, nextTickTick: 30, points: 2 })
  })

  test('H13: a bleed tick that kills the target comes before a remembered skill, which then finds no target', () => {
    // 틱 10에 출혈 틱(14)이 hp 14인 대상을 죽이고, 같은 틱에 기억해 둔 Furious Thrust가 나갈 차례다.
    // 출혈이 먼저면 대상이 없어 스킬은 아무 일도 안 한다(분노 그대로). 스킬이 먼저였다면 대상을 때려
    // 죽이고 분노 1c를 얻는다.
    const state = {
      ...spinWith([{ x: 6, y: 4, hp: 14, bleed: { endTick: 100, nextTickTick: 10, points: 1 } }], { rage: 0, targetId: 0 }),
      tick: 9,
      gcdReadyTick: 10,
      queuedSkill: 'furiousThrust',
    }
    const after = runTicks(state, 1)

    expect(after.monsters).toEqual([])
    expect(after.rage).toBe(0)
  })

  test('H14: a bleed tick that kills the target comes before the auto-attack, which then swings at the next target', () => {
    // 틱 20에 출혈(14)이 0번(대상, hp 14)을 죽이고, 같은 틱에 자동공격이 나갈 차례다. 출혈이 먼저면 대상이
    // 1번으로 넘어가 자동공격은 1번을 40 때린다. 자동공격이 먼저였다면 0번을 죽이는 데 쓰여서 1번은 그대로
    // 1000이다.
    const state = {
      ...spinWith(
        [{ x: 6, y: 4, hp: 14, bleed: { endTick: 100, nextTickTick: 20, points: 1 } }, { x: 6, y: 3 }],
        { rage: 0, targetId: 0 },
      ),
      tick: 19,
      nextPlayerAttackTick: 20,
    }
    const after = runTicks(state, 1)

    expect(after.monsters.map((m) => m.id)).toEqual([1])
    expect(after.monsters[0].hp).toBe(960)
  })

  test('H15: a player killed on the tick of a bleed tick does not bleed the monster', () => {
    // 몬스터가 틱 7에 때려 체력 10을 0으로 만든다(몬스터 공격이 먼저). 같은 틱의 출혈 틱은 나가지 않고,
    // 죽은 뒤에는 시간이 흘러도 아무 일도 없다(G11과 같은 규칙).
    const state = {
      ...spinWith(
        [{ x: 6, y: 4, nextAttackTick: 7, bleed: { endTick: 100, nextTickTick: 7, points: 1 } }],
        { rage: 0 },
      ),
      playerHp: 10,
    }
    const dead = runTicks(state, 7)

    expect(dead.defeated).toBe(true)
    expect(dead.monsters[0].hp).toBe(1000)
    expect(runTicks(dead, 30).monsters[0].hp).toBe(1000)
  })
})


// 시임 I: 전투 사건 기록(state.events). 화면이 "이번 틱에 누가 무엇으로 맞았나·죽었나"를 읽어 이펙트를
// 그리려는 것이다. 사건 모양은 WoW 전투 로그처럼 공통 칸(type, source, target, ability, amount)이고,
// 틱이 시작될 때만 비우며 seq는 전투 내내 올라간다(2026-11-26 J 결정).
//
// 대부분의 케이스는 seq를 떼고 비교한다(eventsOf). seq 규칙은 I2가 따로 본다.
const eventsOf = (state) =>
  state.events.map((event) => {
    const rest = { ...event }
    delete rest.seq
    return rest
  })
const castSwing = (state) => combatReducer(state, { type: 'useSkill', skill: 'brutalSwing' })

describe('combatReducer — combat events (seam I)', () => {
  test('I1: a new fight starts with no events and the sequence at 0', () => {
    const state = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }])

    expect(state.events).toEqual([])
    expect(state.nextEventSeq).toBe(0)
  })

  test('I2: a tick clears the last events, while seq keeps counting up and never restarts', () => {
    // 자동공격이 틱 1에 나가고 다음은 틱 21이다(20틱 간격).
    const state = { ...swingWith([{ x: 6, y: 4 }], { targetId: 0 }), nextPlayerAttackTick: 1 }

    const first = runTicks(state, 1)
    expect(first.events.map((e) => e.seq)).toEqual([0])
    expect(first.nextEventSeq).toBe(1)

    // 다음 틱에는 아무 일도 없어서 목록이 비지만, 번호는 그대로다.
    const quiet = runTicks(state, 2)
    expect(quiet.events).toEqual([])
    expect(quiet.nextEventSeq).toBe(1)

    // 두 번째 자동공격은 0이 아니라 1번이다.
    expect(runTicks(state, 21).events.map((e) => e.seq)).toEqual([1])
  })

  test('I3: an auto-attack records the damage left after armor', () => {
    // 방어력 250: 40 × (1 − 250 / 1250) = 32.
    const state = { ...swingWith([{ x: 6, y: 4, armor: 250 }], { targetId: 0 }), nextPlayerAttackTick: 1 }

    expect(eventsOf(runTicks(state, 1))).toEqual([
      { type: 'damage', source: 'player', target: 0, ability: 'autoAttack', amount: 32, crit: false },
    ])
  })

  test('I4: two monsters hitting on the same tick record one event each, in id order', () => {
    // 체력에서는 합쳐서 20이 빠지지만, 사건은 누가 때렸는지 알 수 있게 한 마리씩 나눈다.
    const state = swingWith([
      { x: 6, y: 4, nextAttackTick: 1 },
      { x: 6, y: 3, nextAttackTick: 1 },
    ])
    const after = runTicks(state, 1)

    expect(after.playerHp).toBe(1980)
    expect(eventsOf(after)).toEqual([
      { type: 'damage', source: 0, target: 'player', ability: 'autoAttack', amount: 10 },
      { type: 'damage', source: 1, target: 'player', ability: 'autoAttack', amount: 10 },
    ])
  })

  test('I5: a skill pressed between ticks records cast then damage, which stay until the next tick', () => {
    const cast = castFurious(swingWith([{ x: 6, y: 4 }], { targetId: 0 }))

    expect(cast.events).toEqual([
      { seq: 0, type: 'cast', source: 'player', ability: 'furiousThrust' },
      { seq: 1, type: 'damage', source: 'player', target: 0, ability: 'furiousThrust', amount: 50, crit: false },
    ])

    // 틱이 아닌 다른 입력(걷기 시작)으로는 비지 않는다. 화면이 그리기 전에 지워지면 안 되기 때문이다.
    const walked = combatReducer(cast, { type: 'moveStart', direction: 'up' })
    expect(walked.events).toEqual(cast.events)

    expect(runTicks(cast, 1).events).toEqual([])
  })

  test('I6: a Brutal Swing that hits no one records only the cast, and a skill that cannot go records nothing', () => {
    expect(eventsOf(castSwing(swingWith([])))).toEqual([
      { type: 'cast', source: 'player', ability: 'brutalSwing' },
    ])

    // 대상 없음, 사거리 밖, 분노 부족: 상태가 그대로라 사건도 없다.
    const noTarget = swingWith([{ x: 6, y: 4 }])
    expect(castFurious(noTarget)).toEqual(noTarget)
    const farAway = swingWith([{ x: 9, y: 4 }], { targetId: 0 })
    expect(castFurious(farAway)).toEqual(farAway)
    const noRage = spinWith([{ x: 6, y: 4 }], { rage: 0 })
    expect(castSpin(noRage)).toEqual(noRage)
  })

  test('I7: Brutal Swing and each Whirling Slash tick record one damage event per enemy hit', () => {
    expect(eventsOf(castSwing(swingWith([{ x: 6, y: 4 }, { x: 6, y: 5 }])))).toEqual([
      { type: 'cast', source: 'player', ability: 'brutalSwing' },
      { type: 'damage', source: 'player', target: 0, ability: 'brutalSwing', amount: 25, crit: false },
      { type: 'damage', source: 'player', target: 1, ability: 'brutalSwing', amount: 25, crit: false },
    ])

    // 1c 채널: 누를 때는 cast만, 틱 7에 범위 안의 두 명이 한 번씩 맞는다.
    const spin = castSpin(spinWith([{ x: 6, y: 4 }, { x: 4, y: 4 }], { rage: 10 }))
    expect(eventsOf(spin)).toEqual([{ type: 'cast', source: 'player', ability: 'whirlingSlash' }])
    expect(eventsOf(runTicks(spin, 7))).toEqual([
      { type: 'damage', source: 'player', target: 0, ability: 'whirlingSlash', amount: 100, crit: false },
      { type: 'damage', source: 'player', target: 1, ability: 'whirlingSlash', amount: 100, crit: false },
    ])
  })

  test('I8: a bleed tick records damage from the player with the ability bleed, ignoring armor', () => {
    // 방어력 250: 채널 틱(틱 7)은 80, 출혈 틱(틱 20)은 방어력을 무시해 14 그대로다.
    const cast = castBleed([{ x: 6, y: 4, armor: 250 }], 10)

    expect(eventsOf(runTicks(cast, 7))).toEqual([
      { type: 'damage', source: 'player', target: 0, ability: 'whirlingSlash', amount: 80, crit: false },
    ])
    expect(eventsOf(runTicks(cast, 20))).toEqual([
      { type: 'damage', source: 'player', target: 0, ability: 'bleed', amount: 14, crit: false },
    ])
  })

  test('I9: a kill records death right after the damage, whether by a hit or by a bleed', () => {
    // hp 30에 50이 들어가도 amount는 50이다(남은 hp를 넘는 초과 피해는 따로 적지 않는다).
    expect(eventsOf(castFurious(swingWith([{ x: 6, y: 4, hp: 30 }], { targetId: 0 })))).toEqual([
      { type: 'cast', source: 'player', ability: 'furiousThrust' },
      { type: 'damage', source: 'player', target: 0, ability: 'furiousThrust', amount: 50, crit: false },
      { type: 'death', target: 0 },
    ])

    // H10과 같은 배치: 채널 틱(7)에 hp 14가 되고 출혈 틱(20)에 죽는다. 1번도 범위 안이라 같은 틱에 출혈을 맞는다
    // (몬스터 순서대로: 0번의 피해와 죽음, 그다음 1번의 피해).
    const bled = castBleed([{ x: 6, y: 4, hp: 114 }, { x: 6, y: 3 }], 10)
    expect(eventsOf(runTicks(bled, 20))).toEqual([
      { type: 'damage', source: 'player', target: 0, ability: 'bleed', amount: 14, crit: false },
      { type: 'death', target: 0 },
      { type: 'damage', source: 'player', target: 1, ability: 'bleed', amount: 14, crit: false },
    ])
  })

  test('I11: a player killed by a monster records death after the damage', () => {
    const state = { ...swingWith([{ x: 6, y: 4, nextAttackTick: 1 }]), playerHp: 10 }
    const dead = runTicks(state, 1)

    expect(dead.defeated).toBe(true)
    expect(eventsOf(dead)).toEqual([
      { type: 'damage', source: 0, target: 'player', ability: 'autoAttack', amount: 10 },
      { type: 'death', target: 'player' },
    ])
  })

  test('I12: a skill remembered in the GCD records nothing when pressed, and cast and damage when it fires', () => {
    // Furious Thrust(틱 0, seq 0·1) 뒤 틱 8에 누른 두 번째는 GCD가 끝나는 틱 10에 나간다.
    const first = castFurious(swingWith([{ x: 6, y: 4 }], { targetId: 0 }))
    const queued = castFurious(runTicks(first, 8))
    expect(queued.events).toEqual([])

    expect(runTicks(queued, 2).events).toEqual([
      { seq: 2, type: 'cast', source: 'player', ability: 'furiousThrust' },
      { seq: 3, type: 'damage', source: 'player', target: 0, ability: 'furiousThrust', amount: 50, crit: false },
    ])
  })
})


// 던전 클리어. 규칙(2026-11-27 합의): 1단은 잡몹만 다 잡으면 클리어다(보스 없음). 마지막 몬스터가
// 죽는 순간 cleared가 켜지고, 그 뒤로는 defeated처럼 아무 일도 일어나지 않는다. 몬스터를 지우는
// 곳이 둘(damageMonster, bleedStep)이고 시점도 둘(틱, 키 입력)이라 경로마다 케이스를 하나씩 둔다.

describe('combatReducer — dungeon clear (seam J)', () => {
  test('J1: a new fight starts uncleared, even an empty corridor with no monsters', () => {
    const state = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }])
    expect(state.cleared).toBe(false)

    // 몬스터가 0마리여도 클리어가 아니다 — 이동 테스트가 빈 복도에서 돈다.
    expect(emptyCorridor().cleared).toBe(false)
  })

  test('J2: an auto-attack that kills the last monster clears the run; killing one of two does not', () => {
    // hp 40은 평타 한 방(40)이다.
    const last = runTicks(huntingOne(40, 9, 4), 1)
    expect(last.monsters).toHaveLength(0)
    expect(last.cleared).toBe(true)

    // 대상(hp 10)만 죽고 멀리 있는 한 마리는 남는다.
    const oneLeft = runTicks(huntWith([
      { x: 6, y: 4, hp: 10, aggro: true },
      { x: 9, y: 4, hp: 100, aggro: true },
    ]), 1)
    expect(oneLeft.monsters).toHaveLength(1)
    expect(oneLeft.cleared).toBe(false)
  })

  test('J3: a bleed tick that kills the last monster clears the run; killing one of two does not', () => {
    // 출혈 틱(5c 30)이 틱 1에 나가게 걸어 둔다. 대상이 없고 평타·몬스터 공격은 틱 1000으로 미뤄져서
    // 죽이는 것은 출혈뿐이다.
    const bleeding = { endTick: 60, nextTickTick: 1, points: 5 }

    const last = runTicks(swingWith([{ x: 6, y: 4, hp: 30, bleed: bleeding }]), 1)
    expect(last.monsters).toHaveLength(0)
    expect(last.cleared).toBe(true)

    const oneLeft = runTicks(swingWith([
      { x: 6, y: 4, hp: 30, bleed: bleeding },
      { x: 6, y: 3 },
    ]), 1)
    expect(oneLeft.monsters).toHaveLength(1)
    expect(oneLeft.cleared).toBe(false)
  })

  test('J4: a skill key that kills the last monster clears the run at once, with no tick', () => {
    // Furious Thrust 50, 방어력 0. 틱을 흘리지 않고 키만 누른다.
    const after = castFurious(skillReady(50))

    expect(after.tick).toBe(0)
    expect(after.monsters).toHaveLength(0)
    expect(after.cleared).toBe(true)
  })

  test('J5: once cleared, a tick, moving, selecting and a skill all return the same object', () => {
    const cleared = castFurious(skillReady(50))

    // 같은 객체를 그대로 돌려받아야 한다(아무 일도 일어나지 않았다는 뜻, D6과 같은 모양).
    expect(combatReducer(cleared, { type: 'tick' })).toBe(cleared)
    expect(combatReducer(cleared, { type: 'moveStart', direction: 'left' })).toBe(cleared)
    expect(combatReducer(cleared, { type: 'moveStop', direction: 'left' })).toBe(cleared)
    expect(combatReducer(cleared, { type: 'selectTarget', monsterId: 0 })).toBe(cleared)
    expect(castFurious(cleared)).toBe(cleared)
  })
})


// 전투 밖 회복. 규칙(2026-11-27 J 합의): 어그로 붙은 몬스터가 하나도 살아 있지 않으면 매 틱
// 최대 체력의 0.2%가 찬다(초당 2%, 2026-12-17 J: 1%가 너무 더뎌 상향 — 1%는 12-16에 5%에서 너프한 값). 최대 체력은 넘지 않는다.
// 한 틱 안에서는 어그로를 붙인 다음에 본다 — 새 팩에 들어선 그 틱에는 차지 않는다.
//
// 정답은 최대 체력 2000 × 2% ÷ 10틱 = 틱당 4에서 손으로 뽑았다.
describe('combatReducer — out-of-combat regen (seam K)', () => {
  // 1번 팩 한 마리는 x 10 근처에서 자고 있고 플레이어는 (0, 4)에서 시작한다 — 5칸 밖이라 깨지 않는다.
  function restingAt(hp) {
    const base = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }])
    return { ...base, playerHp: hp }
  }

  test('K1: with only sleeping monsters, health rises by 4 a tick (40 a second)', () => {
    const state = restingAt(1000)

    const oneTick = runTicks(state, 1)
    expect(oneTick.playerHp).toBe(1004)
    expect(oneTick.monsters[0].aggro).toBe(false)

    expect(runTicks(state, 10).playerHp).toBe(1040)
  })

  test('K2: while one aggroed monster is alive, health does not rise, even out of its reach', () => {
    // 10칸 떨어진 어그로 몬스터. 공격은 1000틱으로 미뤄 두었으니 체력이 바뀔 이유는 회복뿐이다.
    const state = { ...swingWith([{ x: 15, y: 4 }]), playerHp: 1000 }

    expect(runTicks(state, 1).playerHp).toBe(1000)
  })

  test('K3: health stops at the maximum', () => {
    expect(runTicks(restingAt(1999), 1).playerHp).toBe(2000)
    expect(runTicks(restingAt(2000), 1).playerHp).toBe(2000)
  })

  test('K4: on the tick a pack wakes up, health does not rise', () => {
    // 잠든 몬스터가 정확히 5칸(어그로 반경)에 있다. 이번 틱에 깨어난다.
    const state = { ...swingWith([{ x: 10, y: 4, aggro: false }]), playerHp: 1000 }

    const after = runTicks(state, 1)
    expect(after.monsters[0].aggro).toBe(true)
    expect(after.playerHp).toBe(1000)
  })

  test('K5: on the tick the last aggroed monster dies, health does not rise; it rises from the next tick', () => {
    // 대상(hp 40)은 평타 한 방에 죽는다. 25칸 밖의 잠든 몬스터가 남아 있어서 클리어가 아니다 —
    // 클리어면 리듀서가 멈춰서 "다음 틱"을 볼 수 없다.
    const state = {
      ...huntWith([
        { x: 6, y: 4, hp: 40, aggro: true, nextAttackTick: 1000 },
        { x: 30, y: 4, aggro: false },
      ]),
      playerHp: 1000,
    }

    const killTick = runTicks(state, 1)
    expect(killTick.monsters).toHaveLength(1)
    expect(killTick.cleared).toBe(false)
    expect(killTick.playerHp).toBe(1000)

    expect(runTicks(killTick, 1).playerHp).toBe(1004)
  })
})


// 쿨기 둘. 규칙(spec-note + 2026-11-27 J 합의): 5번 Market Price Rage는 플레이어가 주는 모든 피해 +20%,
// 15초 지속, 쿨 60초. 6번 Tilling은 쓴 자리 주변 1칸(9칸)에 균열을 고정하고, 그 안의 적이 받는 피해 +10%,
// 15초 지속, 쿨 30초. 둘 다 GCD를 쓰지 않고(채널 중에도 켜짐), 출혈 틱에도 틱이 나가는 순간 적용되며,
// 같이 켜지면 곱해진다(1.2 × 1.1 = 1.32). 배율은 방어력 계산과 같이 곱하고 반올림은 마지막에 한 번만 한다.
//
// 정답은 손으로 뽑았다: 80 × 1.2 = 96, 40 × 1.2 = 48, 50 × 1.2 = 60, 80 × 1.1 = 88, 40 × 1.1 = 44,
// 50 × 1.1 = 55, 80 × 1.32 = 105.6 → 106, 방어 250(× 0.8)이면 80 × 1.32 × 0.8 = 84.48 → 84.
const useMarketPrice = (state) => combatReducer(state, { type: 'useSkill', skill: 'marketPriceRage' })
const useTilling = (state) => combatReducer(state, { type: 'useSkill', skill: 'tilling' })

describe('combatReducer — cooldowns: Market Price Rage and Tilling (seam L)', () => {
  test('L1: a new fight starts with both cooldowns ready and neither effect on', () => {
    const state = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }])

    expect(state.marketPriceRage).toEqual({ endTick: 0, readyTick: 0 })
    expect(state.tilling).toEqual({ endTick: 0, readyTick: 0, x: 0, y: 0 })
  })

  test('L2: Market Price Rage lasts 150 ticks with a 600-tick cooldown, ignores the GCD and the channel, and is ignored on cooldown', () => {
    const after = useMarketPrice(skillReady())
    expect(after.marketPriceRage).toEqual({ endTick: 150, readyTick: 600 })
    expect(after.gcdReadyTick).toBe(0)

    // GCD가 돌고 있어도(1번 직후) 켜진다.
    const inGcd = castFurious(skillReady())
    expect(inGcd.gcdReadyTick).toBe(10)
    expect(useMarketPrice(inGcd).marketPriceRage.endTick).toBe(150)

    // 채널 중에도 켜지고 채널은 그대로 돈다.
    const spinning = castSpin(spinWith([{ x: 6, y: 4 }]))
    const buffedSpin = useMarketPrice(spinning)
    expect(buffedSpin.marketPriceRage.endTick).toBe(150)
    expect(buffedSpin.channel).toEqual(spinning.channel)

    // 쿨 중에는 같은 객체(아무 일도 없음). 600틱이 되면 다시 쓴다.
    expect(useMarketPrice({ ...after, tick: 599 })).toEqual({ ...after, tick: 599 })
    expect(useMarketPrice(after)).toBe(after)
    expect(useMarketPrice({ ...after, tick: 600 }).marketPriceRage).toEqual({ endTick: 750, readyTick: 1200 })
  })

  test('L3: while Market Price Rage is on, the auto-attack hits 48 and Furious Thrust 60; with 250 armor, 48', () => {
    const buffed = useMarketPrice(skillReady())
    expect(castFurious(buffed).monsters[0].hp).toBe(940)

    const swinging = { ...buffed, nextPlayerAttackTick: 0 }
    expect(runTicks(swinging, 1).monsters[0].hp).toBe(952)

    // 50 × 1.2 × 0.8 = 48
    const armored = { ...buffed, monsters: buffed.monsters.map((m) => ({ ...m, armor: 250 })) }
    expect(castFurious(armored).monsters[0].hp).toBe(952)
  })

  test('L4: a bleed tick while Market Price Rage is on deals 36; after it ends, the same bleed deals 30', () => {
    // 5c 출혈 한 틱 30 × 1.2 = 36.
    const buffed = useMarketPrice(swingWith([{ x: 6, y: 4, bleed: { endTick: 300, nextTickTick: 1, points: 5 } }]))
    expect(runTicks(buffed, 1).monsters[0].hp).toBe(964)

    // 버프는 틱 150에 끝났다. 거는 순간이 아니라 틱이 나가는 순간을 본다.
    const later = {
      ...buffed,
      tick: 159,
      monsters: buffed.monsters.map((m) => ({ ...m, bleed: { endTick: 300, nextTickTick: 160, points: 5 } })),
    }
    expect(runTicks(later, 1).monsters[0].hp).toBe(970)
  })

  test('L5: damage landing on the tick the buff ends is not boosted', () => {
    const buffed = useMarketPrice(skillReady())

    expect(castFurious({ ...buffed, tick: 149 }).monsters[0].hp).toBe(940)
    expect(castFurious({ ...buffed, tick: 150 }).monsters[0].hp).toBe(950)
  })

  test('L6: Tilling fixes a rift on the player\'s tile for 150 ticks with a 300-tick cooldown, without the GCD', () => {
    const after = useTilling(skillReady())
    expect(after.tilling).toEqual({ endTick: 150, readyTick: 300, x: 9, y: 4 })
    expect(after.gcdReadyTick).toBe(0)

    expect(useTilling(after)).toBe(after)
    const moved = { ...after, tick: 300, player: { x: 3, y: 2, facing: 'right' } }
    expect(useTilling(moved).tilling).toEqual({ endTick: 450, readyTick: 600, x: 3, y: 2 })
  })

  test('L7: only a monster inside the rift takes 10% more; the rift stays when the player walks off', () => {
    // 균열은 (9, 4) 주변 1칸. 몬스터는 (10, 4)라 안에 있다.
    const tilled = useTilling(skillReady())
    expect(castFurious(tilled).monsters[0].hp).toBe(945)

    // 플레이어가 (11, 4)로 옮겨도 균열은 그대로라 몬스터는 여전히 안이다.
    const walkedOff = { ...tilled, player: { x: 11, y: 4, facing: 'left' } }
    expect(castFurious(walkedOff).monsters[0].hp).toBe(945)

    // 몬스터가 (11, 4)로 나가면(균열 중심에서 2칸) 배율이 없다.
    const outside = {
      ...tilled,
      player: { x: 12, y: 4, facing: 'left' },
      monsters: tilled.monsters.map((m) => ({ ...m, x: 11, y: 4 })),
    }
    expect(castFurious(outside).monsters[0].hp).toBe(950)

    // 균열이 끝난 틱(150)부터는 같은 칸이어도 배율이 없다.
    expect(castFurious({ ...tilled, tick: 150 }).monsters[0].hp).toBe(950)
  })

  test('L8: Brutal Swing, a channel tick and a bleed tick each check the rift per monster', () => {
    // 플레이어 (5, 4)가 왼쪽을 본다. 균열은 (3, 3) 주변 1칸이라 A(4, 4)는 안, B(4, 5)는 밖이다.
    // 둘 다 Brutal Swing 범위(왼쪽 앞)와 채널 범위(1칸) 안이다. A가 대상이다.
    const rifted = (state) => ({ ...state, tilling: { endTick: 150, readyTick: 300, x: 3, y: 3 } })
    const layout = [{ x: 4, y: 4 }, { x: 4, y: 5 }]

    const swing = rifted(swingWith(layout, { facing: 'left', targetId: 0 }))
    const swung = combatReducer(swing, { type: 'useSkill', skill: 'brutalSwing' })
    expect(hpsOf(swung)).toEqual([972, 975])

    // 1c 채널: 틱 7에 한 번 돈다(A 110, B 100). 범위 안의 둘 다 출혈이고, 틱 20에 A는 14 × 1.1 = 15.4 → 15(반올림 한 번),
    // B는 14.
    const spin = castSpin(rifted(spinWith(layout, { facing: 'left', targetId: 0, rage: 10 })))
    expect(hpsOf(runTicks(spin, 7))).toEqual([890, 900])
    expect(hpsOf(runTicks(spin, 20))).toEqual([875, 886])
  })

  test('L9: with both on, the multipliers multiply: 66, or 53 through 250 armor, rounded once', () => {
    const both = useTilling(useMarketPrice(skillReady()))
    expect(castFurious(both).monsters[0].hp).toBe(934)

    // 66 × 0.8 = 52.8 → 53.
    const armored = { ...both, monsters: both.monsters.map((m) => ({ ...m, armor: 250 })) }
    expect(castFurious(armored).monsters[0].hp).toBe(947)

    // 반올림은 마지막에 한 번만이다. 공격력 11이면 55 × 1.32 = 72.6이고, 방어력 500에서 72.6 × 2/3 = 48.4 → 48.
    // 배율 뒤에 한 번 더 반올림하면 73 × 2/3 = 48.67 → 49가 된다.
    const once = { ...both, playerAttackPower: 11, monsters: both.monsters.map((m) => ({ ...m, armor: 500 })) }
    expect(castFurious(once).monsters[0].hp).toBe(952)
  })

  test('L10: each cooldown records a cast; one pressed on cooldown records nothing', () => {
    const mpr = useMarketPrice(skillReady())
    expect(mpr.events).toEqual([{ seq: 0, type: 'cast', source: 'player', ability: 'marketPriceRage' }])

    const tilled = useTilling(mpr)
    expect(tilled.events.at(-1)).toEqual({ seq: 1, type: 'cast', source: 'player', ability: 'tilling' })

    expect(useTilling(tilled).events).toHaveLength(2)
  })
})


// 겹침·통과·자동 회전·Tab(2026-11-30 합의). 몬스터끼리도 플레이어도 서로 막지 않고, Brutal Swing은
// 선택한 대상 쪽으로 돌면서 내 칸의 적도 맞힌다. 플레이어는 (5, 4)에 서고 시작 방향은 오른쪽이다.
// Brutal Swing의 피해는 방어력 0인 쥐 기준 25다.
describe('combatReducer — sharing tiles, auto-facing and Tab (seam M)', () => {
  test('M1: the player walks straight through a monster and out the other side', () => {
    // 몬스터 (6, 4). 오른쪽으로 두 걸음이면 (7, 4)이고, 몬스터는 플레이어와 거리 1이라 제자리다.
    const state = { ...swingWith([{ x: 6, y: 4 }]), heldDirections: ['right'] }

    const after = runTicks(state, 6)

    expect(after.player).toEqual({ x: 7, y: 4, facing: 'right' })
    expect(cellsOf(after)).toEqual(['6,4'])
  })

  test('M2: the corridor ends still block, and turn the player without spending the step', () => {
    const edge = { ...emptyCorridor(), player: { x: 0, y: 0, facing: 'right' } }

    const up = combatReducer(edge, { type: 'moveStart', direction: 'up' })

    expect(up.player).toEqual({ x: 0, y: 0, facing: 'up' })
    expect(up.nextMoveTick).toBe(0)

    // 세로 9칸이라 마지막 줄은 y = 8이다.
    const bottom = { ...edge, player: { x: 0, y: 8, facing: 'right' } }
    const down = combatReducer(bottom, { type: 'moveStart', direction: 'down' })
    expect(down.player).toEqual({ x: 0, y: 8, facing: 'down' })
  })

  test('M3: a monster on the player\'s tile can attack and be attacked', () => {
    // 같은 칸(거리 0). 몬스터는 틱 1에 때리고(10), 자동공격도 첫 틱에 나간다(40).
    const state = {
      ...swingWith([{ x: 5, y: 4, nextAttackTick: 0 }], { targetId: 0 }),
      nextPlayerAttackTick: 0,
    }

    const after = runTicks(state, 1)

    expect(after.playerHp).toBe(1990)
    expect(hpsOf(after)).toEqual([960])
  })

  test('M4: a whole pile is hit by the channel with no cap', () => {
    // 여섯 마리가 (6, 4) 한 칸에 겹친다. 1c 채널의 틱 하나(100)가 모두를 맞힌다.
    const pile = Array.from({ length: 6 }, () => ({ x: 6, y: 4 }))

    const after = runTicks(castSpin(spinWith(pile, { rage: 10 })), 7)

    expect(hpsOf(after)).toEqual([900, 900, 900, 900, 900, 900])
  })

  test('M5: Brutal Swing keeps its cap of five on a pile, target first, then the lower ids', () => {
    // 일곱 마리가 (6, 4) 한 칸에 겹쳐서 거리가 모두 같다. 대상 6번이 먼저, 나머지는 id 0~3.
    const pile = Array.from({ length: 7 }, () => ({ x: 6, y: 4 }))

    const after = castSwing(swingWith(pile, { targetId: 6 }))

    expect(hpsOf(after)).toEqual([975, 975, 975, 975, 1000, 1000, 975])
  })

  test('M6: Brutal Swing hits a monster on the player\'s own tile, whichever way the player faces', () => {
    for (const facing of ['up', 'down', 'left', 'right']) {
      expect(hpsOf(castSwing(swingWith([{ x: 5, y: 4 }], { facing })))).toEqual([975])
    }
  })

  test('M7: Brutal Swing turns to a target behind, above and below, and hits it', () => {
    // 바라보는 방향의 바로 뒤에 선 대상이라 범위 밖이고, 돌아야 맞는다.
    const cases = [
      { target: [4, 4], from: 'right', to: 'left' },
      { target: [6, 4], from: 'left', to: 'right' },
      { target: [5, 3], from: 'down', to: 'up' },
      { target: [5, 5], from: 'up', to: 'down' },
    ]
    for (const { target: [x, y], from, to } of cases) {
      const after = castSwing(swingWith([{ x, y }], { targetId: 0, facing: from }))
      expect(after.player).toEqual({ x: 5, y: 4, facing: to })
      expect(hpsOf(after)).toEqual([975])
    }
  })

  test('M8: the larger axis decides, and a tie goes sideways', () => {
    // (3, 3): 가로 2, 세로 1 → 왼쪽. (4, 6): 가로 1, 세로 2 → 아래. (4, 3): 1과 1 → 왼쪽.
    const facingAfter = (x, y) => castSwing(swingWith([{ x, y }], { targetId: 0 })).player.facing

    expect(facingAfter(3, 3)).toBe('left')
    expect(facingAfter(4, 6)).toBe('down')
    expect(facingAfter(4, 3)).toBe('left')
  })

  test('M9: a target already in the area, or on the player\'s tile, does not turn the player', () => {
    // 아래를 보는데 대상 (6, 5)는 아래 범위의 구석이다. 칸 차이만 보면 동률이라 오른쪽이지만 돌지 않는다.
    expect(castSwing(swingWith([{ x: 6, y: 5 }], { facing: 'down', targetId: 0 })).player.facing).toBe('down')
    expect(castSwing(swingWith([{ x: 5, y: 4 }], { facing: 'up', targetId: 0 })).player.facing).toBe('up')
    // 내 줄의 옆 칸도 범위 안이라 돌지 않는다. 돌면 앞쪽에 모인 몬스터를 놓친다.
    const beside = castSwing(swingWith([{ x: 5, y: 3 }, { x: 6, y: 4 }], { targetId: 0 }))
    expect(beside.player.facing).toBe('right')
    expect(hpsOf(beside)).toEqual([975, 975])
  })

  test('M10: with no target the swing keeps its direction, and other skills never turn the player', () => {
    const noTarget = castSwing(swingWith([{ x: 4, y: 4 }]))
    expect(noTarget.player.facing).toBe('right')
    expect(hpsOf(noTarget)).toEqual([1000])

    const furious = castFurious(swingWith([{ x: 4, y: 4 }], { targetId: 0 }))
    expect(furious.player.facing).toBe('right')
  })

  test('M11: Tab picks the nearest first, then the next nearest, then wraps; ties go to the lower id', () => {
    // 거리: 0번 3, 1번 1, 2번 2, 3번 2.
    const state = swingWith([{ x: 8, y: 4 }, { x: 6, y: 4 }, { x: 7, y: 5 }, { x: 5, y: 6 }])
    const tab = (s) => combatReducer(s, { type: 'cycleTarget' })

    const picked = []
    let next = state
    for (let i = 0; i < 5; i++) {
      next = tab(next)
      picked.push(next.targetId)
    }
    expect(picked).toEqual([1, 2, 3, 0, 1])
  })

  test('M12: Tab ignores aggro, reaches 8 tiles and no farther, and starts over from a far target', () => {
    const tab = (s) => combatReducer(s, { type: 'cycleTarget' })
    // 거리 8인 잠든 몬스터는 골라지고, 깨어나지 않는다.
    const asleep = tab(swingWith([{ x: 13, y: 4, aggro: false }]))
    expect(asleep.targetId).toBe(0)
    expect(asleep.monsters[0].aggro).toBe(false)

    // 거리 9뿐이면 아무 일도 없다(같은 객체).
    const far = swingWith([{ x: 14, y: 4 }])
    expect(tab(far)).toBe(far)

    // 지금 대상(0번)이 거리 9 밖이면 처음부터, 즉 가장 가까운 몬스터를 고른다.
    expect(tab(swingWith([{ x: 14, y: 4 }, { x: 8, y: 4 }, { x: 6, y: 4 }], { targetId: 0 })).targetId).toBe(2)
  })

  test('M13: a chaser on an exact diagonal steps sideways first', () => {
    // 플레이어 (5, 4), 몬스터 (8, 7): 가로 3, 세로 3. 추격 박자(틱 4)에 가로로 한 칸.
    const after = runTicks(swingWith([{ x: 8, y: 7 }]), 4)

    expect(cellsOf(after)).toEqual(['7,7'])
  })
})


// 겹친 몬스터가 옆 칸으로 비켜서는 규칙(2026-11-30 합의). 플레이어 (5, 4)의 좌우에 겹친 몬스터가 추격 박자(4틱)마다
// 두 마리 이상 적은 위아래 칸으로 한 칸 간다. 거리 1을 벗어나지 않는다.
describe('combatReducer — spreading out (seam N)', () => {
  const pileAt = (n, x, y, extra = {}) =>
    swingWith(Array.from({ length: n }, () => ({ x, y, ...extra })))

  test('N1: a pile beside the player thins out to at most two of four, keeping range 1', () => {
    const after = runTicks(pileAt(4, 6, 4), 4)

    // 네 마리 → 위로 하나(id 0), 아래로 하나(id 1), 나머지 둘은 제자리(위아래와 한 마리 차이).
    expect(cellsOf(after)).toEqual(['6,3', '6,5', '6,4', '6,4'])
    for (const m of after.monsters) expect(distance(m, after.player)).toBe(1)
  })

  test('N2: a difference of one does not move anyone, so a settled pile stays still', () => {
    const settled = runTicks(pileAt(4, 6, 4), 4)
    expect(cellsOf(runTicks(settled, 50))).toEqual(cellsOf(settled))

    // 위 칸에 한 마리, 가운데 두 마리: 아래 칸은 비었지만 위는 한 마리 차이라 안 간다. 아래로는 간다.
    const state = swingWith([{ x: 6, y: 3 }, { x: 6, y: 4 }, { x: 6, y: 4 }])
    expect(cellsOf(runTicks(state, 4))).toEqual(['6,3', '6,5', '6,4'])
  })

  test('N3: moves happen only on the chase beat, one tile at a time', () => {
    const state = pileAt(4, 6, 4)
    expect(cellsOf(runTicks(state, 3))).toEqual(['6,4', '6,4', '6,4', '6,4'])
  })

  test('N4: a pile on the left or on a corner spreads along the same side only', () => {
    expect(cellsOf(runTicks(pileAt(4, 4, 4), 4))).toEqual(['4,3', '4,5', '4,4', '4,4'])

    // 구석 (6, 5): 같은 줄의 (6, 4)로만 간다. (5, 5)로는 새지 않는다.
    expect(cellsOf(runTicks(pileAt(2, 6, 5), 4))).toEqual(['6,4', '6,5'])
  })

  test('N5: a pile straight above, straight below, or on the player\'s tile stays put', () => {
    for (const [x, y] of [[5, 3], [5, 5], [5, 4]]) {
      expect(new Set(cellsOf(runTicks(pileAt(5, x, y), 20)))).toEqual(new Set([`${x},${y}`]))
    }
  })

  test('N6: a pile in range 1 at the corridor edge never leaves the corridor', () => {
    const top = pileAt(4, 6, 0)
    const after = runTicks({ ...top, player: { x: 5, y: 0, facing: 'right' } }, 20)

    for (const m of after.monsters) expect(m.y).toBeGreaterThanOrEqual(0)
    expect(cellsOf(after).filter((c) => c === '6,1')).toHaveLength(2)
  })

  test('N7: monsters farther than one tile do not spread', () => {
    // 거리 3에서 겹쳐 쫓아오는 둘: 틱 4에 거리 2, 틱 8에 거리 1이 되고 그 박자에 비켜선다.
    const chasing = pileAt(2, 8, 4)
    expect(cellsOf(runTicks(chasing, 4))).toEqual(['7,4', '7,4'])
    expect(new Set(cellsOf(runTicks(chasing, 8))).size).toBe(2)
  })

  test('N8: spreading keeps every monster of a side pile inside Brutal Swing', () => {
    const after = castSwing({ ...runTicks(pileAt(5, 6, 4), 8), targetId: 0, gcdReadyTick: 0 })
    expect(hpsOf(after)).toEqual([975, 975, 975, 975, 975])
  })

  test('N9: the more crowded neighbor loses — each step goes to the emptier side', () => {
    // 위에 두 마리, 아래에 한 마리, 가운데 네 마리. 가운데의 첫 마리(id 3)는 아래로 간다.
    const state = swingWith([
      { x: 6, y: 3 }, { x: 6, y: 3 }, { x: 6, y: 5 },
      { x: 6, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 4 },
    ])
    expect(cellsOf(runTicks(state, 4))[3]).toBe('6,5')
  })
})


// 울타리 문. 런이 시작되기 전에는 입구 세 칸(x 0~2) 안에서 걷기만 된다. 몬스터 1번 팩은 x = 10에 선다.
function closedGate(packs = [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }]) {
  return createInitialState(MONSTERS, packs, false)
}

describe('combatReducer — the gate before a run starts (seam O)', () => {
  test('O1: pushing against the closed gate only turns the body', () => {
    const state = { ...closedGate(), player: { x: 2, y: 4, facing: 'down' } }
    expect(combatReducer(state, { type: 'moveStart', direction: 'right' }).player).toEqual({
      x: 2, y: 4, facing: 'right',
    })
  })

  test('O2: behind the closed gate the player walks the three columns and every row', () => {
    const right = runTicks(combatReducer(closedGate(), { type: 'moveStart', direction: 'right' }), 40)
    expect(right.player).toEqual({ x: 2, y: 4, facing: 'right' })
    // 키를 떼면 문 뒤에서도 멈춘다.
    const released = combatReducer(right, { type: 'moveStop', direction: 'right' })
    expect(released.heldDirections).toEqual([])

    const up = runTicks(combatReducer(closedGate(), { type: 'moveStart', direction: 'up' }), 40)
    expect(up.player).toEqual({ x: 0, y: 0, facing: 'up' })

    const down = runTicks(combatReducer(closedGate(), { type: 'moveStart', direction: 'down' }), 40)
    expect(down.player).toEqual({ x: 0, y: 8, facing: 'down' })
  })

  test('O3: skills do nothing behind the closed gate, cooldowns included', () => {
    // 분노 50과 대상을 직접 넣어, 문이 아니면 여섯 스킬이 모두 나갈 상황을 만든다.
    const state = {
      ...closedGate(), rage: 50, targetId: 0, player: { x: 2, y: 4, facing: 'right' },
      monsters: closedGate().monsters.map((m) => ({ ...m, x: 3 })),
    }
    const skills = [
      'furiousThrust', 'brutalSwing', 'overheadSlam', 'whirlingSlash', 'marketPriceRage', 'tilling',
    ]
    for (const skill of skills) expect(combatReducer(state, { type: 'useSkill', skill })).toBe(state)
  })

  test('O4: no target can be picked behind the closed gate, by click or by Tab', () => {
    // 문이 아니면 Tab으로 잡힐 만큼 가까이 세운다.
    const state = { ...closedGate(), monsters: closedGate().monsters.map((m) => ({ ...m, x: 3 })) }
    expect(combatReducer({ ...state, gateOpen: true }, { type: 'cycleTarget' }).targetId).toBe(0)
    expect(combatReducer(state, { type: 'selectTarget', monsterId: 0 })).toBe(state)
    expect(combatReducer(state, { type: 'cycleTarget' })).toBe(state)
  })

  test('O5: after openGate the player walks past it and skills go off', () => {
    const open = combatReducer(
      { ...closedGate(), player: { x: 2, y: 4, facing: 'right' } },
      { type: 'openGate' },
    )
    expect(combatReducer(open, { type: 'moveStart', direction: 'right' }).player.x).toBe(3)
    // 30초 쿨이 돌기 시작하면 켜진 것이다.
    const raged = combatReducer(open, { type: 'useSkill', skill: 'marketPriceRage' })
    expect(raged.marketPriceRage.readyTick).toBeGreaterThan(0)
    expect(combatReducer(open, { type: 'selectTarget', monsterId: 0 }).targetId).toBe(0)
  })

  test('O6: openGate keeps the spot, and a direction still held walks on the next tick', () => {
    const waiting = runTicks(combatReducer(closedGate(), { type: 'moveStart', direction: 'right' }), 40)
    const open = combatReducer(waiting, { type: 'openGate' })
    expect(open.player).toEqual({ x: 2, y: 4, facing: 'right' })
    expect(runTicks(open, 1).player.x).toBe(3)
  })

  test('O7: waiting a minute at the closed gate pulls nothing and costs no health', () => {
    const state = runTicks({ ...closedGate(), player: { x: 2, y: 4, facing: 'right' } }, 600)
    expect(state.monsters.every((m) => !m.aggro)).toBe(true)
    expect(state.playerHp).toBe(state.playerMaxHp)
  })
})


// 보스 Rootmaw. 마지막 몬스터가 죽은 자리에 서고, 보스를 죽여야 클리어다. 3×3칸이라 중심에서 2칸이 바로 옆이다.
//
// 방어력 250은 피해를 20% 줄인다. 등장하는 틱을 0으로 두고 센 시각이다: 첫 예고 60, 돌진 80, 다음 예고 160.
const WITH_BOSS = [
  ...MONSTERS,
  { monsterTemplateId: 9, isBoss: true, hp: 2400, armor: 250, autoAttack: 20, autoAttackSeconds: 2 },
]

// 마지막 몬스터(쥐 한 마리)가 (x, y)에 서 있고, 플레이어가 바로 왼쪽 칸에서 한 방이면 죽이는 상태.
function beforeLastKill(x, y, templates = WITH_BOSS) {
  const base = createInitialState(templates, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }])
  return {
    ...base,
    player: { x: x - 1, y, facing: 'right' },
    targetId: 0,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m) => ({ ...m, x, y, hp: 10, aggro: true, nextAttackTick: 1000 })),
  }
}

const lastKill = (x, y) => castFurious(beforeLastKill(x, y))

// 보스가 (x, y)에, 플레이어가 player에 선 상태. 평타는 양쪽 다 틱 1000으로 미뤄 두고 대상은 없다.
function bossAt(x, y, player, overrides = {}) {
  const spawned = lastKill(20, 4)
  return {
    ...spawned,
    targetId: null,
    rage: 0,
    gcdReadyTick: 0,
    player: { facing: 'right', ...player },
    monsters: spawned.monsters.map((m) => ({ ...m, x, y, nextAttackTick: 1000, ...overrides })),
  }
}

const movePlayerTo = (state, x, y) => ({ ...state, player: { ...state.player, x, y } })

// 예고가 시작된 직후(틱 61)에 플레이어를 옮기고, 돌진이 나가는 틱 80까지 흘린 상태.
function dodgedTo(x, y) {
  const windingUp = runTicks(bossAt(20, 4, { x: 22, y: 4 }), 61)
  return runTicks(movePlayerTo(windingUp, x, y), 19)
}

describe('combatReducer — the boss appears (seam P)', () => {
  test('S1: the last kill puts the boss on that spot and does not clear the run', () => {
    const state = lastKill(30, 4)
    expect(state.monsters).toHaveLength(1)
    expect(state.monsters[0]).toMatchObject({ monsterTemplateId: 9, x: 30, y: 4, hp: 2400, aggro: true })
    expect(state.cleared).toBe(false)
    // 22마리의 id와 겹치지 않고, 대상이 죽었으니 보스가 새 대상이다.
    expect(state.monsters[0].id).toBe(1)
    expect(state.targetId).toBe(1)
  })

  test('S2: a bleed that kills the last monster brings the boss too', () => {
    const base = beforeLastKill(30, 4)
    const bleeding = {
      ...base,
      monsters: base.monsters.map((m) => ({ ...m, bleed: { endTick: 60, nextTickTick: 1, points: 5 } })),
    }
    const state = runTicks(bleeding, 1)
    expect(state.monsters).toHaveLength(1)
    expect(state.monsters[0]).toMatchObject({ monsterTemplateId: 9, x: 30, y: 4 })
    expect(state.cleared).toBe(false)
  })

  test('S3: a kill against a wall pulls the boss inside the corridor', () => {
    expect(lastKill(30, 0).monsters[0]).toMatchObject({ x: 30, y: 1 })
    expect(lastKill(30, 8).monsters[0]).toMatchObject({ x: 30, y: 7 })
    expect(lastKill(89, 8).monsters[0]).toMatchObject({ x: 88, y: 7 })
  })

  test('S4: killing the boss clears the run, and templates without a boss clear as before', () => {
    const weak = bossAt(20, 4, { x: 22, y: 4 }, { hp: 10 })
    const state = castFurious({ ...weak, targetId: weak.monsters[0].id })
    expect(state.monsters).toHaveLength(0)
    expect(state.cleared).toBe(true)

    const bossless = castFurious(beforeLastKill(30, 4, MONSTERS))
    expect(bossless.monsters).toHaveLength(0)
    expect(bossless.cleared).toBe(true)
  })

  test('S5: the boss stays away while any other monster lives', () => {
    const base = createInitialState(WITH_BOSS, [{ packNumber: 1, monsterTemplateId: 1, amount: 2 }])
    const state = castFurious({
      ...base,
      player: { x: 9, y: 4, facing: 'right' },
      targetId: 0,
      monsters: base.monsters.map((m, i) => (i === 0 ? { ...m, hp: 10 } : m)),
    })
    expect(state.monsters.map((m) => m.monsterTemplateId)).toEqual([1])
    expect(state.cleared).toBe(false)
  })

  test('S6: no resting from the tick it appears, and its first swing is two seconds later', () => {
    const state = { ...lastKill(20, 4), playerHp: 500 }
    expect(runTicks(state, 19).playerHp).toBe(500)
    expect(runTicks(state, 20).playerHp).toBe(480)
  })
})

describe('combatReducer — the boss is three tiles wide (seam P)', () => {
  test('R1: two tiles from the centre is melee range, three is not, and it stops at two', () => {
    const swinging = { nextAttackTick: 0 }
    expect(runTicks(bossAt(20, 4, { x: 22, y: 4 }, swinging), 1).playerHp).toBe(1980)
    expect(runTicks(bossAt(20, 4, { x: 23, y: 4 }, swinging), 1).playerHp).toBe(2000)

    const hit = (player) => {
      const state = bossAt(20, 4, player)
      return castFurious({ ...state, targetId: state.monsters[0].id }).monsters[0].hp
    }
    expect(hit({ x: 22, y: 4 })).toBe(2360)
    expect(hit({ x: 23, y: 4 })).toBe(2400)

    expect(runTicks(bossAt(20, 4, { x: 24, y: 4 }), 40).monsters[0]).toMatchObject({ x: 22, y: 4 })
  })

  test('R2: area skills reach its edge tiles, once each', () => {
    // 앞 한 줄(x 6)에 보스의 왼쪽 가장자리가 걸리면 맞고, 한 칸 더 멀면 안 맞는다.
    const swing = (x) => castSwing(bossAt(x, 4, { x: 5, y: 4 }))
    expect(swing(7).monsters[0].hp).toBe(2380)
    expect(swing(7).rage).toBe(5)
    expect(swing(8).monsters[0].hp).toBe(2400)

    // 가장자리가 이미 범위 안이면 대상 쪽으로 돌지 않는다.
    const facingUp = bossAt(7, 3, { x: 5, y: 4, facing: 'up' })
    expect(castSwing({ ...facingUp, targetId: facingUp.monsters[0].id }).player.facing).toBe('up')

    // 균열(x 4~6)에 가장자리만 걸쳐도 받는 피해가 10% 는다: 50 × 1.1 × 0.8 = 44.
    const rift = useTilling(bossAt(7, 4, { x: 5, y: 4 }))
    expect(castFurious({ ...rift, targetId: rift.monsters[0].id }).monsters[0].hp).toBe(2356)

    // 회전베기 한 틱: 100 × 0.8 = 80.
    const spin = castSpin({ ...bossAt(7, 4, { x: 5, y: 4 }), rage: 10 })
    expect(runTicks(spin, 7).monsters[0].hp).toBe(2320)
  })
})

describe('combatReducer — the charge (seam P)', () => {
  test('C1: the first wind-up comes after six seconds, the next ten seconds later', () => {
    const start = bossAt(20, 4, { x: 22, y: 4 })
    expect(runTicks(start, 59).monsters[0].charge).toBe(null)
    expect(runTicks(start, 60).monsters[0].charge).toEqual({ direction: 'right', releaseTick: 80 })
    expect(runTicks(start, 80).monsters[0].charge).toBe(null)
    expect(runTicks(start, 159).monsters[0].charge).toBe(null)
    expect(runTicks(start, 160).monsters[0].charge).toMatchObject({ releaseTick: 180 })
  })

  test('C2: it neither walks nor swings while winding up', () => {
    // 4틱에 한 칸이라 틱 60까지 열다섯 칸을 쫓아왔다.
    const far = bossAt(20, 4, { x: 60, y: 4 })
    expect(runTicks(far, 60).monsters[0].x).toBe(35)
    expect(runTicks(far, 79).monsters[0].x).toBe(35)

    const near = bossAt(20, 4, { x: 22, y: 4 }, { nextAttackTick: 61 })
    expect(runTicks(near, 79).playerHp).toBe(2000)

    // 평타 차례와 준비 시작이 같은 틱이면 준비가 먼저다.
    const sameTick = bossAt(20, 4, { x: 22, y: 4 }, { nextAttackTick: 60 })
    expect(runTicks(sameTick, 79).playerHp).toBe(2000)
  })

  test('C3: the direction is fixed when the wind-up starts, across or down', () => {
    const across = runTicks(bossAt(20, 4, { x: 22, y: 4 }), 61)
    expect(runTicks(movePlayerTo(across, 20, 0), 19).monsters[0]).toMatchObject({ x: 28, y: 4 })

    const down = bossAt(20, 3, { x: 20, y: 5 })
    expect(runTicks(down, 60).monsters[0].charge.direction).toBe('down')
    expect(runTicks(down, 80).monsters[0]).toMatchObject({ x: 20, y: 7 })

    const left = bossAt(20, 4, { x: 18, y: 4 })
    expect(runTicks(left, 60).monsters[0].charge.direction).toBe('left')
    const up = bossAt(20, 5, { x: 20, y: 3 })
    expect(runTicks(up, 60).monsters[0].charge.direction).toBe('up')
  })

  test('C4: it hits for 300 once inside the lane and misses two tiles to the side', () => {
    expect(dodgedTo(22, 4).playerHp).toBe(1700)
    expect(runTicks(dodgedTo(22, 4), 10).playerHp).toBe(1700)
    expect(dodgedTo(22, 5).playerHp).toBe(1700)
    expect(dodgedTo(22, 6).playerHp).toBe(2000)
    // 앞 가장자리(x 21)에서 여덟 칸이 끝이다.
    expect(dodgedTo(29, 4).playerHp).toBe(1700)
    expect(dodgedTo(30, 4).playerHp).toBe(2000)

    // 맞아 죽으면 진다.
    const windingUp = runTicks(bossAt(20, 4, { x: 22, y: 4 }), 61)
    expect(runTicks({ ...windingUp, playerHp: 300 }, 19)).toMatchObject({ playerHp: 0, defeated: true })

    // 내려선 자리가 평타 거리이고 평타 차례여도, 이미 죽은 플레이어를 또 때려 두 번 죽이지 않는다.
    const overdue = runTicks(bossAt(20, 4, { x: 22, y: 4 }, { nextAttackTick: 61 }), 61)
    const dead = runTicks({ ...movePlayerTo(overdue, 29, 4), playerHp: 300 }, 19)
    expect(dead.events.filter((e) => e.type === 'death' && e.target === 'player')).toHaveLength(1)
  })

  test('C5: it ends eight tiles on, or at the end of the corridor', () => {
    const chargedFrom = (x, playerX) => runTicks(bossAt(x, 4, { x: playerX, y: 4 }), 80).monsters[0].x
    expect(chargedFrom(20, 22)).toBe(28)
    expect(chargedFrom(84, 86)).toBe(88)
    expect(chargedFrom(4, 2)).toBe(1)
  })

  test('C6: walking through it to its back is safe', () => {
    expect(dodgedTo(19, 4).playerHp).toBe(2000)
    expect(dodgedTo(20, 4).playerHp).toBe(1700)
  })

  test('C7: killing it during the wind-up stops the charge', () => {
    const windingUp = runTicks(bossAt(20, 4, { x: 22, y: 4 }, { hp: 10 }), 61)
    const killed = castFurious({ ...windingUp, targetId: windingUp.monsters[0].id })
    const later = runTicks(killed, 30)
    expect(later).toMatchObject({ cleared: true, playerHp: 2000 })
  })

  test('C8: a channel does not root the player, so the charge can be walked out of', () => {
    const windingUp = { ...runTicks(bossAt(20, 4, { x: 22, y: 4 }), 61), rage: 50 }
    const walking = combatReducer(castSpin(windingUp), { type: 'moveStart', direction: 'up' })
    const released = runTicks(walking, 19)
    expect(released.channel).not.toBe(null)
    expect(released.monsters[0].x).toBe(28)
    expect(released.playerHp).toBe(2000)
  })
})


// 장비 능력치가 전투에 들어가는 길(2026-12-03, docs/test-plan.md Q절). 피해 숫자는 계수 × 공격력에서 손으로
// 뽑았다: 자동공격 4, Furious Thrust 8, Brutal Swing 4, Overhead Slam 20 × n^0.6, 회전 9, 출혈 5. 몬스터는
// 방어력 0인 1번(쥐)이라 방어력 감소가 끼지 않는다.
const withAttackPower = (state, attackPower) => ({ ...state, playerAttackPower: attackPower })

describe('gear stats in combat (Q)', () => {
  test('GS4: the stats passed in set full health, attack power, armor and crit', () => {
    const state = createInitialState([], [], true, 1, { attackPower: 20, maxHp: 4000, armor: 224, crit: 63 })

    expect(state).toMatchObject({
      playerHp: 4000, playerMaxHp: 4000, playerAttackPower: 20, playerArmor: 224, playerCrit: 63,
    })
  })

  test('GS5: doubling attack power doubles every source of player damage', () => {
    // 자동공격 4 × 20 = 80. 대상이 곁에 있고 공격 시각이 지금이라 첫 틱에 나간다.
    const auto = { ...withAttackPower(huntingOne(1000, 9, 4), 20), nextPlayerAttackTick: 0 }
    expect(runTicks(auto, 1).monsters[0].hp).toBe(920)

    // Furious Thrust 5 × 20 = 100.
    expect(castFurious(withAttackPower(skillReady(), 20)).monsters[0].hp).toBe(900)

    // Overhead Slam 1c: 14 × 1 × 20 = 280.
    const slam = { ...withAttackPower(skillReady(), 20), rage: 10 }
    expect(combatReducer(slam, { type: 'useSkill', skill: 'overheadSlam' }).monsters[0].hp).toBe(720)

    // Brutal Swing 2.5 × 20 = 50, 앞 칸의 한 명.
    expect(castSwing(withAttackPower(swingWith([{ x: 6, y: 4 }]), 20)).monsters[0].hp).toBe(950)

    // 회전 1c: 틱 7에 10 × 20 = 200.
    const spin = castSpin(withAttackPower(spinWith([{ x: 6, y: 4 }], { rage: 10 }), 20))
    expect(runTicks(spin, 7).monsters[0].hp).toBe(800)

    // 출혈: 회전 200(틱 7) 뒤 틱 20에 (1 + 0.4) × 20 = 28.
    const bleed = castSpin(withAttackPower(spinWith([{ x: 6, y: 4 }], { rage: 10, targetId: 0 }), 20))
    expect(runTicks(bleed, 20).monsters[0].hp).toBe(772)
  })

  test('GS6: player armor cuts each monster hit — 1000 halves 20 to 10, 112 turns 20 into 18', () => {
    // 엘리트(한 방 20)를 곁에 세운다. 첫 틱에 한 대 맞는다.
    const base = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 2, amount: 1 }])
    const adjacent = (armor) => ({
      ...base,
      playerArmor: armor,
      player: { x: 5, y: 4, facing: 'right' },
      monsters: [{ ...base.monsters[0], x: 6, y: 4, aggro: true }],
    })

    // 1000 / (1000 + 1000) = 50%.
    expect(runTicks(adjacent(1000), 1).playerHp).toBe(1990)

    // 112 / 1112 ≈ 10.07% → 20 × 0.8993 = 17.99 → 18. 사건에 적는 피해도 줄어든 값이다.
    const hit = runTicks(adjacent(112), 1)
    expect(hit.playerHp).toBe(1982)
    expect(hit.events.find((e) => e.type === 'damage' && e.target === 'player').amount).toBe(18)
  })

  test('GS7: the tooltip numbers follow attack power — Furious Thrust shows 100 at 20', () => {
    expect(skillNumbers(20).furiousThrust.damage).toBe(100)
    // 휩쓸기는 계수가 2.5라 공격력 11이면 27.5다. 실제 피해처럼 반올림해 28로 보여 준다.
    expect(skillNumbers(11).brutalSwing.damage).toBe(28)
  })
})


// 치명타(2026-12-03, docs/test-plan.md R절). 확률이 1을 넘게 crit을 아주 크게 주면 언제나 치명타라서, 시드를 바꿔 가며
// 우연을 기다리지 않고 "치명타일 때"를 고정해 본다. 피해 정답은 GS5와 같은 공격력 10 기준 숫자의 두 배다.
const alwaysCrit = (state) => ({ ...state, playerCrit: 1e9, rngState: 1 })

// n틱 동안 플레이어가 준 피해 사건을 모은다. 사건은 틱마다 비워져서 runTicks의 마지막 상태만으로는 못 본다.
// 이미 본 일련번호는 건너뛴다 — 런이 끝나면 전투가 멈춰 마지막 사건이 비워지지 않고 남기 때문이다(화면과 같은 방식).
function playerHitsOver(state, n) {
  const hits = []
  let next = state
  let lastSeq = -1
  for (let i = 0; i < n; i++) {
    next = combatReducer(next, { type: 'tick' })
    for (const e of next.events) {
      if (e.seq <= lastSeq) continue
      lastSeq = e.seq
      if (e.type === 'damage' && e.source === 'player') hits.push(e)
    }
  }
  return hits
}

describe('critical strikes (R)', () => {
  test('CR1: the same seed gives the same hits, and at 55% auto-attacks and bleed ticks both mix crits and plain hits', () => {
    // crit 1000 → 5% + 50% = 55%. 400틱이면 자동공격 20번이다.
    const fight = (seed) =>
      playerHitsOver({ ...huntingOne(1000000, 9, 4), nextPlayerAttackTick: 0, playerCrit: 1000, rngState: seed }, 400)

    const first = fight(12345)
    expect(fight(12345)).toEqual(first)
    expect(first.some((e) => e.crit)).toBe(true)
    expect(first.some((e) => !e.crit)).toBe(true)

    // 출혈 틱도 주사위를 한 칸씩 넘긴다. 5c 출혈은 4초 + 10초 = 14초라 틱 20·40·…·140의 일곱 번이고, 회전이
    // 끝난 틱 35 뒤의 다섯 번은 출혈 혼자 굴린다. 넘기지 않으면 그 다섯 번이 같은 난수를 되풀이한다.
    const spin = castSpin({
      ...spinWith([{ x: 6, y: 4, hp: 100000 }], { rage: 50, targetId: 0 }), playerCrit: 1000, rngState: 12345,
    })
    const bleeds = playerHitsOver(spin, 200).filter((e) => e.ability === 'bleed')
    expect(bleeds).toHaveLength(7)
    expect(bleeds.some((e) => e.crit)).toBe(true)
    expect(bleeds.some((e) => !e.crit)).toBe(true)
  })

  test('CR2: a crit deals double damage and the event says crit', () => {
    // Furious Thrust 50 × 2 = 100.
    const after = castFurious(alwaysCrit(skillReady()))

    expect(after.monsters[0].hp).toBe(900)
    expect(eventsOf(after).at(-1)).toEqual(
      { type: 'damage', source: 'player', target: 0, ability: 'furiousThrust', amount: 100, crit: true },
    )
  })

  test('CR3: without a seed nothing crits, even at a chance above 100%', () => {
    const after = castFurious({ ...skillReady(), playerCrit: 1e9 })

    expect(after.monsters[0].hp).toBe(950)
    expect(eventsOf(after).at(-1).crit).toBe(false)
  })

  test('CR4: every bleed tick rolls its own crit', () => {
    // 회전 1c(틱 7에 100 × 2 = 200) 뒤에 걸린 출혈의 첫 틱(틱 20)은 14 × 2 = 28. 1c 출혈은 4초 + 2초 = 6초, 2초마다
    // 한 번이라 틱 20·40·60의 세 번이다.
    const spin = castSpin(alwaysCrit(spinWith([{ x: 6, y: 4 }], { rage: 10, targetId: 0 })))
    const firstTick = runTicks(spin, 20)
    expect(eventsOf(firstTick).at(-1)).toMatchObject({ ability: 'bleed', amount: 28, crit: true })

    // 첫 틱 뒤에 치명타를 끄면(시드 없음) 남은 두 틱은 14다. 걸 때 한 번 굴려 모든 틱에 들고 가는 구현이었다면
    // 이미 걸린 출혈은 계속 28이었을 것이다 — 이 줄이 "틱마다"를 확인한다.
    const rest = playerHitsOver({ ...firstTick, rngState: null }, 60).filter((e) => e.ability === 'bleed')
    expect(rest.map((e) => [e.amount, e.crit])).toEqual([[14, false], [14, false]])
  })

  test('FD7: the flat crit bonus from food is added to the chance in combat', () => {
    // 수치 0의 기본 확률은 5%다. 95%p를 더하면 100%라 어떤 시드로도 치명타다 — 더하지 않으면 5%라 거의 안 뜬다.
    const stats = { attackPower: 10, maxHp: 2000, armor: 0, crit: 0, critBonus: 0.95 }
    const base = createInitialState(MONSTERS, [], true, 1, stats, 1)
    const state = { ...skillReady(), playerCrit: base.playerCrit, playerCritBonus: base.playerCritBonus, rngState: 1 }

    expect(eventsOf(castFurious(state)).at(-1).crit).toBe(true)
  })

  test('CR5: monster hits never crit', () => {
    // GS6과 같은 엘리트(한 방 20)가 곁에 있다. 플레이어 쪽이 언제나 치명타여도 받는 피해는 20 그대로다.
    const base = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 2, amount: 1 }])
    const state = alwaysCrit({
      ...base,
      player: { x: 5, y: 4, facing: 'right' },
      monsters: [{ ...base.monsters[0], x: 6, y: 4, aggro: true }],
    })
    const hit = runTicks(state, 1)

    expect(hit.playerHp).toBe(1980)
    expect(hit.events.find((e) => e.target === 'player')).not.toHaveProperty('crit')
  })

  test('CR6: crit chance is 5% plus crit / (crit + 1000)', () => {
    expect(critChance(0)).toBeCloseTo(0.05)
    expect(critChance(1000)).toBeCloseTo(0.55)
  })
})


// 분노 어픽스(2026-12-04, docs/test-plan.md S절). tier 단수로 세운 쥐 한 마리가 플레이어 (9, 4) 바로 오른쪽에 있다.
// 체력은 최대 1000 중 hp, 한 방은 10으로 고쳐 둔다 — 단수 배율이 곱해진 값(5단 쥐는 체력 41·한 방 14)으로는 30% 경계와
// 2배를 손으로 세기 어렵다. 평타는 양쪽 다 틱 1000으로 미뤄 두어 스킬만 따로 본다(skillReady와 같다).
// tier단 쥐(체력 10으로 고침)를 Furious Thrust로 죽여 (20, 4)에 보스를 세우고, 플레이어를 (22, 4)에 둔다(RG5·RG9·BU12).
// 보스는 최대 10000 중 1000(10%)이라 일반 몹이었다면 맞는 순간 분노한다. 피해는 손으로 셀 수 있게 평타 10·돌진 300.
function bossAfterRat(tier) {
  const base = createInitialState(WITH_BOSS, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }], true, tier)
  const spawned = castFurious({
    ...base,
    player: { x: 19, y: 4, facing: 'right' },
    targetId: 0,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m) => ({ ...m, x: 20, y: 4, hp: 10, aggro: true, nextAttackTick: 1000 })),
  })
  return {
    ...spawned,
    gcdReadyTick: 0,
    player: { x: 22, y: 4, facing: 'left' },
    monsters: spawned.monsters.map((m) => ({
      ...m, hp: 1000, maxHp: 10000, attackDamage: 10, chargeDamage: 300, nextAttackTick: 1000,
    })),
  }
}

function ragingRat(tier, hp) {
  const base = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }], true, tier)
  return {
    ...base,
    player: { x: 9, y: 4, facing: 'right' },
    targetId: 0,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m) => ({
      ...m, x: 10, y: 4, hp, maxHp: 1000, attackDamage: 10, aggro: true, nextAttackTick: 1000,
    })),
  }
}

// 몬스터 평타를 지금 당겨 한 틱 흘린다. 플레이어 방어력이 0이라 받은 피해 = 2000 - playerHp.
const monsterSwings = (state) =>
  runTicks({ ...state, monsters: state.monsters.map((m) => ({ ...m, nextAttackTick: 0 })) }, 1)

describe('Raging affix (S)', () => {
  test('RG1: tiers 1–4 have no affix and tiers 5–11 have Raging', () => {
    expect([4, 5, 8, 11, 12].map((tier) => affixesFor(tier))).toEqual(
      [[], ['raging'], ['raging'], ['raging'], ['raging', 'bursting']],
    )
  })

  test('RG2: at 30% health or below a monster enrages and hits twice as hard', () => {
    // Furious Thrust 50. 350 → 300은 정확히 30%라 분노하고, 351 → 301은 아직이다.
    const enraged = castFurious(ragingRat(5, 350))
    expect(enraged.monsters[0]).toMatchObject({ hp: 300, enraged: true })
    expect(monsterSwings(enraged).playerHp).toBe(1980)

    const calm = castFurious(ragingRat(5, 351))
    expect(calm.monsters[0]).toMatchObject({ hp: 301, enraged: false })
    expect(monsterSwings(calm).playerHp).toBe(1990)
  })

  test('RG3: below tier 5 the same hit changes nothing', () => {
    const after = castFurious(ragingRat(4, 350))
    expect(after.monsters[0]).toMatchObject({ hp: 300, enraged: false })
    expect(monsterSwings(after).playerHp).toBe(1990)
  })

  test('RG4: a bleed tick that crosses 30% enrages too', () => {
    // 5c 출혈 한 틱은 (1 + 0.4 × 5) × 10 = 30. 330 → 300.
    const base = ragingRat(5, 330)
    const bleeding = { ...base, monsters: base.monsters.map((m) => ({ ...m, bleed: { endTick: 60, nextTickTick: 1, points: 5 } })) }
    expect(runTicks(bleeding, 1).monsters[0]).toMatchObject({ hp: 300, enraged: true })
  })

  test('RG5: the boss never enrages, so its swings and its charge stay the same', () => {
    // 보스 방어력 250이라 50 × 0.8 = 40.
    const hit = castFurious(bossAfterRat(5))
    expect(hit.monsters[0]).toMatchObject({ hp: 960, enraged: false })
    expect(monsterSwings(hit).playerHp).toBe(1990)
    // 등장한 틱 0에서 60틱 뒤 예고, 80틱에 돌진이 나간다(C1·C4).
    expect(runTicks(hit, 80).playerHp).toBe(1700)
  })

  test('RG6: a tier-5 run starts with Raging on and every monster calm', () => {
    const state = createInitialState(MONSTERS, [{ packNumber: 1, monsterTemplateId: 1, amount: 3 }], true, 5)
    expect(state.affixes).toEqual(['raging'])
    expect(state.monsters.map((m) => m.enraged)).toEqual([false, false, false])
    expect(createInitialState(MONSTERS, [], true, 4).affixes).toEqual([])
  })

  test('RG7: crossing 30% records one enrage event, and the next hit records none', () => {
    const crossed = castFurious(ragingRat(5, 350))
    expect(eventsOf(crossed)).toContainEqual({ type: 'enrage', target: 0 })
    // 한 틱 흘려 사건을 비우고 GCD를 풀어 한 번 더 친다. 300 → 250이고 이미 분노한 상태다.
    const again = castFurious({ ...runTicks(crossed, 1), gcdReadyTick: 0 })
    expect(again.monsters[0].hp).toBe(250)
    expect(eventsOf(again).filter((e) => e.type === 'enrage')).toEqual([])
  })

  test('RG8: a bleed tick that crosses 30% records the enrage event too', () => {
    const base = ragingRat(5, 330)
    const bleeding = { ...base, monsters: base.monsters.map((m) => ({ ...m, bleed: { endTick: 60, nextTickTick: 1, points: 5 } })) }
    expect(eventsOf(runTicks(bleeding, 1))).toContainEqual({ type: 'enrage', target: 0 })
    // 다음 출혈 틱(2초 뒤, 300 → 270)은 이미 분노한 몸이라 사건이 없다.
    const later = runTicks(bleeding, 21)
    expect(later.monsters[0].hp).toBe(270)
    expect(eventsOf(later).filter((e) => e.type === 'enrage')).toEqual([])
  })

  test('RG9: no enrage event below tier 5, on the boss, or when one hit kills', () => {
    const enrages = (state) => eventsOf(state).filter((e) => e.type === 'enrage')
    expect(enrages(castFurious(ragingRat(4, 350)))).toEqual([])
    expect(enrages(castFurious(bossAfterRat(5)))).toEqual([])
    // 50 한 방에 체력 50이 0이 된다. 30%를 지나지만 살아 있는 순간이 없다.
    const killed = castFurious(ragingRat(5, 50))
    expect(eventsOf(killed)).toContainEqual({ type: 'death', target: 0 })
    expect(enrages(killed)).toEqual([])
  })
})


// 파열 어픽스(2026-12-04, docs/test-plan.md U절). swingWith로 세운 판에 파열만 켜 둔다(분노가 끼면 몬스터 피해 계산이
// 섞인다). Brutal Swing 한 대는 2.5 × 10 = 25라 체력 25인 쥐는 한 방에 죽는다. 최대 체력 2000의 2%라 한 중첩의 한
// 틱은 40이다. 멀리(30, 4)에 어그로 붙은 쥐 한 마리를 남겨 둔다 — 다 죽으면 클리어라 전투가 멈추고, 어그로가
// 없으면 휴식 회복이 끼어 체력 숫자가 흔들린다.
const FAR_RAT = { x: 30, y: 4 }

function burstingWith(specs, { affixes = ['bursting'], ...options } = {}) {
  return { ...swingWith([...specs, FAR_RAT], options), affixes }
}

// n틱 동안 파열이 플레이어에게 준 피해 사건을 모은다(playerHitsOver와 같은 방식).
function burstHitsOver(state, n) {
  const hits = []
  let next = state
  let lastSeq = -1
  for (let i = 0; i < n; i++) {
    next = combatReducer(next, { type: 'tick' })
    for (const e of next.events) {
      if (e.seq <= lastSeq) continue
      lastSeq = e.seq
      if (e.ability === 'bursting') hits.push(e)
    }
  }
  return hits
}

describe('Bursting affix (U)', () => {
  test('BU1: tiers 12 and up add Bursting to Raging, tier 11 does not', () => {
    expect([11, 12, 20].map((tier) => affixesFor(tier))).toEqual(
      [['raging'], ['raging', 'bursting'], ['raging', 'bursting']],
    )
  })

  test('BU2: a pack monster dying puts one stack on the player for 4 seconds', () => {
    const after = castSwing(burstingWith([{ x: 6, y: 4, hp: 25 }]))
    expect(after.bursting).toEqual({ stacks: 1, endTick: 40, nextTickTick: 10 })
  })

  test('BU3: without Bursting a death leaves nothing on the player', () => {
    const start = burstingWith([{ x: 6, y: 4, hp: 25 }], { affixes: affixesFor(5) })
    expect(start.bursting).toBe(null)
    expect(castSwing(start).bursting).toBe(null)
  })

  test('BU4: a tick one second later deals 1.5% of max health and ignores armor', () => {
    const after = runTicks(castSwing(burstingWith([{ x: 6, y: 4, hp: 25 }])), 10)
    expect(after.playerHp).toBe(1970)
    expect(eventsOf(after)).toContainEqual(
      { type: 'damage', source: 'bursting', target: 'player', ability: 'bursting', amount: 30 },
    )

    // 방어력 1000은 몬스터 피해라면 절반을 줄인다.
    const armored = { ...burstingWith([{ x: 6, y: 4, hp: 25 }]), playerArmor: 1000 }
    expect(runTicks(castSwing(armored), 10).playerHp).toBe(1970)
  })

  test('BU5: two deaths from one Brutal Swing make two stacks that tick together', () => {
    const after = castSwing(burstingWith([{ x: 6, y: 4, hp: 25 }, { x: 6, y: 3, hp: 25 }]))
    expect(after.bursting.stacks).toBe(2)
    expect(burstHitsOver(after, 10).map((e) => e.amount)).toEqual([60])
  })

  test('BU6: a later death adds a stack and restarts the 4 seconds but keeps the tick schedule', () => {
    // 첫 쥐는 틱 0에 Brutal Swing으로, 둘째 쥐(플레이어 뒤)는 틱 20에 출혈로 죽는다. 같은 틱에 출혈이 먼저라
    // 틱 20의 파열 한 틱은 이미 2중첩이다: 30(틱 10) + 60(틱 20).
    const start = burstingWith([
      { x: 6, y: 4, hp: 25 },
      { x: 3, y: 4, hp: 30, bleed: { endTick: 60, nextTickTick: 20, points: 5 } },
    ])
    const after = runTicks(castSwing(start), 20)
    expect(after.bursting).toEqual({ stacks: 2, endTick: 60, nextTickTick: 30 })
    expect(after.playerHp).toBe(1910)
  })

  test('BU7: one stack ticks exactly four times, then the player is clear', () => {
    const killed = castSwing(burstingWith([{ x: 6, y: 4, hp: 25 }]))
    expect(burstHitsOver(killed, 60).map((e) => e.amount)).toEqual([30, 30, 30, 30])
    expect(runTicks(killed, 40).bursting).toBe(null)
  })

  test('BU8: a monster the bleed kills adds a stack too', () => {
    const start = burstingWith([{ x: 3, y: 4, hp: 30, bleed: { endTick: 60, nextTickTick: 1, points: 5 } }])
    expect(runTicks(start, 1).bursting).toEqual({ stacks: 1, endTick: 41, nextTickTick: 11 })
  })

  test('BU9: a Bursting tick can kill the player', () => {
    // 체력 20에 한 틱 30이라 0 아래로 내려가지 않는 것까지 본다.
    const after = runTicks(castSwing({ ...burstingWith([{ x: 6, y: 4, hp: 25 }]), playerHp: 20 }), 10)
    expect(after.playerHp).toBe(0)
    expect(after.defeated).toBe(true)
    expect(eventsOf(after)).toContainEqual({ type: 'death', target: 'player' })
  })

  test('BU10: resting does not heal while Bursting is on, and starts again once it ends', () => {
    // 남은 쥐가 어그로 없이 멀리 있어 전투 밖이다. 틱 10·20·30·40에 30씩 빠지고, 만료된 다음 틱(41)부터 한 틱에
    // 2000 × 2% ÷ 10 = 4씩 찬다.
    const start = burstingWith([{ x: 6, y: 4, hp: 25 }])
    const calmRest = {
      ...start,
      monsters: start.monsters.map((m) => (m.x === FAR_RAT.x ? { ...m, aggro: false } : m)),
    }
    const killed = castSwing(calmRest)
    expect(runTicks(killed, 40).playerHp).toBe(1880)
    expect(runTicks(killed, 41).playerHp).toBe(1884)
  })

  test('BU11: every stack records a burst event from the monster that died', () => {
    const start = burstingWith([{ x: 6, y: 4, hp: 25 }, { x: 6, y: 3, hp: 25 }])
    const after = castSwing(start)
    const dead = start.monsters.filter((m) => !after.monsters.some((a) => a.id === m.id)).map((m) => m.id)
    expect(dead).toHaveLength(2)
    const bursts = eventsOf(after).filter((e) => e.type === 'burst').sort((a, b) => a.source - b.source)
    expect(bursts).toEqual(dead.sort((a, b) => a - b).map((id) => ({ type: 'burst', source: id, target: 'player' })))
  })

  test('BU12: no burst event at tier 11 or when the boss dies', () => {
    const bursts = (state) => eventsOf(state).filter((e) => e.type === 'burst')
    expect(bursts(castSwing(burstingWith([{ x: 6, y: 4, hp: 25 }], { affixes: affixesFor(11) })))).toEqual([])
    // 12단에서 보스를 세운 쥐의 사건은 한 틱 흘려 비운다. 보스 체력 40이라 Furious Thrust 40에 죽는다.
    const boss = runTicks(bossAfterRat(12), 1)
    const killed = castFurious({ ...boss, monsters: boss.monsters.map((m) => ({ ...m, hp: 40 })) })
    expect(killed.cleared).toBe(true)
    expect(bursts(killed)).toEqual([])
  })
})


// 보스의 두 번째 패턴 뿌리 폭발(2026-12-06, docs/test-plan.md Y절). 5단부터 켜진다. 등장하는 틱을 0으로 두고 센 시각이다:
// 첫 예고 110(11초), 터짐 130(예고 2초), 다음 예고 230(12초 뒤), 터짐 250. 돌진은 틱 100000으로 미뤄서 끈다 — 예고 구간이
// 겹치지 않게 짜 놓았지만(돌진 60~80), 이 절은 뿌리만 보려는 것이다.
// 5단 배율 1.08³ × 1.12 = 1.4109라 피해는 200 × 1.4109 = 282.2 → 282, 10단은 200 × 2.4864 = 497.3 → 497이다.
function rootsBossAt(player, { tier = 5, seed = null, overrides = {} } = {}) {
  const base = createInitialState(
    WITH_BOSS,
    [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }],
    true,
    tier,
    undefined,
    seed,
  )
  const ready = {
    ...base,
    player: { x: 19, y: 4, facing: 'right' },
    targetId: 0,
    nextPlayerAttackTick: 1000,
    monsters: base.monsters.map((m) => ({ ...m, x: 20, y: 4, hp: 10, aggro: true, nextAttackTick: 1000 })),
  }
  const spawned = castFurious(ready)
  return {
    ...spawned,
    targetId: null,
    rage: 0,
    gcdReadyTick: 0,
    player: { facing: 'right', ...player },
    // 흡수도 돌진처럼 미뤄 둔다. 채널 중에는 뿌리가 기다려서 시각이 흔들린다.
    monsters: spawned.monsters.map((m) => ({
      ...m, x: 20, y: 4, nextAttackTick: 1000, nextChargeTick: 100000, nextDrainTick: 100000, ...overrides,
    })),
  }
}

describe('combatReducer — the boss roots (seam Y)', () => {
  test('Y1: only tier 5 and above has roots; below it the boss never carries the fields', () => {
    expect(bossMechanicsFor(4)).not.toContain('roots')
    expect(bossMechanicsFor(5)).toContain('roots')

    const low = runTicks(rootsBossAt({ x: 25, y: 4 }, { tier: 4 }), 130)
    expect(low.monsters[0].roots).toBe(null)
    expect(low.monsters[0].nextRootsTick).toBeUndefined()
    expect(low.events.filter((e) => e.ability === 'roots')).toHaveLength(0)
    expect(low.playerHp).toBe(2000)
  })

  test('Y2: the first wind-up comes after eleven seconds, lasts two, and repeats twelve seconds later', () => {
    const start = rootsBossAt({ x: 25, y: 4 })
    expect(runTicks(start, 109).monsters[0].roots).toBe(null)
    expect(runTicks(start, 110).monsters[0].roots).toMatchObject({ releaseTick: 130 })
    expect(runTicks(start, 129).monsters[0].roots).not.toBe(null)
    expect(runTicks(start, 130).monsters[0].roots).toBe(null)
    expect(runTicks(start, 229).monsters[0].roots).toBe(null)
    expect(runTicks(start, 230).monsters[0].roots).toMatchObject({ releaseTick: 250 })
    // 시전은 사건 하나로 남는다.
    expect(runTicks(start, 110).events.filter((e) => e.ability === 'roots')).toEqual([
      expect.objectContaining({ type: 'cast', source: 1, ability: 'roots' }),
    ])
  })

  test('Y3: three 3x3 circles, the first on the player tile; without a seed the other two sit three tiles to each side', () => {
    const { spots } = runTicks(rootsBossAt({ x: 25, y: 4 }), 110).monsters[0].roots
    expect(spots).toEqual([{ x: 25, y: 4 }, { x: 28, y: 4 }, { x: 22, y: 4 }])
  })

  test('Y4: it hits once for 200 times the tier scale when the player is still inside, however long they stay', () => {
    expect(runTicks(rootsBossAt({ x: 25, y: 4 }), 129).playerHp).toBe(2000)
    const hit = runTicks(rootsBossAt({ x: 25, y: 4 }), 130)
    expect(hit.playerHp).toBe(1718)
    expect(hit.events.filter((e) => e.type === 'damage' && e.ability === 'roots')).toEqual([
      expect.objectContaining({ target: 'player', amount: 282 }),
    ])
    expect(runTicks(hit, 20).playerHp).toBe(1718)

    // 10단은 파열 어픽스도 켜져서 총 체력에는 도트가 섞인다. 뿌리 피해 사건의 amount만 본다.
    const tenth = runTicks(rootsBossAt({ x: 25, y: 4 }, { tier: 10 }), 130)
    expect(tenth.events.filter((e) => e.type === 'damage' && e.ability === 'roots')).toEqual([
      expect.objectContaining({ amount: 497 }),
    ])
  })

  test('Y5: stepping out of every circle before it goes off takes no damage; any one circle still hurts', () => {
    const windingUp = runTicks(rootsBossAt({ x: 25, y: 4 }), 111)
    const moveTo = (x, y) => runTicks({ ...windingUp, player: { ...windingUp.player, x, y } }, 19)
    // 원은 가로 21~23, 24~26, 27~29에 세로 3~5다. 두 칸 아래(y 6)는 어느 원에도 안 든다.
    expect(moveTo(25, 6).playerHp).toBe(2000)
    expect(moveTo(22, 6).playerHp).toBe(2000)
    expect(moveTo(30, 4).playerHp).toBe(2000)
    expect(moveTo(29, 5).playerHp).toBe(1718)
    expect(moveTo(21, 3).playerHp).toBe(1718)
  })

  test('Y6: circles that overlap still hit only once', () => {
    const windingUp = runTicks(rootsBossAt({ x: 25, y: 4 }), 111)
    const boss = windingUp.monsters[0]
    const stacked = {
      ...windingUp,
      monsters: [{ ...boss, roots: { ...boss.roots, spots: [{ x: 25, y: 4 }, { x: 25, y: 4 }, { x: 26, y: 4 }] } }],
    }
    expect(runTicks(stacked, 19).playerHp).toBe(1718)
  })

  test('Y7: with a seed the circles repeat for the same seed, stay inside the corridor, and the first one is always the player tile', () => {
    const spotsFor = (seed, player) => runTicks(rootsBossAt(player, { seed }), 110).monsters[0].roots.spots
    expect(spotsFor(1234, { x: 25, y: 4 })).toEqual(spotsFor(1234, { x: 25, y: 4 }))

    for (let seed = 1; seed <= 30; seed++) {
      for (const player of [{ x: 25, y: 4 }, { x: 0, y: 0 }, { x: 89, y: 8 }]) {
        const spots = spotsFor(seed, player)
        expect(spots).toHaveLength(3)
        expect(spots[0]).toEqual({ x: player.x, y: player.y })
        for (const { x, y } of spots) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(89)
          expect(y).toBeGreaterThanOrEqual(0)
          expect(y).toBeLessThanOrEqual(8)
          // 플레이어에서 가로 4칸·세로 3칸 안이다.
          expect(Math.abs(x - player.x)).toBeLessThanOrEqual(4)
          expect(Math.abs(y - player.y)).toBeLessThanOrEqual(3)
        }
      }
    }
    // 시드가 다르면 어딘가는 다르다(30개가 전부 같은 자리면 난수를 안 쓰는 것이다).
    const distinct = new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(spotsFor(i + 1, { x: 25, y: 4 }))))
    expect(distinct.size).toBeGreaterThan(5)
  })

  test('Y8: killing the boss during the wind-up stops the roots', () => {
    const windingUp = runTicks(rootsBossAt({ x: 22, y: 4 }, { overrides: { hp: 10 } }), 111)
    const killed = castFurious({ ...windingUp, targetId: windingUp.monsters[0].id })
    expect(runTicks(killed, 30)).toMatchObject({ cleared: true, playerHp: 2000 })
  })

  test('Y9: inRoots reads the circles as 3x3 around each centre and is false when nothing is winding up', () => {
    const boss = { roots: { releaseTick: 0, spots: [{ x: 10, y: 4 }] } }
    expect(inRoots(boss, 10, 4)).toBe(true)
    expect(inRoots(boss, 11, 5)).toBe(true)
    expect(inRoots(boss, 9, 3)).toBe(true)
    expect(inRoots(boss, 12, 4)).toBe(false)
    expect(inRoots(boss, 10, 6)).toBe(false)
    expect(inRoots({ roots: null }, 10, 4)).toBe(false)
  })
})

// 회복 스킬 Packed Lunch(2026-12-10, J). 처치 보상이 아니라 분노를 체력으로 바꾸는 방식이다. 규칙: 가진 분노 칸을
// 전부 쓰고 한 칸당 최대 체력의 6%를 회복한다. GCD만 쓰고 대상은 필요 없다. 체력이 가득이거나 분노가 한 칸 미만이면
// 아무 일도 없다.
//
// 정답은 손으로 뽑았다: 2000 × 6% = 한 칸 120. 5칸 600, 2칸 240.
const useLunch = (state) => combatReducer(state, { type: 'useSkill', skill: 'packedLunch' })

describe('combatReducer — Packed Lunch (seam LU)', () => {
  function hungry(changes) {
    return { ...emptyCorridor(), playerHp: 1000, rage: 50, ...changes }
  }

  test('LU1: five points heal 30% of max health, empty the rage and start the GCD', () => {
    const state = hungry({ tick: 20 })

    const after = useLunch(state)

    expect(after.playerHp).toBe(1600)
    expect(after.rage).toBe(0)
    expect(after.gcdReadyTick).toBe(30)
    expect(after.events.map(({ type, ability, target, amount }) => ({ type, ability, target, amount }))).toEqual([
      { type: 'cast', ability: 'packedLunch', target: undefined, amount: undefined },
      { type: 'heal', ability: 'packedLunch', target: 'player', amount: 600 },
    ])
  })

  test('LU2: only whole points are spent', () => {
    const after = useLunch(hungry({ rage: 25 }))

    expect(after.playerHp).toBe(1240)
    expect(after.rage).toBe(5)
  })

  test('LU3: health stops at the maximum, every point is still spent and the event holds what was healed', () => {
    const after = useLunch(hungry({ playerHp: 1900 }))

    expect(after.playerHp).toBe(2000)
    expect(after.rage).toBe(0)
    expect(after.events.at(-1).amount).toBe(100)
  })

  test('LU4: under one point nothing happens', () => {
    const state = hungry({ rage: 9 })

    expect(useLunch(state)).toBe(state)
  })

  test('LU5: at full health nothing happens', () => {
    const state = hungry({ playerHp: 2000 })

    expect(useLunch(state)).toBe(state)
  })

  test('LU6: during a channel it is not used, nor queued', () => {
    const target = swingWith([{ x: 6, y: 4 }], { targetId: 0 })
    const spinning = combatReducer({ ...target, playerHp: 1000, rage: 50 }, { type: 'useSkill', skill: 'whirlingSlash' })

    const after = useLunch({ ...spinning, rage: 50 })

    expect(after.playerHp).toBe(spinning.playerHp)
    expect(after.queuedSkill).toBeNull()
  })

  test('LU7: it works while Bursting is on', () => {
    const after = useLunch(hungry({ bursting: { stacks: 1, endTick: 40, nextTickTick: 10 } }))

    expect(after.playerHp).toBe(1600)
  })

  test('LU8: after defeat nothing happens', () => {
    const state = hungry({ playerHp: 0, defeated: true })

    expect(useLunch(state)).toBe(state)
  })

  test('LU9: pressed just before the GCD ends, it is queued and used on that tick', () => {
    const state = hungry({ tick: 20, gcdReadyTick: 22 })

    const queued = useLunch(state)
    expect(queued.playerHp).toBe(1000)

    // 휴식 회복(틱당 4)이 먼저 들어가고 그 위에 600이 얹힌다.
    const after = runTicks(queued, 2)
    expect(after.playerHp).toBe(1608)
    expect(after.rage).toBe(0)
  })

  test('LU10: the tooltip numbers are the rule numbers', () => {
    expect(skillNumbers(10).packedLunch).toEqual({
      minPoints: 1, maxPoints: 5, healRatioPerPoint: 0.06, cooldownTicks: 250,
    })
  })

  // 쿨타임 25초(2026-12-16 J). 처치로 초기화되지 않는다. LU4·LU5가 state를 그대로 돌려받는 것이
  // "눌러도 안 나간 경우에는 쿨이 돌지 않는다"까지 고정한다.
  test('LU11: using it starts a 25 s cooldown', () => {
    const after = useLunch(hungry({ tick: 20 }))

    expect(after.packedLunch).toEqual({ readyTick: 270 })
  })

  test('LU12: on cooldown nothing happens: no heal, no Rage spent, no GCD', () => {
    const state = hungry({ tick: 100, packedLunch: { readyTick: 270 } })

    expect(useLunch(state)).toBe(state)
  })

  test('LU13: it is usable again on the tick the cooldown ends, not one before', () => {
    const early = hungry({ tick: 269, packedLunch: { readyTick: 270 } })
    expect(useLunch(early)).toBe(early)

    const ready = useLunch(hungry({ tick: 270, packedLunch: { readyTick: 270 } }))
    expect(ready.playerHp).toBe(1600)
    expect(ready.packedLunch).toEqual({ readyTick: 520 })
  })

  test('LU14: the practice Reset clears the cooldown', () => {
    const dummy = { ...hungry({ packedLunch: { readyTick: 270 } }), monsters: [{ id: 0, dummy: true, bleed: null }] }

    expect(combatReducer(dummy, { type: 'reset' }).packedLunch).toEqual({ readyTick: 0 })
  })
})

// 드랍 난수의 상태를 직접 넣는다. 7에서 처음 뽑는 값은 0.012라 25% 안이고, 1은 0.627이라 밖이다.
const DROPS = 7
const NO_DROP = 1

describe('combatReducer — floor pickups (seam PK)', () => {
  const rat = (dropRngState, hp = 25) => ({ ...swingWith([{ x: 6, y: 4, hp }, FAR_RAT]), dropRngState })

  // 어그로 몬스터가 없어서 휴식 회복(틱당 2)이 먼저 들어가고 그 위에 회복템이 얹힌다.
  const lying = (spots, changes) => ({
    ...emptyCorridor(),
    pickups: spots.map((spot, id) => ({ id, readyTick: 0, ...spot })),
    playerHp: 1000,
    ...changes,
  })

  test('PK1: a kill that rolls a drop leaves a pickup where the monster died', () => {
    expect(castSwing(rat(DROPS)).pickups).toEqual([{ id: 0, x: 6, y: 4, readyTick: 5 }])
  })

  test('PK2: a kill that rolls no drop leaves nothing', () => {
    const after = castSwing(rat(NO_DROP))

    expect(after.pickups).toEqual([])
    expect(after.dropRngState).not.toBe(NO_DROP)
  })

  test('PK3: a monster the bleed kills rolls a drop too', () => {
    const start = {
      ...swingWith([{ x: 3, y: 4, hp: 30, bleed: { endTick: 60, nextTickTick: 1, points: 5 } }, FAR_RAT]),
      dropRngState: DROPS,
    }

    expect(runTicks(start, 1).pickups).toEqual([{ id: 0, x: 3, y: 4, readyTick: 6 }])
  })

  test('PK4: the boss drops nothing', () => {
    const weak = bossAt(20, 4, { x: 22, y: 4 }, { hp: 10 })
    const after = castFurious({ ...weak, targetId: weak.monsters[0].id, dropRngState: DROPS })

    expect(after.cleared).toBe(true)
    expect(after.pickups).toEqual([])
    expect(after.dropRngState).toBe(DROPS)
  })

  test('PK5: without a seed nothing drops, and one seed always gives one drop sequence', () => {
    const packs = [{ packNumber: 1, monsterTemplateId: 1, amount: 1 }]
    const seeded = () => createInitialState(MONSTERS, packs, true, 1, undefined, 42)

    expect(createInitialState(MONSTERS, packs).dropRngState).toBe(null)
    expect(seeded().dropRngState).toBe(seeded().dropRngState)
    // 치명타와 같은 값에서 시작하면 두 굴림이 늘 같은 숫자를 본다.
    expect(seeded().dropRngState).not.toBe(seeded().rngState)
    expect(castSwing(rat(null)).pickups).toEqual([])
  })

  test('PK6: rolling a drop does not move the crit sequence', () => {
    const withDrops = castSwing({ ...rat(DROPS), rngState: 123 })
    const without = castSwing({ ...rat(null), rngState: 123 })

    expect(withDrops.rngState).toBe(without.rngState)
  })

  // emptyCorridor의 플레이어는 (0,4)에 서 있다.
  test('PK7: standing on its tile, it heals 10% of max health and is gone', () => {
    const after = runTicks(lying([{ x: 0, y: 4 }]), 1)

    expect(after.playerHp).toBe(1204)
    expect(after.pickups).toEqual([])
    expect(eventsOf(after)).toEqual([
      { type: 'heal', source: 'player', target: 'player', ability: 'pickup', amount: 200, x: 0, y: 4 },
    ])
  })

  test('PK8: on a neighbouring tile, diagonals included, it stays', () => {
    const after = runTicks(lying([{ x: 1, y: 4 }, { x: 1, y: 3 }]), 1)

    expect(after.playerHp).toBe(1004)
    expect(after.pickups).toHaveLength(2)
  })

  test('PK9: at full health it waits, and is eaten once health drops', () => {
    const full = runTicks(lying([{ x: 0, y: 4 }], { playerHp: 2000 }), 30)
    expect(full.pickups).toHaveLength(1)

    const hurt = runTicks({ ...full, playerHp: 1500 }, 1)
    expect(hurt.playerHp).toBe(1704)
    expect(hurt.pickups).toEqual([])
  })

  test('PK10: a small wound still uses it, and the event holds only what was healed', () => {
    const after = runTicks(lying([{ x: 0, y: 4 }], { playerHp: 1900 }), 1)

    expect(after.playerHp).toBe(2000)
    expect(after.pickups).toEqual([])
    expect(after.events.at(-1).amount).toBe(96)
  })

  test('PK11: with several on the tile, one is eaten per tick', () => {
    const first = runTicks(lying([{ x: 0, y: 4 }, { x: 0, y: 4 }], { playerHp: 500 }), 1)
    expect(first.playerHp).toBe(704)
    expect(first.pickups).toHaveLength(1)

    const second = runTicks(first, 1)
    expect(second.playerHp).toBe(908)
    expect(second.pickups).toEqual([])
  })

  test('PK12: a new drop cannot be taken for half a second', () => {
    const dropped = { ...castSwing(rat(DROPS)), playerHp: 1000, player: { x: 6, y: 4 } }

    const waiting = runTicks(dropped, 4)
    expect(waiting.pickups).toHaveLength(1)

    const taken = runTicks(waiting, 1)
    expect(taken.pickups).toEqual([])
    expect(taken.playerHp).toBe(waiting.playerHp + 200)
  })

  test('PK15: walking onto its tile takes it', () => {
    const stepped = combatReducer(lying([{ x: 1, y: 4 }]), { type: 'moveStart', direction: 'right' })
    const after = runTicks(combatReducer(stepped, { type: 'moveStop', direction: 'right' }), 1)

    expect(after.player).toMatchObject({ x: 1, y: 4 })
    expect(after.playerHp).toBe(1204)
    expect(after.pickups).toEqual([])
  })

  test('PK13: a drop is announced where it lies, so the screen can show it appear', () => {
    const drops = castSwing(rat(DROPS)).events.filter((event) => event.type === 'drop')

    expect(drops.map(({ type, x, y }) => ({ type, x, y }))).toEqual([{ type: 'drop', x: 6, y: 4 }])
  })

  test('PK14: no drop, no announcement', () => {
    const drops = castSwing(rat(NO_DROP)).events.filter((event) => event.type === 'drop')

    expect(drops).toEqual([])
  })
})


// 특성 1 brutal_swing_wide(2026-12-15 합의): Brutal Swing이 내 줄 + 앞 1줄(6칸)에서 내 줄 + 앞 2줄(9칸)이 된다.
// 한 번에 맞는 수의 상한 5는 기본 스킬의 것이라 그대로고, 피해와 분노도 그대로다(범위만). 플레이어는 (5, 4)에서
// 오른쪽을 보니 범위는 x 5~7, y 3~5의 아홉 칸이다.
describe('talent brutal_swing_wide — Brutal Swing area 3×3 (T1)', () => {
  const wide = (state) => ({ ...state, talents: ['brutal_swing_wide'] })
  const WIDE_AREA = [
    [5, 3], [5, 4], [5, 5],
    [6, 3], [6, 4], [6, 5],
    [7, 3], [7, 4], [7, 5],
  ]

  test('T1-1: without the talent the area stays six tiles — the third row ahead is missed', () => {
    expect(castSwing(swingWith([{ x: 7, y: 4 }])).monsters[0].hp).toBe(1000)
    expect(castSwing(swingWith([{ x: 6, y: 4 }])).monsters[0].hp).toBe(975)
  })

  test('T1-2: with the talent all nine tiles are hit, one monster per swing', () => {
    for (const [x, y] of WIDE_AREA) {
      expect(castSwing(wide(swingWith([{ x, y }]))).monsters[0].hp).toBe(975)
    }
  })

  test('T1-3: with the talent the tiles around the nine are still missed', () => {
    // 세 칸 앞, 둘째 줄의 옆 2칸, 내 줄의 옆 2칸, 바로 뒤와 뒤 구석.
    const outside = [[8, 3], [8, 4], [8, 5], [7, 2], [7, 6], [6, 2], [6, 6], [5, 2], [5, 6], [4, 3], [4, 4], [4, 5]]
    for (const [x, y] of outside) {
      const after = castSwing(wide(swingWith([{ x, y }])))
      expect(after.monsters[0].hp).toBe(1000)
      expect(after.rage).toBe(0)
    }
  })

  test('T1-4: the nine tiles turn with the player — each way hits the far corner and misses the next tile', () => {
    // 맞는 칸 하나(앞 2줄째의 구석)와 안 맞는 두 칸(세 줄째, 옆으로 한 칸 더)을 놓는다.
    const cases = [
      { facing: 'up', inside: { x: 6, y: 2 }, outside: [{ x: 5, y: 1 }, { x: 7, y: 2 }] },
      { facing: 'down', inside: { x: 4, y: 6 }, outside: [{ x: 5, y: 7 }, { x: 3, y: 6 }] },
      { facing: 'left', inside: { x: 3, y: 3 }, outside: [{ x: 2, y: 4 }, { x: 3, y: 2 }] },
    ]
    for (const { facing, inside, outside } of cases) {
      const after = castSwing(wide(swingWith([inside, ...outside], { facing })))
      expect(hpsOf(after)).toEqual([975, 1000, 1000])
    }
  })

  test('T1-5: the cap of five stays — nine monsters in the area give five hits and 2.5c', () => {
    const after = castSwing(wide(swingWith(WIDE_AREA.map(([x, y]) => ({ x, y })))))

    expect(hpsOf(after).filter((hp) => hp === 975)).toHaveLength(5)
    expect(after.rage).toBe(25)
  })

  test('T1-6: another talent leaves the area at six tiles', () => {
    const other = { ...swingWith([{ x: 7, y: 4 }]), talents: ['whirling_slash_wide'] }

    expect(castSwing(other).monsters[0].hp).toBe(1000)
  })

  test('T1-7: inSwingArea gives the painted tiles — (7, 4) only with the talent, (8, 4) never', () => {
    const player = { x: 5, y: 4, facing: 'right' }

    expect(inSwingArea(player, 7, 4, [])).toBe(false)
    expect(inSwingArea(player, 7, 4, ['brutal_swing_wide'])).toBe(true)
    expect(inSwingArea(player, 8, 4, ['brutal_swing_wide'])).toBe(false)
  })

  test('T1-8: the tooltip numbers read 3 wide and 2 deep, and 3 deep with the talent; the cap is 5 either way', () => {
    expect(skillNumbers(10).brutalSwing).toMatchObject({ width: 3, depth: 2, maxTargets: 5 })
    expect(skillNumbers(10, ['brutal_swing_wide']).brutalSwing).toMatchObject({ width: 3, depth: 3, maxTargets: 5 })
  })
})


// 특성 2 whirling_slash_wide(2026-12-15 합의): Whirling Slash의 회전과 출혈이 닿는 범위가 사거리 1(3×3)에서 사거리 2(5×5)가
// 된다. 피해와 한 바퀴의 시간은 그대로다. 플레이어는 (5, 4)에 서니 범위는 x 3~7, y 2~6의 스물다섯 칸이다.
//
// 몬스터는 dummy로 세운다: 어그로가 켜져 있으면 7틱 사이에 쫓아와 거리 2의 쥐도 거리 1에서 맞아서, 사거리를 못 잰다.
// dummy는 체력을 지키므로(훈련장 허수아비) 체력이 아니라 그 틱의 피해 사건으로 누가 맞았는지 본다.
describe('talent whirling_slash_wide — Whirling Slash range 5×5 (T2)', () => {
  const wide = (state) => ({ ...state, talents: ['whirling_slash_wide'] })
  const still = (specs, { rage = 10 } = {}) => {
    const state = spinWith(specs, { rage })
    return { ...state, monsters: state.monsters.map((m) => ({ ...m, dummy: true })) }
  }
  // 1c를 쓰면 틱 7에 한 번 100이 들어간다. 출혈 틱(2초)은 그 뒤라 섞이지 않는다. 그 틱에 회전을 맞은 몬스터의 id 목록.
  const spunAt7 = (state) =>
    runTicks(castSpinOnly(state), 7).events
      .filter((e) => e.type === 'damage' && e.ability === 'whirlingSlash')
      .map((e) => e.target)

  const ALL_25 = []
  for (let y = 2; y <= 6; y++) for (let x = 3; x <= 7; x++) ALL_25.push([x, y])

  test('T2-1: without the talent the spin reaches range 1 only — (6, 4) is hit and (7, 4) is not', () => {
    expect(spunAt7(still([{ x: 6, y: 4 }]))).toEqual([0])
    expect(spunAt7(still([{ x: 7, y: 4 }]))).toEqual([])
  })

  test('T2-2: with the talent all twenty-five tiles are hit, one monster per spin', () => {
    for (const [x, y] of ALL_25) {
      expect(spunAt7(wide(still([{ x, y }])))).toEqual([0])
    }
  })

  test('T2-3: with the talent the tiles at range 3 are still missed', () => {
    for (const [x, y] of [[8, 4], [2, 4], [5, 1], [5, 7], [8, 7]]) {
      expect(spunAt7(wide(still([{ x, y }])))).toEqual([])
    }
  })

  test('T2-4: the bleed reaches range 2 with the talent, and only range 1 without it', () => {
    const bleeds = (state) => castSpin(state).monsters.map((m) => m.bleed !== null)

    expect(bleeds(wide(still([{ x: 7, y: 4 }, { x: 8, y: 4 }])))).toEqual([true, false])
    expect(bleeds(still([{ x: 7, y: 4 }, { x: 6, y: 4 }]))).toEqual([false, true])
  })

  test('T2-5: the range is checked again on every tick — a monster that left to range 3 wastes the tick', () => {
    const cast = castSpinOnly(wide(still([{ x: 7, y: 4 }])))
    const left = { ...cast, monsters: cast.monsters.map((m) => ({ ...m, x: 8 })) }

    expect(runTicks(left, 7).events.filter((e) => e.type === 'damage')).toEqual([])
  })

  test('T2-6: another talent leaves the spin at range 1', () => {
    const other = { ...still([{ x: 7, y: 4 }]), talents: ['brutal_swing_wide'] }

    expect(spunAt7(other)).toEqual([])
  })

  test('T2-7: inSpinArea gives the painted tiles — (7, 4) only with the talent, (8, 4) never', () => {
    const player = { x: 5, y: 4, facing: 'right' }

    expect(inSpinArea(player, 7, 4, [])).toBe(false)
    expect(inSpinArea(player, 7, 4, ['whirling_slash_wide'])).toBe(true)
    expect(inSpinArea(player, 8, 4, ['whirling_slash_wide'])).toBe(false)
  })

  test('T2-8: the tooltip numbers give the size, 3 and 5 with the talent', () => {
    expect(skillNumbers(10).whirlingSlash.size).toBe(3)
    expect(skillNumbers(10, ['whirling_slash_wide']).whirlingSlash.size).toBe(5)
  })
})


// 특성 3 overhead_slam_refund(2026-12-15 합의): Overhead Slam을 5c로 쓰면 2c(20 단위)를 돌려받는다. 4c 이하는 환불이
// 없다. 피해는 그대로고, 쏠 수 없을 때(대상 없음·거리 밖·1c 미만)는 분노를 쓰지 않으니 돌려받을 것도 없다.
// 환불은 확률이 아니라 조건이라 시드 난수를 쓰지 않는다. 기댓값은 5c Slam 700, 분노 50 → 20이다.
describe('talent overhead_slam_refund — Overhead Slam at 5c gives back 2c (T3)', () => {
  const slam = (state) => combatReducer(state, { type: 'useSkill', skill: 'overheadSlam' })
  const furious = (state) => combatReducer(state, { type: 'useSkill', skill: 'furiousThrust' })
  const refunding = (state) => ({ ...state, talents: ['overhead_slam_refund'] })
  const withRage = (state, rage) => ({ ...state, rage })

  test('T3-1: without the talent a 5c Slam leaves no Rage', () => {
    const after = slam(withRage(skillReady(), 50))

    expect(after.rage).toBe(0)
    expect(after.monsters[0].hp).toBe(300)
  })

  test('T3-2: with the talent a 5c Slam gives back 2c and still deals 700', () => {
    const after = slam(refunding(withRage(skillReady(), 50)))

    expect(after.rage).toBe(20)
    expect(after.monsters[0].hp).toBe(300)
  })

  test('T3-3: with the talent 1c to 4c give nothing back', () => {
    for (const rage of [10, 20, 30, 40]) {
      expect(slam(refunding(withRage(skillReady(), rage))).rage).toBe(0)
    }
  })

  test('T3-4: with the talent a 5c Slam that kills the target still gives back 2c', () => {
    const after = slam(refunding(withRage(skillReady(700), 50)))

    expect(after.monsters).toHaveLength(0)
    expect(after.rage).toBe(20)
  })

  test('T3-5: with the talent a Slam that cannot fire gives nothing back — no target, out of range, under 1c', () => {
    const ready = refunding(withRage(skillReady(), 50))
    const noTarget = { ...ready, targetId: null }
    const far = { ...ready, player: { ...ready.player, x: ready.player.x - 3 } }
    const half = refunding(withRage(skillReady(), 5))

    expect(slam(noTarget).rage).toBe(50)
    expect(slam(far).rage).toBe(50)
    expect(slam(half).rage).toBe(5)
  })

  test('T3-6: another talent gives no refund', () => {
    const other = { ...withRage(skillReady(), 50), talents: ['brutal_swing_wide'] }

    expect(slam(other).rage).toBe(0)
  })

  test('T3-7: a remembered Slam that fires at 5c gives back 2c as well', () => {
    // Furious Thrust takes 40 to 50 and the GCD lasts to tick 10. Slam pressed on tick 7 is remembered and fires on tick 10.
    const first = furious(refunding(withRage(skillReady(), 40)))
    const queued = slam(runTicks(first, 7))

    expect(runTicks(queued, 3).rage).toBe(20)
  })

  test('T3-8: the tooltip numbers give the refund, 0 without the talent and 2c (20 units) with it', () => {
    expect(skillNumbers(10).overheadSlam.refund).toBe(0)
    expect(skillNumbers(10, ['overhead_slam_refund']).overheadSlam.refund).toBe(20)
  })
})


// 특성 4 tilling_double_rage(2026-12-15 합의): 플레이어가 Tilling의 균열 안에 서 있는 동안 Brutal Swing이 맞힌 한 명당
// 분노가 2배(5 → 10)다. 서 있는 것은 플레이어의 칸이고 몬스터가 아니다. 한 번에 맞는 수의 상한 5는 그대로지만, 2배라서
// 균열 안에서는 5명이 한 번에 5c를 채운다(스펙 노트의 "항상 두 번"은 균열 밖의 이야기가 된다). 분노 상한 5c는 그대로 적용된다.
describe('talent tilling_double_rage — Brutal Swing makes double Rage inside the rift (T4)', () => {
  // 플레이어는 (5, 4). 균열은 (x, y) 중심 3×3으로 틱 0~150 동안 켜져 있다.
  const riftAt = (state, x, y) => ({ ...state, tilling: { endTick: 150, readyTick: 300, x, y } })
  const doubling = (state) => ({ ...state, talents: ['tilling_double_rage'] })
  const SIX = [[5, 3], [5, 4], [5, 5], [6, 3], [6, 4], [6, 5]]
  const specsOf = (count) => SIX.slice(0, count).map(([x, y]) => ({ x, y }))
  const rageOf = (state) => castSwing(state).rage

  test('T4-1: without the talent a swing inside the rift makes 0.5c per target', () => {
    expect(rageOf(riftAt(swingWith(specsOf(1)), 5, 4))).toBe(5)
  })

  test('T4-2: with the talent inside the rift each target gives 1c — 1, 3 and 5 targets make 1c, 3c and 5c', () => {
    for (const [count, rage] of [[1, 10], [3, 30], [5, 50]]) {
      expect(rageOf(doubling(riftAt(swingWith(specsOf(count)), 5, 4)))).toBe(rage)
    }
  })

  test('T4-3: with the talent but no rift each target gives 0.5c', () => {
    expect(rageOf(doubling(swingWith(specsOf(3))))).toBe(15)
  })

  test('T4-4: with the talent a swing on the tick the rift ends is single', () => {
    const ended = { ...doubling(riftAt(swingWith(specsOf(3)), 5, 4)), tick: 150 }

    expect(rageOf(ended)).toBe(15)
  })

  test('T4-5: the rift edge counts — a rift centered one tile away doubles, two tiles away does not', () => {
    expect(rageOf(doubling(riftAt(swingWith(specsOf(2)), 6, 4)))).toBe(20)
    expect(rageOf(doubling(riftAt(swingWith(specsOf(2)), 7, 4)))).toBe(10)
  })

  test('T4-6: monsters standing in the rift do not count when the player stands outside it', () => {
    // 균열 (7, 4)는 x 6~8을 덮는다. 쥐는 (6, 4)에 있지만 플레이어 (5, 4)는 균열 밖이다.
    expect(rageOf(doubling(riftAt(swingWith([{ x: 6, y: 4 }]), 7, 4)))).toBe(5)
  })

  test('T4-7: Rage stops at 5c — 3.5c plus two doubled targets would be 5.5c and gives 5c (single would give 4.5c)', () => {
    const state = { ...doubling(riftAt(swingWith(specsOf(2)), 5, 4)), rage: 35 }

    expect(rageOf(state)).toBe(50)
  })

  test('T4-8: a swing that hits nobody makes no Rage, even in the rift', () => {
    expect(rageOf(doubling(riftAt(swingWith([{ x: 9, y: 4 }]), 5, 4)))).toBe(0)
  })

  test('T4-9: only Brutal Swing doubles — Furious Thrust in the rift still makes 1c', () => {
    // skillReady는 플레이어를 (9, 4)에 세운다. 균열도 거기에 둔다.
    const state = doubling(riftAt(skillReady(), 9, 4))
    const after = combatReducer(state, { type: 'useSkill', skill: 'furiousThrust' })

    expect(after.rage).toBe(10)
  })

  test('T4-10: another talent gives no doubling', () => {
    const other = { ...riftAt(swingWith(specsOf(3)), 5, 4), talents: ['overhead_slam_refund'] }

    expect(rageOf(other)).toBe(15)
  })

  test('T4-11: the tooltip numbers give the rift Rage per target, null without the talent and 10 with it', () => {
    expect(skillNumbers(10).brutalSwing.riftRageGain).toBeNull()
    expect(skillNumbers(10, ['tilling_double_rage']).brutalSwing.riftRageGain).toBe(10)
  })
})


// 특성 5 spender_always_crit(2026-12-16 합의): 5c Overhead Slam은 항상 치명타다. 범위는 Slam만이고 Whirling Slash는 빠진다.
// 강제여도 시드 난수는 한 번 뽑고 결과만 덮어써서, 특성 유무와 상관없이 이후 난수열이 같다. 시드가 없으면 굴림 없이 강제만 적용된다.
describe('talent spender_always_crit — Overhead Slam at 5c always crits (T5)', () => {
  const slam = (state) => combatReducer(state, { type: 'useSkill', skill: 'overheadSlam' })
  const withRage = (state, rage) => ({ ...state, rage })
  const alwaysCritting = (state) => ({ ...state, talents: ['spender_always_crit'] })
  // 자연 굴림이 절대 성공하지 않는다(확률이 음수). 강제 치명타가 아니면 치명타가 나올 수 없는 조건이다.
  const neverRolls = (state) => ({ ...state, playerCrit: 0, playerCritBonus: -1, rngState: 1 })
  const slamHit = (state) => state.events.find((e) => e.type === 'damage' && e.ability === 'overheadSlam')

  test('T5-1: with the talent a 5c Slam crits even when the natural roll cannot — 1400 and crit:true', () => {
    const after = slam(alwaysCritting(neverRolls(withRage(skillReady(2000), 50))))

    expect(slamHit(after).crit).toBe(true)
    expect(slamHit(after).amount).toBe(1400)
    expect(after.monsters[0].hp).toBe(600)
  })

  test('T5-2: with the talent 1c to 4c Slams are not forced to crit', () => {
    for (const rage of [10, 20, 30, 40]) {
      const hit = slamHit(slam(alwaysCritting(neverRolls(withRage(skillReady(), rage)))))

      expect(hit.crit).toBe(false)
      expect(hit.amount).toBe((rage / 10) * 140)
    }
  })

  test('T5-3: without the talent a 5c Slam is not forced to crit', () => {
    const hit = slamHit(slam(neverRolls(withRage(skillReady(), 50))))

    expect(hit.crit).toBe(false)
    expect(hit.amount).toBe(700)
  })

  test('T5-4: without a seed a 5c Slam still crits with the talent, and never without it', () => {
    const seedless = (state) => ({ ...state, rngState: null })

    expect(slamHit(slam(alwaysCritting(seedless(withRage(skillReady(), 50))))).crit).toBe(true)
    expect(slamHit(slam(seedless(withRage(skillReady(), 50)))).crit).toBe(false)
  })

  test('T5-5: the forced crit still draws once, so the random sequence matches a Slam without the talent', () => {
    const base = neverRolls(withRage(skillReady(), 50))

    expect(slam(alwaysCritting(base)).rngState).toBe(slam(base).rngState)
    expect(slam(base).rngState).not.toBe(base.rngState)
  })

  test('T5-6: the crit deals exactly twice the plain damage, rounded once, with armor and the cooldown multiplier', () => {
    const armored = (state) => ({
      ...state,
      playerAttackPower: 13,
      monsters: state.monsters.map((m) => ({ ...m, armor: 300 })),
    })
    const plain = slamHit(slam(armored(neverRolls(withRage(skillReady(), 50))))).amount
    const forced = slamHit(slam(alwaysCritting(armored(neverRolls(withRage(skillReady(), 50)))))).amount

    // 반올림을 한 번만 하므로 비치명타의 2배와 최대 1 차이가 난다(두 번 반올림하면 더 벌어질 수 있다).
    expect(plain).toBeGreaterThan(0)
    expect(Math.abs(forced - plain * 2)).toBeLessThanOrEqual(1)
  })

  test('T5-7: together with overhead_slam_refund a 5c Slam both crits and gives back 2c', () => {
    const both = { ...alwaysCritting(neverRolls(withRage(skillReady(), 50))), talents: ['spender_always_crit', 'overhead_slam_refund'] }
    const after = slam(both)

    expect(slamHit(after).crit).toBe(true)
    expect(after.rage).toBe(20)
  })

  test('T5-8: Furious Thrust and Brutal Swing are not forced to crit', () => {
    const base = alwaysCritting(neverRolls(withRage(skillReady(), 50)))
    const thrust = combatReducer(base, { type: 'useSkill', skill: 'furiousThrust' })

    expect(thrust.events.find((e) => e.type === 'damage' && e.ability === 'furiousThrust').crit).toBe(false)
    expect(castSwing(alwaysCritting(neverRolls(swingWith([{ x: 6, y: 4 }])))).events.find((e) => e.type === 'damage').crit).toBe(false)
  })

  test('T5-9: another talent does not force a crit', () => {
    const other = { ...neverRolls(withRage(skillReady(), 50)), talents: ['overhead_slam_refund'] }

    expect(slamHit(slam(other)).crit).toBe(false)
  })

  test('T5-10: a 5c Whirling Slash is not forced to crit, neither its channel ticks nor its bleed', () => {
    const state = alwaysCritting(neverRolls(spinWith([{ x: 6, y: 4, hp: 100000 }], { rage: 50, targetId: 0 })))
    const hits = playerHitsOver(castSpin(state), 60)

    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((e) => e.crit === false)).toBe(true)
  })

  test('T5-11: the tooltip numbers tell whether the 5c Slam always crits', () => {
    expect(skillNumbers(10).overheadSlam.alwaysCrit).toBe(false)
    expect(skillNumbers(10, ['spender_always_crit']).overheadSlam.alwaysCrit).toBe(true)
  })
})


// 원거리 몹(Seedspitter)의 씨앗 난사와 차단 스킬 Cork It (2026-12-16). 케이스는 docs/test-plan.md의 VL·CI다.
// 시각은 틱이다(10틱 = 1초). aggro한 채로 시작하면 1틱에 첫 시전이 21틱으로 잡히고, 26틱부터 3틱마다 한 발씩
// 아홉 발을 쏜 뒤 51틱에 스스로 멈춘다. 다음 시전은 시작에서 8초 뒤인 101틱이다.
const SPITTER = { monsterTemplateId: 6, hp: 750, armor: 0, autoAttack: 10, autoAttackSeconds: 2, isRanged: true }

// 플레이어를 (20, 4)에 두고, 씨뱉이를 spots의 칸마다 하나씩 aggro한 상태로 세운다.
function spitters(spots, { tier = 1, stats, changes = {} } = {}) {
  const state = createInitialState(
    [SPITTER],
    [{ packNumber: 1, monsterTemplateId: 6, amount: spots.length }],
    true,
    tier,
    stats,
  )
  return {
    ...state,
    player: { x: 20, y: 4, facing: 'right' },
    monsters: state.monsters.map((m, i) => ({ ...m, ...spots[i], aggro: true, ...changes })),
  }
}

const corkIt = (state) => combatReducer(state, { type: 'useSkill', skill: 'corkIt' })

// n틱을 흘리며 ability가 같은 사건을 [틱, 사건]으로 모은다.
function eventsOver(state, n, type, ability) {
  let next = state
  const found = []
  for (let i = 0; i < n; i++) {
    next = combatReducer(next, { type: 'tick' })
    for (const e of next.events) {
      if (e.type === type && e.ability === ability) found.push({ tick: next.tick, ...e })
    }
  }
  return found
}

describe('combatReducer — the ranged volley (seam VL)', () => {
  test('VL1: it holds its tile 8 away and walks in only from farther', () => {
    const near = runTicks(spitters([{ x: 28, y: 4 }]), 40)
    const far = runTicks(spitters([{ x: 31, y: 4 }]), 40)

    expect(near.monsters[0].x).toBe(28)
    expect(far.monsters[0].x).toBe(28)
  })

  test('VL2: its auto-attack reaches 8 tiles, stops while it casts and resumes between casts', () => {
    const hits = eventsOver(spitters([{ x: 28, y: 4 }]), 101, 'damage', 'autoAttack')

    // 1틱에 한 번, 21~50틱은 시전이라 없고, 멈춘 51틱부터 2초마다.
    expect(hits.map((e) => e.tick)).toEqual([1, 51, 71, 91])
    expect(hits[0].amount).toBe(10)
  })

  test('VL2b: only an auto-attack from farther than a tile is marked as a shot', () => {
    const [far] = eventsOver(spitters([{ x: 28, y: 4 }]), 1, 'damage', 'autoAttack')
    const [near] = eventsOver(spitters([{ x: 21, y: 4 }]), 1, 'damage', 'autoAttack')

    expect(far.shot).toBe(true)
    expect(near).not.toHaveProperty('shot')
  })

  test('VL3: the cast starts 2 s after aggro, ends by itself after 3 s and repeats every 8 s', () => {
    const casts = eventsOver(spitters([{ x: 23, y: 4 }]), 200, 'cast', 'volley')

    expect(casts.map((e) => e.tick)).toEqual([21, 101, 181])
    expect(casts[0].source).toBe(0)
    expect(runTicks(spitters([{ x: 23, y: 4 }]), 50).monsters[0].volley).not.toBeNull()
    expect(runTicks(spitters([{ x: 23, y: 4 }]), 51).monsters[0].volley).toBeNull()
  })

  test('VL4: from 0.5 s into the cast it fires 25 every 0.3 s, nine shots in all', () => {
    const hits = eventsOver(spitters([{ x: 23, y: 4 }]), 100, 'damage', 'volley')

    expect(hits.map((e) => e.tick)).toEqual([26, 29, 32, 35, 38, 41, 44, 47, 50])
    expect(hits[0]).toMatchObject({ amount: 25, source: 0, target: 'player' })
  })

  test('VL4b: tier, armor and Raging apply to each shot', () => {
    const tierTwo = eventsOver(spitters([{ x: 23, y: 4 }], { tier: 2 }), 26, 'damage', 'volley')
    const armored = eventsOver(
      spitters([{ x: 23, y: 4 }], { stats: { attackPower: 10, maxHp: 2000, armor: 1000, crit: 0 } }),
      26,
      'damage',
      'volley',
    )
    const raging = eventsOver(spitters([{ x: 23, y: 4 }], { changes: { enraged: true } }), 26, 'damage', 'volley')

    // 25 × 1.08 = 27, 방어 1000이면 절반(12.5 → 13), 분노면 두 배.
    expect(tierTwo[0].amount).toBe(27)
    expect(armored[0].amount).toBe(13)
    expect(raging[0].amount).toBe(50)
  })

  test('VL5: once started it keeps firing however far the player walks, and the caster stands still', () => {
    const started = runTicks(spitters([{ x: 28, y: 4 }]), 21)
    const gone = { ...started, player: { x: 5, y: 4, facing: 'left' } }

    expect(runTicks(gone, 20).monsters[0].x).toBe(28)
    expect(eventsOver(gone, 11, 'damage', 'volley').map((e) => e.tick)).toEqual([26, 29, 32])
  })

  test('VL6: killing the caster mid-cast stops it', () => {
    const started = runTicks(spitters([{ x: 21, y: 4 }, { x: 40, y: 4 }], { changes: { hp: 1 } }), 21)
    const killed = combatReducer({ ...started, targetId: 0 }, { type: 'useSkill', skill: 'furiousThrust' })

    expect(killed.monsters.map((m) => m.id)).toEqual([1])
    expect(eventsOver(killed, 30, 'damage', 'volley')).toEqual([])
  })

  test('VL7: out of range when the cast is due, it walks in first', () => {
    const casts = eventsOver(spitters([{ x: 33, y: 4 }]), 40, 'cast', 'volley')

    // 13칸에서 4틱마다 한 칸. 8칸이 되는 것은 20틱이고, 첫 시전 시각 21틱에는 이미 안에 있다.
    expect(casts.map((e) => e.tick)).toEqual([21])

    // 더 멀면 시각이 지나도 시전하지 않고, 8칸에 들어온 틱에 시작한다(32칸 → 8칸은 96틱).
    const late = eventsOver(spitters([{ x: 52, y: 4 }]), 100, 'cast', 'volley')
    expect(late.map((e) => e.tick)).toEqual([96])
  })

  test('VL8: a sleeping spitter never casts', () => {
    const state = spitters([{ x: 28, y: 4 }], { changes: { aggro: false } })

    expect(eventsOver(state, 100, 'cast', 'volley')).toEqual([])
    // 사거리 8이 aggro 반경 5보다 넓다. 자는 몹은 평타도 쏘지 않는다.
    expect(eventsOver(state, 100, 'damage', 'autoAttack')).toEqual([])
  })
})

describe('combatReducer — Cork It (seam CI)', () => {
  // 시전이 시작된 직후(21틱). 첫 몹은 오른쪽에 붙어 있다.
  const casting = (spots = [{ x: 21, y: 4 }]) => runTicks(spitters(spots), 21)

  test('CI1: it cancels an adjacent cast and cools down 10 s', () => {
    const after = corkIt(casting())

    expect(after.monsters[0].volley).toBeNull()
    expect(after.corkIt.readyTick).toBe(121)
    expect(after.events.filter((e) => e.type === 'interrupt')).toMatchObject([
      { source: 'player', target: 0, ability: 'corkIt' },
    ])
    expect(eventsOver(after, 30, 'damage', 'volley')).toEqual([])
  })

  test('CI2: the next cast still comes on the 8 s beat', () => {
    const interrupted = corkIt(casting())

    expect(eventsOver(interrupted, 170, 'cast', 'volley').map((e) => e.tick)).toEqual([101, 181])
    expect(eventsOver(interrupted, 88, 'damage', 'volley').map((e) => e.tick)).toEqual([106, 109])
  })

  test('CI3: with two adjacent casters it takes the target, else the one firing longest', () => {
    const both = casting([{ x: 21, y: 4 }, { x: 19, y: 4 }])
    const targeted = corkIt({ ...both, targetId: 1 })

    expect(targeted.monsters.map((m) => m.volley !== null)).toEqual([true, false])
    expect(targeted.targetId).toBe(1)

    const [first, second] = both.monsters
    const longest = corkIt({
      ...both,
      monsters: [first, { ...second, volley: { ...second.volley, startTick: second.volley.startTick - 5 } }],
    })
    expect(longest.monsters.map((m) => m.volley !== null)).toEqual([true, false])
    expect(longest.targetId).toBeNull()
  })

  test('CI4: with nothing adjacent casting, the cooldown is still spent', () => {
    const twoAway = corkIt(casting([{ x: 22, y: 4 }]))
    expect(twoAway.monsters[0].volley).not.toBeNull()
    expect(twoAway.corkIt.readyTick).toBe(121)
    expect(twoAway.events.filter((e) => e.type === 'interrupt')).toEqual([])

    const idle = corkIt(spitters([{ x: 21, y: 4 }]))
    expect(idle.corkIt.readyTick).toBe(100)

    expect(corkIt(emptyCorridor()).corkIt.readyTick).toBe(100)
  })

  test('CI5: on cooldown it does nothing', () => {
    const cooling = { ...casting(), corkIt: { readyTick: 200 } }

    expect(corkIt(cooling)).toBe(cooling)
  })

  test('CI6: it ignores the GCD and a channel, and costs no Rage', () => {
    const busy = {
      ...casting(),
      rage: 30,
      gcdReadyTick: 28,
      channel: { ticksLeft: 3, nextTickTick: 25 },
      queuedSkill: 'furiousThrust',
    }
    const after = corkIt(busy)

    expect(after.monsters[0].volley).toBeNull()
    expect(after).toMatchObject({ rage: 30, gcdReadyTick: 28, queuedSkill: 'furiousThrust' })
    expect(after.channel).toEqual(busy.channel)
  })

  test('CI7: a closed gate ignores it, and the practice Reset clears the cooldown', () => {
    const gated = createInitialState([], [], false)
    expect(corkIt(gated)).toBe(gated)

    const dummy = createInitialState([{ ...SPITTER, isRanged: false, dummy: true }], [
      { packNumber: 1, monsterTemplateId: 6, amount: 1 },
    ])
    const reset = combatReducer(corkIt(dummy), { type: 'reset' })
    expect(reset.corkIt.readyTick).toBe(0)
  })

  test('CI8: the tooltip number is the 10 s cooldown', () => {
    expect(skillNumbers(10).corkIt).toEqual({ cooldownTicks: 100 })
  })
})

// 보스의 뿌리 흡수 (2026-12-16 J). 3단부터, 등장 13초 뒤 첫 시전, 20초마다 4초 채널. 1초마다 최대 체력의 3%를
// 회복하면서 보스 피해가 6%씩 쌓인다(최대 16). 끊어도 쌓인 것은 남는다. 시각은 보스가 등장한 틱을 0으로 센다.
//
// 3단 보스: 체력 2400 × 1.08² = 2799, 한 번 회복 2799 × 3% = 84, 평타 20 × 1.08² = 23, 돌진 300 × 1.08² = 350.
function drainBossAt(player, { tier = 3, overrides = {} } = {}) {
  const state = rootsBossAt(player, { tier })
  return {
    ...state,
    monsters: state.monsters.map((m) => ({
      ...m, hp: 1000, nextAttackTick: 100000, nextDrainTick: 130, nextRootsTick: m.hasRoots ? 100000 : undefined,
      ...overrides,
    })),
  }
}

describe('combatReducer — the boss drains (seam RD)', () => {
  const beside = { x: 22, y: 4 }

  test('RD1: only tier 3 and above drains', () => {
    expect(bossMechanicsFor(2)).toEqual(['charge'])
    expect(bossMechanicsFor(3)).toEqual(['charge', 'drain'])
    expect(bossMechanicsFor(5)).toEqual(['charge', 'roots', 'drain'])

    const low = rootsBossAt(beside, { tier: 2, overrides: { nextDrainTick: undefined } })
    expect(low.monsters[0].hasDrain).toBe(false)
    expect(rootsBossAt(beside, { tier: 3, overrides: { nextDrainTick: undefined } }).monsters[0].hasDrain).toBe(true)
  })

  test('RD2: the first cast comes 13 s after the boss appears, lasts 4 s and repeats every 20 s', () => {
    const casts = eventsOver(drainBossAt(beside), 340, 'cast', 'drain')
    expect(casts.map((e) => e.tick)).toEqual([130, 330])
    expect(runTicks(drainBossAt(beside), 169).monsters[0].drain).not.toBeNull()
    expect(runTicks(drainBossAt(beside), 170).monsters[0].drain).toBeNull()
  })

  test('RD3: it heals 3% of its health each second, up to the maximum', () => {
    const state = drainBossAt(beside)

    expect(runTicks(state, 139).monsters[0].hp).toBe(1000)
    expect(runTicks(state, 140).monsters[0].hp).toBe(1084)
    expect(runTicks(state, 170).monsters[0].hp).toBe(1336)
    expect(runTicks(state, 250).monsters[0].hp).toBe(1336)
    expect(runTicks(drainBossAt(beside, { overrides: { hp: 2790 } }), 140).monsters[0].hp).toBe(2799)
  })

  test('RD4: each second of the channel adds a stack, sixteen at most', () => {
    const state = drainBossAt(beside)

    expect(runTicks(state, 139).monsters[0].empower).toBe(0)
    expect(runTicks(state, 140).monsters[0].empower).toBe(1)
    expect(runTicks(state, 170).monsters[0].empower).toBe(4)
    expect(runTicks(state, 370).monsters[0].empower).toBe(8)
    // 첫 틱만 first다. 화면이 시전마다 느낌표와 소리를 한 번만 내는 데 쓴다.
    expect(eventsOver(state, 170, 'empower')).toMatchObject(
      [1, 2, 3, 4].map((stacks) => ({ source: 1, stacks, first: stacks === 1 })),
    )
    expect(runTicks(drainBossAt(beside, { overrides: { empower: 15 } }), 170).monsters[0].empower).toBe(16)
  })

  test('RD5: Cork It beside the body stops the heal and keeps the stacks already gained', () => {
    const stopped = corkIt(runTicks(drainBossAt(beside), 145))

    expect(stopped.monsters[0].drain).toBeNull()
    expect(stopped.events.filter((e) => e.type === 'interrupt')).toMatchObject([{ target: 1 }])
    expect(runTicks(stopped, 100).monsters[0]).toMatchObject({ hp: 1084, empower: 1 })
    // 첫 틱 전에 끊으면 하나도 안 쌓인다.
    expect(runTicks(corkIt(runTicks(drainBossAt(beside), 135)), 100).monsters[0]).toMatchObject({ hp: 1000, empower: 0 })
    expect(eventsOver(stopped, 200, 'cast', 'drain').map((e) => e.tick)).toEqual([330])

    // 시전이 시작된 뒤에 한 칸 물러선다. 처음부터 떨어져 서면 보스가 걸어와 붙는다.
    const tooFar = corkIt(movePlayerTo(runTicks(drainBossAt(beside), 145), 23, 4))
    expect(tooFar.monsters[0].drain).not.toBeNull()
  })

  test('RD6: each stack adds 6% to every hit of the boss', () => {
    const swing = drainBossAt(beside, { overrides: { empower: 10, nextAttackTick: 0, nextDrainTick: 100000 } })
    expect(eventsOver(swing, 1, 'damage', 'autoAttack').map((e) => e.amount)).toEqual([37])

    const charge = drainBossAt(beside, { overrides: { empower: 5, nextChargeTick: 1, nextDrainTick: 100000 } })
    expect(eventsOver(charge, 21, 'damage', 'charge').map((e) => e.amount)).toEqual([455])
  })

  test('RD7: while draining it neither walks nor swings', () => {
    const state = drainBossAt(beside, { overrides: { nextAttackTick: 0 } })
    const hits = eventsOver(state, 190, 'damage', 'autoAttack')
    expect(hits.map((e) => e.tick)).toEqual([1, 21, 41, 61, 81, 101, 121, 170, 190])

    const left = movePlayerTo(runTicks(drainBossAt(beside), 131), 40, 4)
    expect(runTicks(left, 30).monsters[0].x).toBe(20)
  })

  test('RD8: the charge and roots wait for the channel to end', () => {
    const charge = drainBossAt(beside, { overrides: { nextChargeTick: 140 } })
    expect(eventsOver(charge, 200, 'cast', 'charge').map((e) => e.tick)).toEqual([171])

    const roots = drainBossAt(beside, { tier: 5, overrides: { nextRootsTick: 140 } })
    expect(eventsOver(roots, 200, 'cast', 'roots').map((e) => e.tick)).toEqual([171])
  })

  // 둘 다 채널에 밀리면 끝난 직후 같은 틱에 겹쳐서, 돌진선과 원 세 개를 한꺼번에 피해야 했다.
  test('RD8b: a charge and roots held by the same channel do not warn together', () => {
    const held = drainBossAt(beside, { tier: 5, overrides: { nextChargeTick: 140, nextRootsTick: 140 } })

    expect(eventsOver(held, 200, 'cast', 'charge').map((e) => e.tick)).toEqual([171])
    expect(eventsOver(held, 200, 'cast', 'roots').map((e) => e.tick)).toEqual([191])
  })

  test('RD9: the channel waits for a charge or roots warning to land', () => {
    const charge = drainBossAt(beside, { overrides: { nextChargeTick: 120 } })
    expect(eventsOver(charge, 160, 'cast', 'drain').map((e) => e.tick)).toEqual([140])

    const roots = drainBossAt(beside, { tier: 5, overrides: { nextRootsTick: 120 } })
    expect(eventsOver(roots, 160, 'cast', 'drain').map((e) => e.tick)).toEqual([140])
  })
})
