import { useLayoutEffect, useRef } from 'react'
import { cameraLeft, followAll, slideAt, snap } from './motion.js'
import { visualNow } from './hitStop.js'

// 몸들의 움직임 표를 상태에 맞춰 두고, DOM으로 그린 것(바닥 격자, 체력 막대, 클릭 영역)을 매 프레임 같은
// 자리로 민다. canvas 두 장은 돌려받은 motionsRef를 직접 읽는다.
//
// corridorRef는 격자, barnRef는 헛간 그림이다. heroLeft는 화면에서 주인공 칸의 왼쪽 끝(px), leftColumns는
// 격자가 주인공 왼쪽에 그려 둔 칸 수다. slowFromRef는 보스를 잡은 시각이다 — 시각은 모두 slowedNow를
// 거쳐서, 그 뒤 잠깐 느려지는 동안 미끄러짐도 같이 느려진다(slowMotion.js).
export function useMotions({ player, monsters, corridorRef, barnRef, heroLeft, leftColumns, step, slowFromRef, stopsRef }) {
  const motionsRef = useRef(new Map())
  // 격자의 맨 왼쪽 칸은 지금 상태의 player.x에 맞춰 그려져 있다. 그 값을 루프가 읽게 건넨다.
  const gridLeftRef = useRef(0)
  const stepRef = useRef(step)

  // useEffect가 아니라 useLayoutEffect인 이유: useEffect는 화면을 칠한 뒤에 돌 수 있다. 그러면 격자는 이미 한
  // 칸 옮겨 그려졌는데 표는 옛것인 프레임이 한 번 생겨서, 걸음마다 바닥이 한 칸 튀었다 돌아온다.
  useLayoutEffect(() => {
    // 표의 자리는 px이라 칸 크기가 바뀌면(창 크기 조절) 옛 값이 틀린다. 그대로 이으면 모두가 엉뚱한 곳에서
    // 미끄러져 오므로 새로 시작한다.
    if (stepRef.current !== step) {
      motionsRef.current = new Map()
      stepRef.current = step
    }
    motionsRef.current = followAll(motionsRef.current, player, monsters, step, visualNow(performance.now(), slowFromRef.current, stopsRef.current))
    gridLeftRef.current = player.x - leftColumns
  }, [player, monsters, step, leftColumns, slowFromRef, stopsRef])

  useLayoutEffect(() => {
    const corridor = corridorRef.current
    const barn = barnRef.current

    function place(realNow) {
      const now = visualNow(realNow, slowFromRef.current, stopsRef.current)
      const dpr = window.devicePixelRatio || 1
      const motions = motionsRef.current
      const camera = cameraLeft(motions, heroLeft, now, dpr)

      // transform이 아니라 left로 민다. transform을 주면 격자가 따로 쌓이는 층(stacking context)이 되어, 안의
      // 체력 막대가 z-index와 상관없이 몸 canvas 아래로 깔린다.
      corridor.style.left = `${gridLeftRef.current * step - camera}px`
      // 헛간은 안에 z-index를 겨룰 것이 없어서 transform으로 민다. 다시 그리지 않고 옮기기만 하므로 더 싸다.
      barn.style.transform = `translateX(${-camera}px)`

      // 막대와 클릭 영역은 규칙의 칸 안에 있으므로, 그려진 자리와의 차이만큼 민다. 매 프레임 다시 찾는 것은
      // 몬스터가 칸을 옮기면 React가 그 요소를 새로 만들기 때문이다.
      for (const el of corridor.querySelectorAll('[data-body]')) {
        const id = el.dataset.body === 'player' ? 'player' : Number(el.dataset.body)
        const motion = motions.get(id)
        const tile = slideAt(motion.tile, now)
        const dx = snap(tile.x, dpr) - motion.x * step
        const dy = snap(tile.y, dpr) - motion.y * step
        el.style.transform = dx === 0 && dy === 0 ? '' : `translate(${dx}px, ${dy}px)`
      }
    }

    // 첫 화면은 루프를 기다리지 않고 바로 맞춘다. 격자를 화면 밖까지 그려 둬서, 안 맞추면 처음 한 번 어긋나 보인다.
    place(performance.now())

    let frameId = requestAnimationFrame(function loop(now) {
      place(now)
      frameId = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(frameId)
  }, [corridorRef, barnRef, heroLeft, step, slowFromRef, stopsRef])

  return motionsRef
}
