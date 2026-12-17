import { useEffect, useRef, useState } from 'react'
import Avatar from '../components/Avatar.jsx'
import ControlsPanel from '../components/ControlsPanel.jsx'
import FootDust from '../components/FootDust.jsx'
import LoopEffects from '../components/LoopEffects.jsx'
import SkillBar from '../components/SkillBar.jsx'
import StartPanel from '../components/StartPanel.jsx'
import TalentPanel from '../components/TalentPanel.jsx'
import SignFace from '../components/SignFace.jsx'
import { WALL_HEIGHT } from '../barn.js'
import { hasSeenControls, markControlsSeen } from '../controls.js'
import { tierGrade } from '../grades.js'
import {
  doorsOnFloor,
  floorOfTier,
  isHallExit,
  nearTalentStand,
  onStairs,
  onTrainingLadder,
  spotInFront,
  stepInHall,
  tierDoorAt,
  HALL_HEIGHT,
  HALL_START,
  HALL_WIDTH,
  STAIRS,
  STAIRS_ARRIVAL,
  TALENT_STAND,
  TRAINING_LADDER,
  TRAINING_RETURN,
} from '../hall.js'
import HALL_EFFECTS from '../hallEffects.json'
import { HUD_HEIGHT } from '../skills.js'
import { FRAME_SIZE } from '../sprites.js'
import { useScale } from '../useScale.js'
import { STEP_MS, useWalk } from '../useWalk.js'
import './hall.css'
import { t } from '../i18n.js'

// 단수 방. 문마다 단수 하나이고, 열린 문에 걸어 들어가면 시작을 확인한다. 여기서는 서버에 런이 없다 — 시간은
// 복도의 카운트다운이 끝나고서야 흐른다.

// 문이 있는 줄(y = 0)은 벽 그림의 맨 아래 한 칸이다. 벽의 나머지가 격자 위로 나간다.
const WALL_ABOVE = WALL_HEIGHT - FRAME_SIZE

// 방 그림(art/Hall.png)은 격자보다 크다. margin은 격자의 왼쪽·위로 나간 폭(아트 px)이다. 가장자리가 던전 배경색이라
// 창이 더 커도 이음매가 없고, 작은 창에서는 옆 벽이 조금 잘린다.
const PICTURE = { width: 400, height: 176, marginLeft: 32, marginTop: 64 }

const HALL_ART = { width: HALL_WIDTH * FRAME_SIZE, height: WALL_ABOVE + HALL_HEIGHT * FRAME_SIZE }

