// 딜 미터(2026-12-04, J 결정). 아래 띠 왼쪽에 DPS·총 피해·스킬별 막대를 띄우려고, 플레이어가 준 피해와 전투
// 시간을 쌓는다. 규칙서(combat/rules.js)는 미터를 모른다 — 규칙서가 남기는 사건 목록을 밖에서 읽어 더하기만 한다.
//
// 쌓는 곳은 리듀서다(J 결정 A). 사건 목록은 틱마다 비워져서, 화면이 두 변화를 한 번에 그리면 useEffect로는 그
// 사이 사건을 못 본다. 리듀서는 모든 액션을 하나씩 받으므로 빠지는 사건이 없다.
import { addToRecentCasts, updateStoppedCasts } from './casts.js'
import { combatReducer } from './combat/rules.js'

// 런을 시작할 때의 미터. DPS는 담지 않는다 — total과 combatTicks에서 화면이 나눈다. 같은 값을 두 곳에 두면
// 한쪽만 갱신됐을 때 어긋난다.
export const EMPTY_METER = {
  // 전투 틱 수. 틱이 시작할 때나 끝날 때 어그로 몬스터가 살아 있으면 센다(J 결정). 휴식 회복이 도는 틱은 빠지고,
  // 막타를 친 틱(끝나면 회복 틱이 되는)은 들어간다.
  combatTicks: 0,
  // 플레이어가 준 피해의 합. 치명타·출혈 포함, 사건에 적힌 실제로 깎은 양이다.
  total: 0,
  // total 가운데 치명타였던 양. 스킬 줄에도 그대로 들어 있는 피해를 한 번 더 센 것이라 total에 더하지 않는다
  // (2026-12-10 J 결정). 직접 타격과 출혈의 치명타를 함께 센다.
  critTotal: 0,
  // 스킬 id(사건의 ability) → 그 스킬로 준 피해의 합. 한 번도 맞히지 않은 스킬은 키가 없다.
  bySkill: {},
}

// 액션 하나가 prev를 next로 바꾼 뒤의 미터.
//
// - 사건은 seq가 prev.nextEventSeq 이상인 것만 센다. 스킬 액션은 이번 틱 목록에 덧붙이기만 해서, 목록을 통째로
//   세면 앞서 센 사건을 또 센다.
// - 전투 틱은 tick이 오른 액션에서만 센다.
function addToMeter(meter, prev, next) {
  const hits = next.events.filter(
    (e) => e.seq >= prev.nextEventSeq && e.type === 'damage' && e.source === 'player',
  )
  const bySkill = { ...meter.bySkill }
  for (const hit of hits) bySkill[hit.ability] = (bySkill[hit.ability] ?? 0) + hit.amount

  // 어그로 몬스터가 있는지는 휴식 회복(rules.js regenStep)과 같은 기준이다. 죽은 몬스터는 목록에서 빠지므로
  // "살아 있는"은 따로 볼 필요가 없다.
  const fighting = (state) => state.monsters.some((m) => m.aggro)
  const ticked = next.tick > prev.tick && (fighting(prev) || fighting(next))

  const sumOf = (list) => list.reduce((sum, hit) => sum + hit.amount, 0)
  const total = meter.total + sumOf(hits)
  const critTotal = meter.critTotal + sumOf(hits.filter((hit) => hit.crit))

  // 연습장은 시간을 첫 타격부터 마지막 타격까지로 센다(J 결정, 2026-12-05). 허수아비는 죽지 않아서 어그로 기준으로
  // 세면 손을 멈춘 뒤에도 시간이 흘러 DPS가 깎인다. 중간에 쉬었다 다시 치면 그 쉰 시간은 들어간다.
  if (next.monsters.some((m) => m.dummy)) {
    if (hits.length === 0) return meter
    const firstHitTick = meter.firstHitTick ?? next.tick
    // + 1은 첫 타격 틱도 세는 것이다(던전의 틱 세기와 같다).
    return { combatTicks: next.tick - firstHitTick + 1, total, critTotal, bySkill, firstHitTick }
  }

  return {
    combatTicks: meter.combatTicks + (ticked ? 1 : 0),
    total,
    critTotal,
    bySkill,
  }
}

// Dungeon의 useReducer에 넘기는 리듀서. 규칙서의 다음 상태에 미터를 갱신해 얹는다. 규칙서가 같은 객체를 돌려주면
// (죽은 뒤, 문이 닫혀 막힌 액션) 그대로 돌려준다 — 새 객체를 만들면 바뀐 것이 없는데 화면이 다시 그려진다.
export function meteredReducer(state, action) {
  const next = combatReducer(state, action)
  if (next === state) return state
  // 연습장의 Reset은 미터와 시전 트래커도 비운다. 허수아비가 없는 판의 reset은 위에서 같은 객체로 돌아간다.
  if (action.type === 'reset') return { ...next, meter: EMPTY_METER, recentCasts: [], stoppedCasts: [] }
  return {
    ...next,
    meter: addToMeter(state.meter, state, next),
    recentCasts: addToRecentCasts(state.recentCasts, state, next),
    stoppedCasts: updateStoppedCasts(state.stoppedCasts, state, next),
  }
}
