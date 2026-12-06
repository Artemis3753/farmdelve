import { useEffect, useRef } from 'react'
import { pickShake, replaces, SHAKE_MS, shakeOffset } from './shake.js'
import { prefersReducedMotion } from './reducedMotion.js'
import { slowedNow } from './slowMotion.js'

// 큰 타격에 frameRef의 요소(복도 틀)를 짧게 흔든다. 계산은 shake.js, 여기는 사건을 받아 요소에 쓰는 일이다.
//
// 매 프레임 값을 쓰는 곳이 React state가 아니라 요소의 style인 이유: state로 두면 흔들리는 200ms 동안
// 화면 전체가 프레임마다 다시 렌더된다. useMotions가 격자를 미는 것과 같은 방식이다.
// 시각은 다른 그림 레이어와 같은 slowedNow를 거친다 — 보스를 잡은 뒤 느려지는 동안 흔들림도 같이 느려진다.
export function useShake({ events, monsters, scale, frameRef, slowFromRef }) {
  // 이미 본 사건의 번호. 렌더가 다시 일어나도 같은 사건이 흔들림을 또 일으키지 않게 하는 장부다.
  const lastSeqRef = useRef(-1)
  // 보스의 id. 보스가 죽은 렌더에서는 이미 monsters에서 지워져 있어서, 살아 있을 때 적어 둔다.
  const bossIdRef = useRef(null)
  // 돌고 있는 흔들림 하나. 겹치면 하나만 남기므로 목록이 아니라 한 칸이다.
  const runRef = useRef(null)
  const frameIdRef = useRef(0)

  useEffect(() => {
    const fresh = events.filter((event) => event.seq > lastSeqRef.current)
    if (fresh.length > 0) lastSeqRef.current = fresh.at(-1).seq

    const shake = pickShake(fresh, bossIdRef.current)
    bossIdRef.current = monsters.find((m) => m.reach)?.id ?? bossIdRef.current

    // 움직임을 줄이는 설정이면 흔들지 않는다. 사건 장부는 위에서 이미 갱신했으므로 나중에 설정을 바꿔도 옛 사건이 터지지 않는다.
    if (shake === null || prefersReducedMotion()) return

    const now = slowedNow(performance.now(), slowFromRef.current)
    const running = runRef.current
    if (!replaces(running, running === null ? 0 : now - running.start, shake.power)) return
    runRef.current = { start: now, power: shake.power, seed: shake.seed, scale }

    // 이미 도는 루프가 있으면 새로 만들지 않는다. 루프는 runRef를 매 프레임 읽어서 갈아치운 것을 그대로 따른다.
    if (frameIdRef.current === 0) frameIdRef.current = requestAnimationFrame(loop)

    function loop() {
      const frame = frameRef.current
      const run = runRef.current
      const elapsed = slowedNow(performance.now(), slowFromRef.current) - run.start
      if (frame === null || elapsed >= SHAKE_MS) {
        // 끝나면 transform을 비운다. 0px translate를 남겨 두면 복도 틀이 계속 별도 층으로 합성된다.
        if (frame !== null) frame.style.transform = ''
        runRef.current = null
        frameIdRef.current = 0
        return
      }
      const { x, y } = shakeOffset(elapsed, run.power, run.seed, run.scale, window.devicePixelRatio || 1)
      frame.style.transform = x === 0 && y === 0 ? '' : `translate(${x}px, ${y}px)`
      frameIdRef.current = requestAnimationFrame(loop)
    }
  }, [events, monsters, scale, frameRef, slowFromRef])

  // 화면을 떠날 때 루프를 멈춘다. 위 effect의 정리 함수로 두면 틱마다(events가 바뀔 때마다) 흔들림이 끊긴다.
  useEffect(
    () => () => {
      cancelAnimationFrame(frameIdRef.current)
      frameIdRef.current = 0
    },
    [],
  )
}
