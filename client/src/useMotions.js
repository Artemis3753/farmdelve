import { useLayoutEffect, useRef } from 'react'
import { cameraLeft, followAll, slideAt, snap } from './motion.js'

// 몸들의 움직임 표를 상태에 맞춰 두고, DOM으로 그린 것(바닥 격자, 체력 막대, 클릭 영역)을 매 프레임 같은
// 자리로 민다. canvas 두 장은 돌려받은 motionsRef를 직접 읽는다.
//
// corridorRef는 격자, marginColumns는 화면 왼쪽 밖에 더 그린 칸 수다.
export function useMotions({ player, monsters, corridorRef, halfView, marginColumns, step }) {
  const motionsRef = useRef(new Map())
  // 격자의 맨 왼쪽 칸은 지금 상태의 player.x에 맞춰 그려져 있다. 그 값을 루프가 읽게 건넨다.
  const viewLeftRef = useRef(0)

  // useEffect가 아니라 useLayoutEffect인 이유: useEffect는 화면을 칠한 뒤에 돌 수 있다. 그러면 격자는 이미 한
  // 칸 옮겨 그려졌는데 표는 옛것인 프레임이 한 번 생겨서, 걸음마다 바닥이 한 칸(48px) 튀었다 돌아온다.
  useLayoutEffect(() => {
    motionsRef.current = followAll(motionsRef.current, player, monsters, step, performance.now())
    viewLeftRef.current = player.x - halfView
  }, [player, monsters, step, halfView])

  useLayoutEffect(() => {
    const corridor = corridorRef.current

    function place(now) {
      const dpr = window.devicePixelRatio || 1
      const motions = motionsRef.current
      const camera = cameraLeft(motions, halfView, step, now, dpr)

      // transform이 아니라 left로 민다. transform을 주면 격자가 따로 쌓이는 층(stacking context)이 되어, 안의
      // 체력 막대가 z-index와 상관없이 몸 canvas 아래로 깔린다.
      corridor.style.left = `${(viewLeftRef.current - marginColumns) * step - camera}px`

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
  }, [corridorRef, halfView, marginColumns, step])

  return motionsRef
}
