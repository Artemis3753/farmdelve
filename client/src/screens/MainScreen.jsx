import { useEffect, useRef, useState } from 'react'
import Leaderboard from '../components/Leaderboard.jsx'
import { KEY_DIRECTIONS } from '../moveKeys.js'
import { FRAME_SIZE, HERO_RISE } from '../sprites.js'
import { useScale } from '../useScale.js'
import {
  doorAt,
  nearMonument,
  spotOutside,
  stepInVillage,
  MONUMENT,
  VILLAGE_HEIGHT,
  VILLAGE_WIDTH,
} from '../village.js'
import './home.css'

// 메인 화면. 손그림의 18×10 격자를 걸어 다니고, 문 칸에 서면 그 건물로 들어간다. 마을 그림
// (art/Village.png)은 배경 한 장이고 어디가 벽인지는 village.js의 표가 정한다.
//
// 마우스로 들어가는 길은 없다(J 결정 2026-11-30). 여기 보이는 밭은 들어가는 문이지 작업대가 아니다 —
// 심고 거두는 일은 온실 안에서 한다(백로그 2026-08-26).

// 걷는 격자의 원래 크기(아트 px).
const VILLAGE_ART = { width: VILLAGE_WIDTH * FRAME_SIZE, height: VILLAGE_HEIGHT * FRAME_SIZE }

// 마을 그림(art/Village.png)은 격자보다 크다. 창의 비율이 격자와 달라도 둘레에 숲이 이어지게 하려는 것이다.
// margin은 격자의 왼쪽·위로 나간 폭(아트 px)이다.
const PICTURE = { width: 544, height: 352, marginLeft: 128, marginTop: 96 }

// 제목 간판의 왼쪽 위(아트 px, 격자 기준). 위쪽 여백이 모자란 창에서는 화면 안으로 내려온다. 그림 오른쪽에
// 그림자 3px이 있어서 그림의 가운데가 간판의 가운데가 아니다 — 가운데 정렬하지 않고 왼쪽을 준다.
const TITLE = { left: 97, top: -8 }

// 배율을 정할 때는 격자의 위아래로 제목이 나간 만큼을 더 본다. 격자만 재면 세로가 딱 맞는 창에서 여백이 0이 되어
// 제목이 기념비를 덮고 개울이 사라진다.
const FIT_ART = { width: VILLAGE_ART.width, height: VILLAGE_ART.height - 2 * TITLE.top }

// 한 칸을 걷는 시간. 던전(0.4초)보다 빠르다 — 마을에는 피할 것이 없어서 느리면 기다리는 시간이 될 뿐이다.
const STEP_MS = 180

// 한 칸을 미끄러지는 시간. 걸음 간격과 똑같으면 프레임이 조금 늦을 때마다 다 와서 멈칫하므로 조금 길게
// 잡는다(던전의 SLIDE_MS와 같은 이유).
const GLIDE_MS = STEP_MS + 30

