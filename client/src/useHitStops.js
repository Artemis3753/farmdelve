import { useLayoutEffect, useRef } from 'react'
import { HIT_STOP_MS, hasHeavyHit, pruneStops } from './hitStop.js'
import { prefersReducedMotion } from './reducedMotion.js'

// 사건 목록을 보고 무거운 한 방이 있으면 멈춤 목록(hitStop.js)에 하나 더한다. 목록은 렌더가 아니라 매 프레임
// 그림 레이어들이 읽으므로 ref에 둔다(slowFromRef와 같은 이유).
//
// useLayoutEffect인 이유: 그림 레이어들이 사건을 받아 이펙트의 시작 시각을 적는 것이 같은 커밋의 레이아웃
// effect다. 멈춤을 페인트 뒤로 미루면 그 사이 한 프레임이 멈춤 없이 그려질 수 있다. 자식 effect가 먼저 돌아서
// 시작 시각이 멈춤 시각보다 몇 ms 이르지만, 시계가 연속이라 이펙트는 그만큼 진행한 채로 멈출 뿐이다.
//
// 사건은 틱마다 비워졌다가 다음 틱까지 남아 여러 번 렌더로 들어오므로(EffectLayer와 같다), 처리한 번호를 ref에
// 적어 같은 사건으로 두 번 멈추지 않는다.
export function useHitStops(events) {
  const stopsRef = useRef([])
  const lastSeqRef = useRef(-1)

  useLayoutEffect(() => {
    const heavy = hasHeavyHit(events, lastSeqRef.current)
    if (events.length > 0) lastSeqRef.current = Math.max(lastSeqRef.current, events.at(-1).seq)
    // 움직임을 줄이는 설정이면 멈추지 않는다. 장부(lastSeqRef)는 위에서 이미 갱신했으므로 설정을 바꿔도 옛 사건이 터지지 않는다.
    if (!heavy || prefersReducedMotion()) return
    const at = performance.now()
    stopsRef.current = pruneStops([...stopsRef.current, { at, duration: HIT_STOP_MS }], at)
  }, [events])

  return stopsRef
}
