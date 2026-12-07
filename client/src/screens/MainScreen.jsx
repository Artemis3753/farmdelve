import { useEffect, useRef, useState } from 'react'
import Avatar from '../components/Avatar.jsx'
import FootDust from '../components/FootDust.jsx'
import Leaderboard from '../components/Leaderboard.jsx'
import LoopEffects from '../components/LoopEffects.jsx'
import SignFace from '../components/SignFace.jsx'
import { FRAME_SIZE } from '../sprites.js'
import { useScale } from '../useScale.js'
import { usePresence } from '../usePresence.js'
import { STEP_MS, useWalk } from '../useWalk.js'
import VILLAGE_EFFECTS from '../villageEffects.json'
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
import { t } from '../i18n.js'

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

// 격자 아랫변에서 개울 아래쪽 둑까지의 높이(아트 px). 물은 격자 아래 8~34px 줄에 있다(Village.png를 재서 얻음).
const RIVER_BOTTOM = 40

// 배율을 정할 때 꼭 보여야 하는 상자: 위로 나간 제목 + 격자 + 아래의 개울. 예전에는 제목 몫(8px)만 위아래로
// 똑같이 더해서, 1920 폭 창(배율 5·6)에서 개울이 잘리거나 아예 안 보였다(J 확인, 2026-12-04). 개울까지
// 넣으면 그런 창에서 배율이 한 단계 내려간다 — J가 알고 골랐다.
const FIT_ART = { width: VILLAGE_ART.width, height: -TITLE.top + VILLAGE_ART.height + RIVER_BOTTOM }

function MainScreen({ lastDoor, onEnter }) {
  const [boardOpen, setBoardOpen] = useState(false)
  const timerRef = useRef(null)
  useEffect(() => () => clearTimeout(timerRef.current), [])

  const { player, walking, puffs, clearPuff } = useWalk({
    start: () => spotOutside(lastDoor),
    step: stepInVillage,
    onStep: ({ x, y }) => {
      // 기념비에서 멀어지면 순위판을 닫는다.
      if (!nearMonument(x, y)) setBoardOpen(false)
      const door = doorAt(x, y)
      if (!door) return false
      // 문까지 걸어 들어가는 모습이 보이도록 한 걸음을 기다렸다 바꾼다.
      timerRef.current = setTimeout(() => onEnter(door.id), STEP_MS)
      return true
    },
  })

  const { others, name } = usePresence(player)

  const atMonument = nearMonument(player.x, player.y)
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.code === 'Escape') setBoardOpen(false)
      if (event.code === 'KeyE' && !event.repeat && atMonument) setBoardOpen((open) => !open)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [atMonument])

  // 화면 배치(px). 창이 ×3 마을보다 작으면 마을 크기를 지키고 스크롤한다.
  const { scale, width, height } = useScale(FIT_ART)
  const tile = FRAME_SIZE * scale
  const stageWidth = Math.max(width, VILLAGE_ART.width * scale)
  // 세로도 FIT_ART로 잰다. 격자 높이로 재면 ×3보다 낮은 창에서 아래 villageTop이 음수가 되어 격자 윗줄이 잘린다.
  const stageHeight = Math.max(height, FIT_ART.height * scale)
  // 내림은 픽셀 그림이 반 픽셀에 걸리지 않게 하려는 것이다.
  const villageLeft = Math.floor((stageWidth - VILLAGE_ART.width * scale) / 2)
  // 격자가 아니라 FIT_ART 상자를 가운데에 둔다. 격자를 가운데 두면 위아래 여백이 같아져서, 개울이 있는 아래쪽이
  // 먼저 모자란다.
  const villageTop = Math.floor((stageHeight - FIT_ART.height * scale) / 2) - TITLE.top * scale
  // 그림(격자보다 큼)의 왼쪽 위. 배경과 그 위의 덮개가 같은 자리를 써야 어긋나지 않는다.
  const pictureLeft = villageLeft - PICTURE.marginLeft * scale
  const pictureTop = villageTop - PICTURE.marginTop * scale
  // 그림에 박힌 간판처럼 배율을 따라 커진다. 12px의 배수에서만 픽셀이 또렷하다. 이름표와 순위판이 같이 쓴다 —
  // 순위판만 12px로 두면 그 위의 이름표보다 글자가 작아 읽기 어렵다.
  const labelSize = 12 * Math.max(2, Math.floor(scale / 2))

  // 캐릭터 이름표. 건물 이름보다 작게 둔다.
  const nameSize = 12 * Math.max(1, Math.floor(scale / 3))

  const canOpenBoard = atMonument && !boardOpen

  return (
    <div className="screen main-screen">
      <div
        className="main-stage"
        style={{
          '--scale': scale,
          width: stageWidth,
          height: stageHeight,
          backgroundSize: `${PICTURE.width * scale}px ${PICTURE.height * scale}px`,
          backgroundPosition: `${pictureLeft}px ${pictureTop}px`,
        }}
      >
        <LoopEffects effects={VILLAGE_EFFECTS} folder="village" left={pictureLeft} top={pictureTop} scale={scale} />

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
          <FootDust puffs={puffs} onDone={clearPuff} scale={scale} />
          {/* 남을 먼저 그려서, 같은 칸에 서면 내 캐릭터가 위에 보인다. */}
          {others.map((other) => (
            <Avatar key={other.id} player={other} walking={other.walking} scale={scale} name={other.name} nameSize={nameSize} />
          ))}
          <Avatar player={player} walking={walking} scale={scale} name={name} nameSize={nameSize} />

          {/* 건물 이름은 그림에 있지만 이것은 E가 붙었다 떨어지므로 글자로 둔다. 받침돌 위에 놓는다 — 더 아래면
              읽으려고 선 몸이 가리고, 더 위면 제목 간판과 겹친다. */}
          <span
            className={`sign monument-label${canOpenBoard ? ' sign-active' : ''}`}
            style={{
              left: (MONUMENT.x + MONUMENT.width / 2) * tile,
              top: (MONUMENT.y + MONUMENT.height) * tile - 5 * scale,
              fontSize: labelSize,
              // 틀의 픽셀을 마을 배율이 아니라 글자에 맞춘다. 마을 배율 그대로면 명판이 옆의 건물 간판보다 훨씬 크다.
              '--scale': labelSize / 12,
            }}
          >
            <SignFace icon="trophy" showKey={canOpenBoard}>{t('Leaderboard')}</SignFace>
          </span>

          {boardOpen && (
            // onNicknameSaved를 넘기지 않으므로 여기서는 보기만 한다.
            <aside className="panel main-board" style={{ fontSize: labelSize }}>
              <Leaderboard />
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}

export default MainScreen