function MainScreen({ enterError, lastDoor, onEnter }) {
  const [player, setPlayer] = useState(() => spotOutside(lastDoor))
  const [walking, setWalking] = useState(false)
  const [boardOpen, setBoardOpen] = useState(false)

  // 걷기 루프가 읽을 최신 자리. 루프는 한 번 만든 함수가 계속 도는 것이라 state를 직접 보면 처음 값에 머문다.
  const playerRef = useRef(player)
  const onEnterRef = useRef(onEnter)
  useEffect(() => {
    onEnterRef.current = onEnter
  })

  useEffect(() => {
    // 누르고 있는 방향들, 나중에 누른 것이 뒤. 맨 뒤로 걷고, 떼면 그 앞의 것으로 돌아간다.
    let held = []
    let nextStepAt = 0
    // 문을 밟은 뒤부터 화면이 바뀔 때까지. 그동안 더 걷거나 두 번 입장하지 않게 막는다.
    let entering = false
    let frameId
    let enterId

    function place(next) {
      playerRef.current = next
      setPlayer(next)
      // 기념비에서 멀어지면 순위판을 닫는다.
      if (!nearMonument(next.x, next.y)) setBoardOpen(false)
    }

    // 입장은 effect가 아니라 걸음에서 일어난다. effect에 두면 개발 모드의 StrictMode가 두 번 돌려서
    // 던전 런이 둘 생긴다(App의 handleEnterDungeon 설명과 같은 이유).
    function enter(door) {
      entering = true
      held = []
      // 문까지 걸어 들어가는 모습이 보이도록 한 걸음을 기다렸다 바꾼다.
      enterId = setTimeout(async () => {
        const entered = await onEnterRef.current(door.id)
        if (entered) return
        // 던전 입장이 거절되면 화면이 그대로 남는다. 문에서 물러나야 다시 들어갈 수 있다.
        place(spotOutside(door.id))
        entering = false
      }, STEP_MS)
    }

    function loop(now) {
      frameId = requestAnimationFrame(loop)
      if (now < nextStepAt) return

      const direction = held.at(-1)
      if (!direction || entering) {
        setWalking(false)
        return
      }

      const before = playerRef.current
      const next = stepInVillage(before, direction)
      const moved = next.x !== before.x || next.y !== before.y
      setWalking(moved)
      // 벽을 밀고 있으면 매 프레임 같은 값이 나온다. 바뀐 것이 없으면 다시 그리지 않는다.
      if (!moved && next.facing === before.facing) return
      place(next)
      if (!moved) return

      nextStepAt = now + STEP_MS
      const door = doorAt(next.x, next.y)
      if (door) enter(door)
    }

    function handleKeyDown(event) {
      // Cmd+A 같은 단축키는 브라우저의 것이다.
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.code === 'Escape') {
        setBoardOpen(false)
        return
      }

      if (event.code === 'KeyE') {
        const { x, y } = playerRef.current
        if (!event.repeat && nearMonument(x, y)) setBoardOpen((open) => !open)
        return
      }

      const direction = KEY_DIRECTIONS[event.code]
      if (!direction) return
      // 방향키는 기본으로 페이지를 스크롤하므로 막는다.
      event.preventDefault()
      if (event.repeat || entering) return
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
      clearTimeout(enterId)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [])

  // 화면 배치(px). 창이 ×3 마을보다 작으면 마을 크기를 지키고 스크롤한다.
  const { scale, width, height } = useScale(FIT_ART)
  const tile = FRAME_SIZE * scale
  const stageWidth = Math.max(width, VILLAGE_ART.width * scale)
  const stageHeight = Math.max(height, VILLAGE_ART.height * scale)
  // 내림은 픽셀 그림이 반 픽셀에 걸리지 않게 하려는 것이다.
  const villageLeft = Math.floor((stageWidth - VILLAGE_ART.width * scale) / 2)
  const villageTop = Math.floor((stageHeight - VILLAGE_ART.height * scale) / 2)

  const canOpenBoard = nearMonument(player.x, player.y) && !boardOpen

  return (
    <div className="screen main-screen">
      <div
        className="main-stage"
        style={{
          '--scale': scale,
          width: stageWidth,
          height: stageHeight,
          backgroundSize: `${PICTURE.width * scale}px ${PICTURE.height * scale}px`,
          backgroundPosition: `${villageLeft - PICTURE.marginLeft * scale}px ${villageTop - PICTURE.marginTop * scale}px`,
        }}
      >
        <h1
          className="main-title"
          style={{
            left: villageLeft + TITLE.left * scale,
            top: Math.max(villageTop + TITLE.top * scale, 0),
          }}
        >
          <img src="/art/VillageTitle.png" alt="FarmDelve" />
        </h1>

        <div className="main-grid" style={{ left: villageLeft, top: villageTop }}>
          {/* 던전 입장이 실패했을 때만 보인다. 문구는 App이 만들어 넘긴다. */}
          {enterError && <p className="panel main-error">{enterError}</p>}

          {/* 캐릭터. 그림이 칸보다 커서 발을 칸 바닥에 맞추고 머리가 위로 나간다. */}
          <div
            className={`avatar${walking ? ' avatar-walking' : ''}`}
            data-facing={player.facing}
            style={{
              left: player.x * tile,
              top: player.y * tile - HERO_RISE * scale,
              transitionDuration: `${GLIDE_MS}ms`,
              // 네 프레임이 두 걸음에 한 바퀴 돈다.
              animationDuration: `${STEP_MS * 2}ms`,
            }}
          />

          {/* 건물 이름은 그림에 있지만 이것은 E가 붙었다 떨어지므로 글자로 둔다. 받침돌 위에 놓는다 — 더 아래면
              읽으려고 선 몸이 가리고, 더 위면 제목 간판과 겹친다. */}
          <span
            className="monument-label"
            style={{
              left: (MONUMENT.x + MONUMENT.width / 2) * tile,
              top: (MONUMENT.y + MONUMENT.height) * tile - 5 * scale,
              // 그림에 박힌 간판처럼 배율을 따라 커진다. 12px의 배수에서만 픽셀이 또렷하다.
              fontSize: 12 * Math.max(2, Math.floor(scale / 2)),
            }}
          >
            {canOpenBoard && <kbd className="main-key">E</kbd>}
            Leaderboard
          </span>

          {boardOpen && (
            // onNicknameSaved를 넘기지 않으므로 여기서는 보기만 한다.
            <aside className="panel main-board">
              <Leaderboard />
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}

export default MainScreen
