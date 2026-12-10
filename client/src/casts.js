// 시전 트래커(2026-12-10, J 결정). 방금 써서 나간 스킬을 오래된 것부터 쌓아 둔다. 딜 미터처럼 규칙서(combat/rules.js)가
// 남기는 사건 목록을 밖에서 읽으므로 규칙서는 이 목록을 모른다. 사건 목록은 틱마다 비워져서 meteredReducer에서 부른다.

export const RECENT_CASTS_MAX = 5

// 액션 하나가 prev를 next로 바꾼 뒤의 목록. [{ seq, ability }]이고 뒤에 붙는 것이 최신이다.
//
// - cast 사건은 규칙서가 스킬이 실제로 나갈 때만 남긴다. 그래서 안 나간 입력을 따로 거를 필요가 없고, 선입력한 스킬은
//   누른 때가 아니라 나간 틱에 들어온다. 평타와 출혈은 cast 사건이 없다.
// - seq가 prev.nextEventSeq 이상인 것만 새 사건이다(meter.js와 같은 이유).
export function addToRecentCasts(recentCasts = [], prev, next) {
  const casts = next.events
    .filter((e) => e.seq >= prev.nextEventSeq && e.type === 'cast' && e.source === 'player')
    .map((e) => ({ seq: e.seq, ability: e.ability }))
  if (casts.length === 0) return recentCasts
  return [...recentCasts, ...casts].slice(-RECENT_CASTS_MAX)
}
