import { useCallback, useEffect, useRef, useState } from 'react'
import { KEY_DIRECTIONS } from './moveKeys.js'

// 한 칸을 걷는 시간. 던전(0.4초)보다 빠르다 — 홈과 단수 방에는 피할 것이 없어서 느리면 기다리는 시간이 될 뿐이다.
export const STEP_MS = 180

// 칸을 걸어 다니는 화면(홈, 단수 방)의 걷기. 키를 읽고, 걸음 간격을 지키고, 지금 자리를 돌려준다. 어디에 설 수
// 있는지는 step(player, direction)이 정한다.
//
// onStep(player)은 한 칸 옮겨 갈 때마다 불린다. true를 돌려주면 거기서 멈추고, resume(자리)을 부를 때까지 키를
// 받지 않는다 — 문을 밟은 뒤 더 걷거나 두 번 들어가지 않게 하려는 것이다.
//
// puffs는 걸음마다 떠난 칸에 이는 발먼지 목록이다({ id, x, y, direction }). 걷는 화면이 모두 이 훅을 쓰므로
// 여기서 만들면 화면마다 따로 챙길 필요가 없다. 떠난 칸을 아는 곳도 아래 걷기 루프뿐이다.
export function useWalk({ start, step, onStep }) {
  const [player, setPlayer] = useState(start)
  const [walking, setWalking] = useState(false)
  // 먼지 한 번(480ms)이 걸음 간격(STEP_MS)보다 길어서 여러 개가 동시에 떠 있다. 그래서 하나가 아니라 목록이다.
  const [puffs, setPuffs] = useState([])
  // 왔다 갔다 하면 같은 칸·같은 방향 먼지가 앞의 것이 끝나기 전에 또 생긴다. 자리로는 구별이 안 돼 순번을 붙인다.
  const nextPuffIdRef = useRef(0)

  const clearPuff = useCallback((id) => {
    setPuffs((prev) => prev.filter((puff) => puff.id !== id))
  }, [])

  // 걷기 루프가 읽을 최신 값들. 루프는 한 번 만든 함수가 계속 도는 것이라 state를 직접 보면 처음 값에 머문다.
  const playerRef = useRef(player)
  const stoppedRef = useRef(false)
  const callbacksRef = useRef({ step, onStep })
  useEffect(() => {
    callbacksRef.current = { step, onStep }
  })

  const resume = useCallback((spot) => {
    playerRef.current = spot
    setPlayer(spot)
    stoppedRef.current = false
  }, [])

  useEffect(() => {
    // 누르고 있는 방향들, 나중에 누른 것이 뒤. 맨 뒤로 걷고, 떼면 그 앞의 것으로 돌아간다.
    let held = []
    let nextStepAt = 0
    let frameId

    function loop(now) {
      frameId = requestAnimationFrame(loop)
      if (now < nextStepAt) return

      const direction = held.at(-1)
      if (!direction || stoppedRef.current) {
        setWalking(false)
        return
      }

      const before = playerRef.current
      const next = callbacksRef.current.step(before, direction)
      const moved = next.x !== before.x || next.y !== before.y
      setWalking(moved)
      // 벽을 밀고 있으면 매 프레임 같은 값이 나온다. 바뀐 것이 없으면 다시 그리지 않는다.
      if (!moved && next.facing === before.facing) return
      playerRef.current = next
      setPlayer(next)
      if (!moved) return

      // 움직임을 줄이라고 설정했으면 먼지를 아예 만들지 않는다. CSS로 애니메이션만 끄면 끝났다는 알림
      // (onAnimationEnd)이 오지 않아 목록에서 지워지지 않고 쌓인다.
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const puff = { id: nextPuffIdRef.current++, x: before.x, y: before.y, direction }
        setPuffs((prev) => [...prev, puff])
      }

      nextStepAt = now + STEP_MS
      if (callbacksRef.current.onStep(next)) {
        stoppedRef.current = true
        held = []
      }
    }

    function handleKeyDown(event) {
      // Cmd+A 같은 단축키는 브라우저의 것이다.
      if (event.metaKey || event.ctrlKey || event.altKey) return

      const direction = KEY_DIRECTIONS[event.code]
      if (!direction) return
      // 방향키는 기본으로 페이지를 스크롤하므로 막는다.
      event.preventDefault()
      if (event.repeat || stoppedRef.current) return
      held = [...held.filter((d) => d !== direction), direction]
    }

    function handleKeyUp(event) {
      const direction = KEY_DIRECTIONS[event.code]
      if (direction) held = held.filter((d) => d !== direction)
    }

    // 누른 채 다른 창으로 가면 keyup이 오지 않아 계속 걷는다.
    function handleBlur() {
      held = []
    }

    frameId = requestAnimationFrame(loop)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      cancelAnimationFrame(frameId)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [])

  return { player, walking, resume, puffs, clearPuff }
}