// fromTier는 방금 물러난 문의 단수(없으면 null), error는 런을 열지 못한 이유다. openTiers는 들어갈 수 있는
// 가장 높은 단수로, 서버가 계산해 준 값을 App이 넘긴다. attackPower는 스킬 툴팁의 피해 숫자용이다.
// fromTraining이면 연습장에서 올라온 것이라 사다리 칸에 선다.
function DungeonHall({ templates, profile, onPlayerChange, openTiers, attackPower, talents, heldStacks, lastFoodId, fromTier, fromTraining, error, onStart, onTrain, onLeave }) {
  // 확인을 기다리는 단수. 문 칸에 서 있는 동안만 값이 있다.
  const [askedTier, setAskedTier] = useState(null)
  const timerRef = useRef(null)
  useEffect(() => () => clearTimeout(timerRef.current), [])

  // 지금 있는 층. 런을 마치고 돌아오면 방금 들어갔던 문의 층에 서고, 홈이나 연습장에서 오면 1층이다. 그 뒤로는
  // 계단으로만 바뀐다. 서버에는 알리지 않는다 — 층은 보는 위치일 뿐 저장할 값이 아니다.
  const [floor, setFloor] = useState(() => (fromTraining || fromTier === null ? 1 : floorOfTier(fromTier)))

  const { player, walking, resume, puffs, clearPuff } = useWalk({
    start: () => {
      if (fromTraining) return TRAINING_RETURN
      return fromTier === null ? HALL_START : spotInFront(fromTier)
    },
    step: (from, direction) => stepInHall(from, direction, openTiers, floor),
    onStep: ({ x, y }) => {
      const tier = tierDoorAt(x, y, floor)
      const leaving = isHallExit(x, y)
      if (tier === null && !leaving) return false
      // 문까지 걸어 들어가는 모습이 보이도록 한 걸음을 기다린다.
      timerRef.current = setTimeout(() => {
        if (leaving) onLeave()
        else setAskedTier(tier)
      }, STEP_MS)
      return true
    },
  })

  // 조작 가이드 창. 처음 이 방에 왔을 때 한 번 저절로 열리고(키를 모르면 문까지 걸어가지도 못한다), 그 뒤로는 오른쪽
  // 위 Controls 버튼으로만 연다. 열린 순간 "본 것"으로 적어서, 닫지 않고 새로고침해도 다시 뜨지 않는다.
  const [controlsOpen, setControlsOpen] = useState(() => !hasSeenControls())
  useEffect(() => {
    if (controlsOpen) markControlsSeen()
  }, [controlsOpen])

  // 특성 창이 열려 있는가. 홈 기념비의 순위판처럼 받침대 옆에서 E로 열고 닫는다.
  const [talentsOpen, setTalentsOpen] = useState(false)
  const atStand = nearTalentStand(player.x, player.y, floor)
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.code === 'KeyE' && !event.repeat && atStand) setTalentsOpen((open) => !open)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [atStand])

  // 사다리 위에서 E를 누르면 확인 창 없이 바로 내려간다. 런도 비용도 없다.
  const onLadder = onTrainingLadder(player.x, player.y, floor)
  const onTrainRef = useRef(onTrain)
  useEffect(() => {
    onTrainRef.current = onTrain
  })
  useEffect(() => {
    if (!onLadder) return
    function handleKeyDown(event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.code === 'KeyE' && !event.repeat) onTrainRef.current()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onLadder])

  // 사다리(층 이동 지점) 위에서 E를 누르면 층이 바뀌고, 옮겨 간 층의 같은 칸에 선다. 두 층에서 같은 칸이라 서 있는 칸은
  // 그대로고 층만 바뀐다. setFloor에 함수를 넘겨서, 리스너가 처음 만들어졌을 때의 floor가 아니라 지금 값에서 뒤집는다.
  const atStairs = onStairs(player.x, player.y)
  useEffect(() => {
    if (!atStairs) return
    function handleKeyDown(event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.code !== 'KeyE' || event.repeat) return
      setFloor((current) => (current === 1 ? 2 : 1))
      resume(STAIRS_ARRIVAL)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [atStairs, resume])

  function handleCancel() {
    resume(spotInFront(askedTier))
    setAskedTier(null)
  }

  // 아래 띠(HUD_HEIGHT)를 빼고 남은 높이에 방을 맞추고, 그 남은 칸의 가운데에 놓는다. 방 그림은 가로가 배율을
  // 정해서(336 아트 px) 흔한 창 크기에서는 띠가 있어도 배율이 그대로다.
  const { scale, width, height } = useScale(HALL_ART, HUD_HEIGHT)
  const tile = FRAME_SIZE * scale
  const stageWidth = Math.max(width, HALL_ART.width * scale)
  const stageHeight = Math.max(height, HALL_ART.height * scale + HUD_HEIGHT)
  const left = Math.floor((stageWidth - HALL_ART.width * scale) / 2)
  const top = Math.floor((stageHeight - HUD_HEIGHT - HALL_ART.height * scale) / 2) + WALL_ABOVE * scale

  return (
    <div className="dungeon">
      <div className="dungeon-stage" style={{ '--scale': scale, width: stageWidth, height: stageHeight }}>
        <div
          className="hall"
          style={{ left, top, width: HALL_WIDTH * tile, height: HALL_HEIGHT * tile }}
        >
          <img
            className="hall-room"
            src={floor === 1 ? '/art/Hall.png' : '/art/Hall2.png'}
            alt=""
            style={{
              left: -PICTURE.marginLeft * scale,
              top: -PICTURE.marginTop * scale,
              width: PICTURE.width * scale,
              height: PICTURE.height * scale,
            }}
          />
          {/* 등불 좌표는 Hall.png 기준이라 방 그림과 같은 자리에 놓는다. 캐릭터보다 먼저 나와서 그 뒤에 깔린다.
              2층 그림(Hall2.png)은 같은 모양에 색만 돌린 것이라 좌표는 그대로고, 불꽃 시트만 hall2 폴더의 같은 이름 파일을 쓴다. */}
          <LoopEffects
            effects={HALL_EFFECTS}
            folder={floor === 1 ? 'hall' : 'hall2'}
            left={-PICTURE.marginLeft * scale}
            top={-PICTURE.marginTop * scale}
            scale={scale}
          />
          {doorsOnFloor(floor).map(({ tier, x, y }) => (
            <div
              key={tier}
              className={tier <= openTiers ? 'hall-door' : 'hall-door hall-door-locked'}
              style={{ left: x * tile, top: y * tile }}
            >
              {/* 문패 안쪽(7px)에 들어가는 크기. 12px의 배수에서만 픽셀이 또렷하다. */}
              <span
                className={`hall-door-number ${tierGrade(tier) ?? ''}`}
                style={{ fontSize: 12 * Math.max(2, Math.floor(scale / 2)) }}
              >
                {tier}
              </span>
            </div>
          ))}
          {/* 연습장 사다리와 특성 받침대는 1층에만 있다(hall.js의 판정과 같다). */}
          {floor === 1 && (
            <>
              {/* 연습장 사다리. 바닥에 뚫린 구멍이라 몸보다 아래에 깔린다. 이름표는 받침대 이름표와 같은 모양·높이다. */}
              <div
                className="hall-training-ladder"
                style={{ left: TRAINING_LADDER.x * tile, top: TRAINING_LADDER.y * tile }}
              />
              <span
                className={`sign hall-stand-label${onLadder ? ' sign-active' : ''}`}
                style={{
                  left: (TRAINING_LADDER.x + 0.5) * tile,
                  top: (TRAINING_LADDER.y + 1) * tile + 6 * scale,
                  fontSize: 12 * Math.max(2, Math.floor(scale / 2)),
                }}
              >
                <SignFace icon="sword" showKey={onLadder}>{t('Training')}</SignFace>
              </span>
              {/* 받침대는 발을 칸 바닥에 맞추고 위로 솟는다(주인공과 같다). 앞줄에 있는 것이 앞에 보여야 하므로, 몸이
                  받침대 뒤 칸(위)에 서면 받침대를 몸(.avatar, z-index 1) 위로 올린다. 그 밖에는 몸 아래에 깔린다 — 아래
                  칸에 선 몸의 머리가 받침대 밑동에 걸친다. */}
              <img
                className="hall-stand"
                src="/art/hall/Lectern.png"
                alt=""
                style={{
                  left: TALENT_STAND.x * tile,
                  top: (TALENT_STAND.y + 1) * tile,
                  zIndex: player.y < TALENT_STAND.y ? 2 : 0,
                }}
              />
              <span
                className={`sign hall-stand-label${atStand && !talentsOpen ? ' sign-active' : ''}`}
                style={{
                  left: (TALENT_STAND.x + 0.5) * tile,
                  top: (TALENT_STAND.y + 1) * tile + 6 * scale,
                  fontSize: 12 * Math.max(2, Math.floor(scale / 2)),
                }}
              >
                <SignFace icon="book" showKey={atStand && !talentsOpen}>{t('Talents')}</SignFace>
              </span>
            </>
          )}
          {/* 층 사다리. 두 층에서 같은 칸이고, 연습장 사다리처럼 바닥에 놓여 몸보다 아래에 깔린다. 이름표는 가는 곳을 적는다 —
              1층에서는 'Floor 2', 2층에서는 'Floor 1'. */}
          <div
            className={`hall-stairs ${floor === 1 ? 'hall-stairs-up' : 'hall-stairs-down'}`}
            style={{ left: STAIRS.x * tile, top: STAIRS.y * tile }}
          />
          <span
            className={`sign hall-stand-label${atStairs ? ' sign-active' : ''}`}
            style={{
              left: (STAIRS.x + 0.5) * tile,
              top: (STAIRS.y + 1) * tile + 6 * scale,
              fontSize: 12 * Math.max(2, Math.floor(scale / 2)),
            }}
          >
            <SignFace icon="stairs" showKey={atStairs}>{floor === 1 ? t('Floor 2') : t('Floor 1')}</SignFace>
          </span>
          <FootDust puffs={puffs} onDone={clearPuff} scale={scale} />
          <Avatar player={player} walking={walking} scale={scale} />
          {error && <p className="hall-error overtime">{error}</p>}
        </div>

        {/* 던전과 같은 아래 띠에 스킬 칸만 둔다. 칸이 두 화면에서 같은 자리에 오게, 던전 띠의 가운데 기둥처럼
            분노·체력 높이(40px)만큼 내려서 시작한다(.hud-hall). */}
        <section className="hud hud-hall" style={{ top: stageHeight - HUD_HEIGHT }}>
          <SkillBar state={null} attackPower={attackPower} talents={talents} />
        </section>

        {/* 던전의 Abandon run과 같은 오른쪽 위 구석. 단수 방에는 그 버튼이 없어서 자리가 비어 있다. */}
        <button type="button" className="hud-button hall-controls-button" onClick={() => setControlsOpen(true)}>
          {t('Controls')}
        </button>

        {controlsOpen && (
          <div className="run-result-place hall-talent-place">
            <ControlsPanel onClose={() => setControlsOpen(false)} />
          </div>
        )}

        {talentsOpen && (
          <div className="run-result-place hall-talent-place">
            <TalentPanel templates={templates} profile={profile} onPlayerChange={onPlayerChange} onClose={() => setTalentsOpen(false)} />
          </div>
        )}

        {askedTier !== null && (
          <div className="run-result-place hall-panel-place">
            <StartPanel
              tier={templates.tiers.find((t) => t.tier === askedTier)}
              templates={templates}
              heldStacks={heldStacks}
              lastFoodId={lastFoodId}
              onStart={(foodId) => onStart(askedTier, foodId)}
              onCancel={handleCancel}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export default DungeonHall
