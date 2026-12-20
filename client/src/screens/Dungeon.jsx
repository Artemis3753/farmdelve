// 던전. 화면 전체가 헛간이고, 오른쪽 위에 단수·남은 시간·처치 수, 아래 한 줄에 체력·분노, 스킬, 대상이 있다.
//
// 이 파일은 화면이다. 무엇이 어떻게 움직이는지는 combat/rules.js(규칙서)가
// 정하고, 여기는 그 상태를 받아 그리기만 한다. 규칙서는 화면이 몇 칸인지
// 모른다 — 그래서 "복도의 어느 구간을 보여줄까"(카메라)는 이쪽 일이다.

import { useEffect, useReducer, useRef, useState } from 'react'
import { playMusic, playSound } from '../audio.js'
import Icon from '../components/Icon.jsx'
import EffectLayer from '../components/EffectLayer.jsx'
import FoodPicker from '../components/FoodPicker.jsx'
import Leaderboard from '../components/Leaderboard.jsx'
import BarnLayer from '../components/BarnLayer.jsx'
import LightLayer from '../components/LightLayer.jsx'
import MonsterStack, { MiniHpBar } from '../components/MonsterStack.jsx'
import RunMenu from '../components/RunMenu.jsx'
import CastTracker from '../components/CastTracker.jsx'
import DamageMeter from '../components/DamageMeter.jsx'
import SkillBar from '../components/SkillBar.jsx'
import SpriteLayer from '../components/SpriteLayer.jsx'
import { WALL_HEIGHT } from '../barn.js'
import { KEY_DIRECTIONS } from '../moveKeys.js'
import { FRAME_SIZE } from '../sprites.js'
import { SLOW_MS } from '../slowMotion.js'
import { HUD_HEIGHT, SKILL_ICONS, secondsLeft } from '../skills.js'
import { mergeStack } from '../stacks.js'
import { useHitStops } from '../useHitStops.js'
import { useMotions } from '../useMotions.js'
import { useScale } from '../useScale.js'
import { useShake } from '../useShake.js'
import { dungeonMusic } from '../hall.js'
import './hall.css'
import {
  createInitialState,
  distanceBetween,
  inChargeLane,
  inRift,
  inRoots,
  inSpinArea,
  inSwingArea,
  BURSTING_DURATION,
  CHARGE_WINDUP_TICKS,
  COOLDOWN_SKILLS,
  CORRIDOR_HEIGHT,
  CORRIDOR_LENGTH,
  DRAIN_DURATION_TICKS,
  SUMMON_WINDUP_TICKS,
  EMPOWER_PER_STACK,
  GATE_X,
  ROOTS_RADIUS,
  ROOTS_WINDUP_TICKS,
  RAGE_PER_POINT,
  TICKS_PER_SECOND,
} from '../combat/rules.js'
import { EMPTY_METER, meteredReducer } from '../meter.js'
import { DUMMY_TEMPLATE, createTrainingState } from '../training.js'
import { t } from '../i18n.js'

// 언제나 보여야 하는 가로 칸 수. 플레이어가 가운데 서고 앞뒤로 8칸(몬스터 원거리 사거리)이 보인다(백로그
// Dungeon space). 창이 넓으면 이보다 더 보인다.
const MIN_VIEW_WIDTH = 17

// 언제나 보여야 하는 벽의 높이(아트 px). 창이 낮으면 벽의 위쪽부터 잘리는데, 이만큼은 남아야 벽으로 읽힌다.
// 맨 윗줄에 선 주인공의 머리(HERO_RISE)가 나갈 자리도 여기에 들어간다.
const MIN_WALL = 18

// 배율을 정할 때 쓰는 지도의 원래 크기(아트 px). 배율과 칸 크기는 여기서만 정하고 격자·canvas·CSS(--scale)가
// 받아 쓴다 — 따로 적으면 서로 어긋난다.
const MAP_ART = {
  width: MIN_VIEW_WIDTH * FRAME_SIZE,
  height: MIN_WALL + CORRIDOR_HEIGHT * FRAME_SIZE,
}

// 화면 양옆 밖에 더 그려 두는 칸 수. 걷는 동안 격자가 한 칸 남짓 밀려 있어서, 없으면 가장자리가 빈다.
const VIEW_MARGIN = 2

// 균열 범위(3×3)를 켠 직후 보여 주는 시간(틱). 1초 동안 서서히 옅어진다. 그 뒤로는 범위를 칠하지 않는다.
const RIFT_FLASH_TICKS = TICKS_PER_SECOND

// 키 → 스킬 id. 방향 키와 같은 이유로 event.code(Digit1)를 쓴다. 키 재설정은 이 표를 바꾸는
// 방식으로 붙일 수 있다(칸 번호와 키를 하나로 묶지 않은 까닭이다). 칸 글자는 SkillBar.jsx의
// SLOT_KEY_LABELS다 — 키를 바꾸면 그 표도 같이 바꿔야 한다.
const KEY_SKILLS = {
  Digit1: 'furiousThrust',
  Digit2: 'brutalSwing',
  Digit3: 'overheadSlam',
  Digit4: 'whirlingSlash',
  KeyQ: 'marketPriceRage',
  KeyE: 'tilling',
  KeyF: 'corkIt',
  KeyC: 'packedLunch',
}

// 남은 초 → 타이머 문구. 남아 있으면 "4:37", 제한 시간을 넘기면 넘긴 만큼 "+0:12".
//
// 남은 쪽은 올림, 넘긴 쪽은 내림이다. 그래야 시작 직후(299.9초 남음)가 "4:59"가 아니라 "5:00"이고,
// 0을 지나는 순간 "0:01" → "+0:00"으로 끊김 없이 이어진다. 온실의 formatTime(내림만)과 따로 둔 이유다.
function formatTimer(remainingSeconds) {
  const over = remainingSeconds < 0
  const seconds = over ? Math.floor(-remainingSeconds) : Math.ceil(remainingSeconds)
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${over ? '+' : ''}${m}:${String(s).padStart(2, '0')}`
}

// 비율 → "64%". 0보다 크면 적어도 1%다 — 살아 있는데 0%로 보이지 않게.
function percent(ratio) {
  if (ratio <= 0) return '0%'
  return `${Math.max(1, Math.round(ratio * 100))}%`
}

// 납작한 막대 하나. ratio는 찬 비율이고, 규칙이 바뀌어 0~1을 벗어나도 틀 밖으로 나가지 않게 자른다.
// extraRatio는 그 바로 뒤에 다른 색으로 이어 붙이는 비율이다. 넘친 쪽은 막대의 overflow가 자른다.
function HudBar({ className, ratio, extraRatio = 0, left, right }) {
  const filled = Math.min(1, Math.max(0, ratio)) * 100
  return (
    <div className={`hud-bar ${className}`}>
      <div className="hud-bar-fill" style={{ width: `${filled}%` }} />
      {extraRatio > 0 && (
        <div className="hud-bar-fill hud-bar-extra" style={{ left: `${filled}%`, width: `${extraRatio * 100}%` }} />
      )}
      <span>{left}</span>
      <span>{right}</span>
    </div>
  )
}

// 버프·디버프 아이콘 하나(WoW의 aura). seconds는 남은 초, ratio는 남은 비율(0~1)이다.
// stacks는 중첩 수다. 있으면 오른쪽 아래 구석에 작게 적는다(WoW와 같은 자리). debuff면 테두리가 붉다.
function AuraIcon({ icon, seconds, ratio, stacks, debuff = false }) {
  return (
    <div className={debuff ? 'aura-icon aura-icon-debuff' : 'aura-icon'}>
      <img src={`/art/${icon}.png`} alt="" />
      {/* 부채꼴은 스킬 칸과 같은 것을 쓴다. 남은 몫만큼 밝고, 지난 몫만큼 어둡다. */}
      <span className="skill-key-sweep" style={{ '--swept': `${ratio * 100}%` }} />
      <span className="aura-icon-seconds">{seconds}</span>
      {stacks !== undefined && <span className="aura-icon-stacks">{stacks}</span>}
    </div>
  )
}

// 울타리 문이 열리기까지의 시간. WoW의 10초는 파티가 준비할 시간이고, 여기서는 손을 키보드로 옮길 틈이면 된다.
const COUNTDOWN_MS = 3000

// 점 (x, y)가 닿는 뿌리 원 하나(없으면 undefined). 원이 겹쳐도 한 칸에는 하나만 고른다 — 그림은 한 장만 깔 수 있다.
// 닿는지의 기준(반지름)은 규칙서와 같은 ROOTS_RADIUS라서, 칠한 칸과 실제로 맞는 칸이 어긋나지 않는다.
function circleAt(spots, x, y) {
  return spots.find((s) => Math.abs(x - s.x) <= ROOTS_RADIUS && Math.abs(y - s.y) <= ROOTS_RADIUS)
}

// 한 번의 도전. 죽어서 다시 시작하면 이 컴포넌트를 통째로 새로 만든다(맨 아래 Dungeon).
// run은 서버가 열어 준 런(App의 openRun)이고, 클리어를 알릴 때 runId를 쓴다. 기다렸다 시작하는 판은 카운트다운이
// 끝날 때까지 null이다. tier는 /api/templates의 tiers 한 줄이다.
// stats는 장착 장비에서 계산한 능력치다(stats.js). 첫 상태를 세울 때 한 번만 읽는다 — 런 도중에는 장비를 바꿀 수 없다.
//
// training이면 연습장(허수아비 방)이다. 전투와 그림은 던전 그대로이고, 런·시간·처치 수·결과창이 없다. 그래서 run·tier·
// onStart·onRetry·onRestart 같은 런의 props는 받지 않는다. 허수아비는 죽지도 때리지도 않아 cleared·defeated가 되지 않는다.
function DungeonRun({ templates, run, tier, stats, talents, foodId, heldStacks, training = false, nickname, onStart, onBack, onLeave, onRetry, onRestart, onPlayerChange }) {
  // 울타리 뒤에서 기다렸다 시작하는 판인가. 런 없이 뜬 판이 그렇다(첫 입장, Esc 창의 Try again). 카운트다운 뒤에
  // run이 채워져도 바뀌면 안 되므로 뜰 때 한 번만 정한다.
  const [waits] = useState(() => !training && run === null)
  // Esc 창이 열려 있는가. 열려 있는 동안의 choosingFood는 이 창의 것이고, 닫혀 있으면 결과창의 것이다.
  const [menuOpen, setMenuOpen] = useState(false)
  // 다시 도전하기 전에 음식을 묻는 창. choosingFood가 true면 결과창 자리에 대신 뜬다. nextFoodId는 거기서 고른 값이다.
  const [choosingFood, setChoosingFood] = useState(false)
  const [nextFoodId, setNextFoodId] = useState(null)
  // enter 요청이 나간 뒤. 두 번 누르면 런이 두 번 열리고 음식도 두 개 나간다.
  const [starting, setStarting] = useState(false)

  function retryWith(chosenFoodId) {
    setStarting(true)
    // 성공하면 이 화면이 새로 뜨고, 실패하면 App이 단수 방으로 보낸다. 어느 쪽이든 starting을 되돌릴 일이 없다.
    onRetry(chosenFoodId)
  }

  // 다시 시작하기 전에 음식을 묻는다. 가진 음식이 하나도 없으면 물을 것이 없으니 바로 start를 부른다.
  function askFood(start) {
    const holds = (id) => heldStacks.some((s) => s.stackTemplateId === id && s.amount > 0)
    if (!templates.foods.some((f) => holds(f.stackTemplateId))) {
      start(null)
      return
    }
    setNextFoodId(holds(foodId) ? foodId : null)
    setChoosingFood(true)
  }

  // 결과창의 Try again과 Run again. Esc 창이 열린 채 죽었을 수 있어서 먼저 닫는다.
  function handleAgain() {
    setMenuOpen(false)
    askFood(retryWith)
  }

  function toggleMenu() {
    setMenuOpen((open) => !open)
    setChoosingFood(false)
  }

  // 음식 고르는 창의 내용. 결과창과 Esc 창이 같이 쓰고, Start가 하는 일만 다르다 — 결과창은 바로 시작하고,
  // Esc 창은 카운트다운부터 다시 한다(2026-12-10 J 결정).
  function foodStep(start) {
    return (
      <>
        <h2 className="run-result-title">{t('Change food?')}</h2>
        <FoodPicker templates={templates} heldStacks={heldStacks} value={nextFoodId} onChange={setNextFoodId} />
        <div className="run-result-row">
          <button type="button" className="hud-button" onClick={() => start(nextFoodId)} disabled={starting} autoFocus>
            {t('Start')}
          </button>
          <button type="button" className="hud-button" onClick={() => setChoosingFood(false)} disabled={starting}>
            {t('Back')}
          </button>
        </div>
      </>
    )
  }

  // useReducer는 useState의 사촌이다. useState는 화면이 새 값을 직접 끼워 넣지만
  // (setNow(...)), useReducer는 "무슨 일이 일어났는지"만 알리고 다음 상태는
  // 규칙서 함수가 계산한다. 전투 상태는 한 틱에 여러 값이 같이 바뀌므로, 바꾸는
  // 곳을 규칙서 한 곳으로 모으려고 이쪽을 골랐다.
  //
  // 인자 셋: (규칙서 함수, 첫 상태를 만들 재료, 그 재료로 첫 상태를 만드는 함수).
  // 세 번째 함수는 첫 렌더에 한 번만 불린다. createInitialState(...)를 두 번째
  // 자리에 바로 적으면 렌더할 때마다 몬스터를 전부 다시 세우고 버리게 된다 —
  // Greenhouse의 useState(() => Date.now())와 같은 이유다.
  //
  // 돌려받는 배열의 둘째 칸 dispatch가 "무슨 일이 일어났다"를 규칙서에 알리는
  // 창구다. 아래 타이머가 이걸 부른다.
  //
  // 마지막 인자는 치명타 난수의 시드다. 규칙서 안에서는 Math.random을 쓰지 않으므로(같은 입력 → 같은 결과), 무작위는
  // 여기 한 곳에서 런마다 한 번만 뽑는다. 빠뜨리면 치명타가 조용히 꺼진다(시드 null = 굴리지 않음).
  //
  // 규칙서 함수를 그대로 넘기지 않고 meteredReducer로 감싼다. 딜 미터가 액션 하나하나를 봐야 사건을 빠뜨리지
  // 않는다(meter.js). 미터는 상태의 meter 칸에 얹히고, 규칙서는 그 칸을 모른다.
  const [state, dispatch] = useReducer(
    meteredReducer,
    templates,
    (t) => {
      const seed = Math.floor(Math.random() * 2 ** 32)
      const initial = training
        ? createTrainingState(stats, seed, talents)
        : createInitialState(t.monsters, t.packs, !waits, tier.tier, stats, seed, talents)
      return { ...initial, meter: EMPTY_METER, recentCasts: [], stoppedCasts: [] }
    },
  )

  // 타이머의 시계(2026-11-27). 틱 수(state.tick)가 아니라 벽시계(Date.now)로 잰다 —
  // 브라우저는 백그라운드 탭의 1초 미만 interval을 약 1초로 늘려서, 탭을 내리면 틱이 10배 느려진다.
  // 리더보드와 시간 초과 판정은 서버 시계라, 틱으로 재면 화면과 서버가 어긋난다.
  //
  // 시작 시각을 서버의 startTime이 아니라 이 화면이 뜬 순간으로 잡는 이유: 내 컴퓨터 시계와 서버
  // 시계는 몇 초씩 어긋날 수 있다. enter 응답을 받은 순간(다시 하기는 화면이 뜬 순간)이라 차이는 응답이 오는
  // 시간뿐이다. 문이 닫혀 있는 동안은 null이다.
  const [openedAt] = useState(() => Date.now())
  const [startedAt, setStartedAt] = useState(waits ? null : openedAt)
  const [now, setNow] = useState(openedAt)
  const countdownEndsAt = openedAt + COUNTDOWN_MS

  // 카운트다운이 끝나면 서버에 런을 열고, 응답이 오면 문을 열고 타이머를 켠다. 먼저 열고 세면 세는 3초가 서버
  // 기록에 들어간다.
  //
  // 개발 모드의 StrictMode가 effect를 두 번 돌려도 정리가 앞의 타이머를 지우므로 런은 하나만 열린다.
  const onStartRef = useRef(onStart)
  useEffect(() => {
    onStartRef.current = onStart
  })
  useEffect(() => {
    if (!waits) return

    const id = setTimeout(async () => {
      const opened = await onStartRef.current()
      if (!opened) return
      const at = Date.now()
      setStartedAt(at)
      setNow(at)
      dispatch({ type: 'openGate' })
    }, COUNTDOWN_MS)
    return () => clearTimeout(id)
  }, [waits])

  // 틱 타이머. 던전 화면이 떠 있는 동안 0.1초마다 "틱이 지났다"고 규칙서에 알린다.
  // 규칙서는 시간을 스스로 재지 않는다 — 이 알람이 울려야만 시간이 흐른다.
  //
  // 클리어하거나 죽으면 알람을 끈다. 그러면 now도 더 이상 바뀌지 않아 타이머가 그 자리에
  // 멈춘다. 멈춘 시각을 따로 담는 state를 effect에서 고치는 방식은 렌더를 한 번 더 일으켜서
  // lint(react-hooks/set-state-in-effect)가 막는다. 규칙서도 그 뒤로는 상태를 얼리므로 틱이 없어도
  // 잃는 것은 없다. 스킬 키로 마지막 몬스터를 잡으면 시계는 직전 틱(최대 0.1초 전)에 멈춘다.
  useEffect(() => {
    if (state.cleared || state.defeated) return

    // setInterval의 간격은 밀리초다. 100을 직접 적지 않고 초당 틱 수에서 계산해서,
    // 틱 길이를 바꿀 때 이 줄이 따라오게 한다. 같은 콜백 안의 두 갱신은 React가 묶어서
    // 렌더는 한 번만 일어난다.
    const id = setInterval(() => {
      dispatch({ type: 'tick' })
      setNow(Date.now())
    }, 1000 / TICKS_PER_SECOND)

    // 화면을 떠날 때(Abandon run) 알람을 끈다. StrictMode(main.jsx)가 개발 중에
    // "등록 → 정리 → 다시 등록"을 일부러 해서, 여기가 빠지면 알람이 두 개가 되어
    // 캐릭터가 두 배 빨리 걷는다.
    return () => clearInterval(id)
    // 화면이 뜰 때 한 번 등록하고, 끝났을 때 한 번 더 돌아 정리만 하고 빠진다. dispatch와 setNow는
    // React가 렌더마다 바뀌지 않게 보장하는 함수라 목록에 넣을 필요가 없다.
  }, [state.cleared, state.defeated])

  // 키 입력. 키를 누르면 "그 방향으로 가기 시작"(moveStart), 떼면 "멈춤"(moveStop)을
  // 규칙서에 알리기만 한다. 실제로 걷는 것은 위의 틱이다.
  //
  // 클리어하거나 죽으면 리스너를 뗀다(틱 타이머와 같은 조건). 클리어 화면에는 이름 입력칸이
  // 있는데, 리스너가 남아 있으면 1~6과 WASD의 기본 동작을 막아서 그 글자들을 칠 수 없다(Tab으로
  // 칸을 옮길 수도 없다).
  useEffect(() => {
    if (state.cleared || state.defeated) return

    function handleKeyDown(event) {
      // Esc: 런 창을 열고 닫는다. 문이 열리기 전에는 Leave 버튼이 있고, 연습장에는 그만둘 런이 없다.
      if (event.code === 'Escape') {
        if (training || !state.gateOpen || event.repeat) return
        event.preventDefault()
        setMenuOpen((open) => !open)
        setChoosingFood(false)
        return
      }

      // Tab: 다음 몬스터를 대상으로. 기본 동작(다음 버튼으로 포커스 이동)을 막지 않으면 전투 중에 포커스가
      // Abandon run으로 옮겨 가서, 스페이스나 엔터 한 번에 런이 끝날 수 있다. 꾹 누르면 대상이 빠르게
      // 돌아 원하는 몬스터에서 멈출 수 없으므로 반복 입력은 거른다.
      if (event.code === 'Tab') {
        event.preventDefault()
        if (event.repeat) return
        dispatch({ type: 'cycleTarget' })
        return
      }

      // 스킬 키. 누를 때마다 "이 스킬을 쓰려 한다"고 알린다. 쓸 수 있는지, GCD가 끝났는지, 끝나기
      // 직전이라 기억해 둘지는 규칙서가 정한다. 반복 입력은 걸러서, 키를 꾹 눌러도 한 번만 알린다.
      // R: 연습장의 Reset. 조합키가 눌렸으면 건드리지 않는다 — Cmd+R(새로고침)을 삼키면 안 된다.
      if (training && event.code === 'KeyR' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (!event.repeat) dispatch({ type: 'reset' })
        return
      }

      // 조합키가 눌렸으면 스킬로 읽지 않는다 — Cmd+F(찾기)를 삼키면 안 된다.
      const skill = event.metaKey || event.ctrlKey || event.altKey ? undefined : KEY_SKILLS[event.code]
      if (skill) {
        event.preventDefault()
        if (event.repeat) return
        dispatch({ type: 'useSkill', skill })
        return
      }

      const direction = KEY_DIRECTIONS[event.code]
      if (!direction) return

      // 방향키는 기본으로 페이지를 스크롤하므로 막는다. 매핑된 키만 막는다.
      event.preventDefault()

      // 키를 계속 누르고 있으면 브라우저가 keydown을 반복해서 보낸다. 시작은 한 번이면
      // 되고, 반복마다 알리면 화면만 쓸데없이 다시 그려진다.
      if (event.repeat) return

      dispatch({ type: 'moveStart', direction })
    }

    function handleKeyUp(event) {
      const direction = KEY_DIRECTIONS[event.code]
      if (!direction) return

      dispatch({ type: 'moveStop', direction })
    }

    // 키를 누른 채 다른 창으로 가면 keyup이 이 창에 오지 않아 캐릭터가 계속 걷는다.
    // 창이 포커스를 잃으면 네 방향을 모두 뗀 것으로 친다. 안 누르던 방향을 같이 보내도 해가 없다.
    function handleBlur() {
      for (const direction of ['up', 'down', 'left', 'right']) {
        dispatch({ type: 'moveStop', direction })
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)

    // 등록한 것은 같은 함수 참조로 뗀다. 안 떼면 화면을 나갔다 들어올 때마다 리스너가
    // 쌓여서 한 번 누르면 여러 번 알려진다.
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [state.cleared, state.defeated, state.gateOpen, training])

  // complete 요청이 실패한 이유({ message, canRetry }). 보상은 서버가 주므로, 실패하면 받지 못했다는
  // 걸 알려야 한다. canRetry는 "다시 보내면 성공할 수 있는가"다 — 네트워크 끊김이나 서버 고장(5xx)은
  // 그렇고, 서버가 요청을 보고 거절한 것(4xx)은 몇 번을 보내도 같은 답이 온다.
  const [completeError, setCompleteError] = useState(null)

  // 앞선 요청이 서버에는 닿았는데 응답만 잃어버린 경우. 보상은 이미 들어갔지만 이번에 얼마가 늘었는지는
  // 그 응답에만 있었으므로, clearResult 없이 "저장됨"만 안다.
  const [alreadySaved, setAlreadySaved] = useState(false)

  // complete 응답 그대로. 클리어 줄의 보상 숫자는 gained(이번에 늘어난 양)에서 읽는다 — 보상 규칙은
  // 서버에만 있으므로, 화면이 100이나 5를 따로 알면 규칙이 두 곳에 생긴다. null이면 아직 응답 전이다.
  const [clearResult, setClearResult] = useState(null)

  // 몇 번째 저장 시도인가. Retry가 올리면 아래 effect가 다시 돌아 같은 요청을 한 번 더 보낸다.
  const [saveAttempt, setSaveAttempt] = useState(1)

  // 런이 끝나면 음악을 멈춰 승리·패배 소리만 들리게 한다(J 결정, 2026-12-01). Try again은 이 컴포넌트를 새로
  // 만들므로(아래 key) 이 effect가 다시 돌아 음악이 처음부터 나온다.
  // 연습장은 App이 고른 곡(단수 방과 같은 곡)을 그대로 둔다.
  useEffect(() => {
    if (training) return
    playMusic(state.cleared || state.defeated ? null : dungeonMusic(tier.tier))
  }, [state.cleared, state.defeated, training, tier])

  // 마지막 몬스터(보스)가 죽은 순간부터 그림이 SLOW_MS 동안 느려지고, 결과창과 승리 소리는 그 뒤에 나온다
  // (J 결정, 2026-12-02). 시작 시각을 state가 아니라 ref에 두는 이유: 그림 레이어들은 렌더가 아니라 매 프레임
  // 이 값을 읽고, effect에서 state를 고치면 렌더가 한 번 더 일어난다(lint가 막는 모양). Try again은 이
  // 컴포넌트를 새로 만들므로(아래 key) ref는 판마다 null에서 다시 시작한다.
  //
  // 클리어는 사건 목록에 없는 상태라 soundsFor가 모른다. 아래 저장 effect와 나눈 이유: 저장은 Retry로 다시
  // 돌지만 이 소리는 한 번만 나야 한다. 창이 뜨기 전에 화면을 떠나면 정리 함수가 소리를 취소한다.
  const slowFromRef = useRef(null)
  // 무거운 한 방에 그림만 잠깐 멈추는 목록(hitStop.js). slowFromRef와 같은 길로 그림 레이어들에 넘긴다.
  const stopsRef = useHitStops(state.events)
  useEffect(() => {
    if (!state.cleared) return
    slowFromRef.current = performance.now()
    const id = setTimeout(() => playSound('win'), SLOW_MS)
    return () => clearTimeout(id)
  }, [state.cleared])

  // 마지막 몬스터가 죽으면(state.cleared) 서버에 클리어를 알리고 보상을 받는다.
  //
  // 입장과 달리 effect에 두는 이유: 클리어는 클릭이 아니라 틱이 만든 상태 변화라서, "이 값이
  // 바뀌었기 때문에" 일어나는 일이다. StrictMode가 effect를 두 번 돌리는 건 화면이 처음 뜰 때뿐이고
  // 그때 cleared는 언제나 false라 요청은 나가지 않는다. 클리어 뒤에는 규칙서가 상태를 얼려서
  // cleared가 다시 바뀌지 않으므로, 요청은 시도마다 한 번이다.
  //
  // 죽거나 포기한 런은 여기서 알리지 않는다. 다음 입장이 서버에서 failed로 닫는다(2026-11-27).
  useEffect(() => {
    if (!state.cleared) return

    async function reportClear() {
      try {
        const res = await fetch(`/api/dungeon/${run.runId}/complete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cleared: true }),
        })
        const data = await res.json()

        // 서버에는 이미 클리어로 적혀 있다. 보상도 그때 들어갔으므로 실패가 아니다. 얼마가 됐는지는
        // 플레이어를 새로 읽어서 맞춘다. status까지 보는 이유: 다른 탭에서 새 런을 열었으면 같은 reason이
        // 'failed'로 오는데, 그건 보상이 없는 진짜 거절이다.
        if (data.reason === 'run_already_ended' && data.details?.status === 'cleared') {
          const playerRes = await fetch('/api/player')
          if (!playerRes.ok) throw new Error(`could not load the player (${playerRes.status})`)
          const player = await playerRes.json()

          onPlayerChange(player)
          setAlreadySaved(true)
          return
        }

        if (!res.ok) {
          setCompleteError({ message: t('Rejected: {reason}', { reason: data.reason }), canRetry: res.status >= 500 })
          return
        }

        // 수확과 같은 모양이라 같은 방식으로 반영한다. gold·stacks는 서버가 계산한 "이제 얼마인가"를
        // 그대로 받는다 — 여기서 100을 더하면 보상 규칙이 두 곳에 생긴다. stacks는 문장을 못 받는
        // 시간 초과 클리어면 빈 배열이라, 줄 수만큼 mergeStack을 차례로 적용한다.
        //
        // highestTierCleared·openTiers는 기록이 오른 클리어에서만 숫자이고, 시간 초과나 실패면 null이다. null이면
        // 전에 알던 값을 그대로 둔다 — 그대로 덮으면 단수 방이 문을 전부 닫는다.
        onPlayerChange((prev) => ({
          ...prev,
          gold: data.gold,
          highestTierCleared: data.highestTierCleared ?? prev.highestTierCleared,
          openTiers: data.openTiers ?? prev.openTiers,
          stacks: data.stacks.reduce((stacks, updated) => mergeStack(stacks, updated), prev.stacks),
        }))
        setClearResult(data)
      } catch (err) {
        // 응답이 아예 없거나, JSON이 아닌 것이 온 경우(서버가 죽었을 때 프록시가 주는 HTML 에러 화면).
        setCompleteError({ message: t('Request failed: {message}', { message: err.message }), canRetry: true })
      }
    }

    reportClear()
    // runId와 onPlayerChange(App의 setPlayer)는 이 런 동안 바뀌지 않는다. 목록에 넣는 건 effect가
    // 읽는 값을 빠짐없이 적는 규칙 때문이고, 실제로 다시 돌게 만드는 건 cleared와 saveAttempt 둘이다.
  }, [state.cleared, saveAttempt, run?.runId, onPlayerChange])

  // 실패를 지우면 아래 clearPending이 다시 참이 되어 버튼들이 응답이 올 때까지 막힌다. 그래서 Retry를
  // 두 번 눌러 요청이 겹치는 일도 없다.
  function handleRetrySave() {
    setCompleteError(null)
    setSaveAttempt((n) => n + 1)
  }

  // 오른쪽 위 패널의 숫자. 둘 다 이미 있는 값에서 계산하고 따로 담지 않는다 — 담으면 원래 값과 어긋날 수 있다.
  // 남은 초는 제한 시간(1단 300초)에서 흐른 시간을 뺀 값이다.
  const remainingSeconds = training ? 0 : tier.timeLimitSeconds - (startedAt === null ? 0 : (now - startedAt) / 1000)
  // 카운트다운 숫자. 0 이하면 enter 응답을 기다리는 중이다.
  const secondsToStart = Math.ceil((countdownEndsAt - now) / 1000)
  // 전체 마릿수는 규칙서가 몬스터를 세운 재료(팩 구성)와 같은 곳에서 센다. 죽은 몬스터는 규칙서가
  // 배열에서 빼므로, 처치 수는 전체에서 남은 수를 뺀 것이다.
  const totalMonsters = templates.packs.reduce((sum, pack) => sum + pack.amount, 0)
  // 보스는 팩에 없어서(packNumber가 null) 이 숫자에 들지 않는다. 팩 몬스터를 다 잡으면 32/32다. 보스가 부른
  // 무리(summoned)도 처치 수와 상관없다.
  const packMonsters = state.monsters.filter((m) => m.packNumber !== null && !m.summoned)
  const killed = totalMonsters - packMonsters.length
  // 풀했지만 아직 안 잡은 수. 숫자는 처치와 합치고 막대에서만 색으로 나눈다(J 결정, 2026-12-01).
  const pulled = packMonsters.filter((m) => m.aggro).length

  // 클리어가 서버에 적혔는가. 순위표는 이게 참일 때만 그린다.
  const clearSaved = clearResult !== null || alreadySaved

  // 클리어는 했지만 서버의 답이 아직 안 온 동안. 이때는 Run again과 Leave를 둘 다 막는다 —
  // 서버는 새 런에 들어갈 때 열려 있는 런을 failed로 닫으므로, complete가 도착하기 전에 다시 들어가면
  // 클리어한 런이 실패로 닫혀 보상이 사라질 수 있다. 따로 담지 않고 계산하는 건 위의 숫자와 같은 이유다.
  const clearPending = state.cleared && !clearSaved && !completeError

  // 저장에 실패했고 다시 보낼 수 있는 동안. 새 런은 같은 이유로 계속 막지만 Leave는 풀어 준다 — 서버가
  // 오래 죽어 있을 때 화면에 갇히지 않게 하고, 보상을 포기하는 건 플레이어가 고른다(J 결정, 2026-11-30).
  // 다시 보내도 소용없는 거절이면 지킬 보상이 없으므로 Run again도 풀린다.
  const canRetrySave = completeError !== null && completeError.canRetry

  // 클리어 줄의 문장 아이콘. gained.crests는 개수뿐이라, 어떤 문장인지는 같은 응답의 stacks(바뀐 가방
  // 줄)에서 찾는다. 문장을 못 받은 클리어(시간 초과)는 stacks가 비어 있으므로 crests > 0일 때만 찾는다.
  const crestName =
    clearResult && clearResult.gained.crests > 0
      ? templates.stacks.find((s) => s.stackTemplateId === clearResult.stacks[0].stackTemplateId).name
      : null

  const templateOf = (monster) =>
    monster.dummy ? DUMMY_TEMPLATE : templates.monsters.find((t) => t.monsterTemplateId === monster.monsterTemplateId)
  const nameOf = (monster) => templateOf(monster).name

  // 나와 있는 보스. 나오기 전이거나 죽었으면 undefined다.
  const boss = state.monsters.find((m) => m.reach)
  // 방금 시전이 끊긴 몬스터들.
  const stoppedIds = new Set(state.stoppedCasts.map((s) => s.target))
  // 돌진 예고가 얼마나 찼는가(0~1). 진해질수록 곧 나간다.
  const chargeRatio = boss?.charge ? 1 - (boss.charge.releaseTick - state.tick) / CHARGE_WINDUP_TICKS : 0
  // 뿌리 폭발 예고도 같은 모양이다(0~1). 돌진과 같은 --charge 값을 쓰는 이유: 칸은 하나의 CSS 변수로 칠하고, 두 예고는
  // 시간이 겹치지 않게 짜여 있어서(rules.js ROOTS_FIRST_TICKS) 한 칸에 두 값이 필요한 순간이 없다.
  const rootsRatio = boss?.roots ? 1 - (boss.roots.releaseTick - state.tick) / ROOTS_WINDUP_TICKS : 0
  // 균열의 범위 표시는 켠 직후 한 번만 보였다가 사라진다(2026-12-06 J 요청: 장판 대신 이펙트만 남기기). 사라지는 정도는
  // 시계(ms)가 아니라 게임 틱으로 센다 — CSS 애니메이션이면 카메라가 움직일 때 칸이 재사용되며 처음부터 다시 시작한다.
  // 안 켜졌으면 endTick이 0이라 경과 틱이 지속 시간보다 커서 0이 된다.
  const riftElapsed = state.tick - (state.tilling.endTick - COOLDOWN_SKILLS.tilling.durationTicks)
  const riftFade = Math.max(0, 1 - riftElapsed / RIFT_FLASH_TICKS)

  // 뿌리가 터지는 그림. 터지는 틱에 boss.roots가 null이 되어 원 위치가 사라지므로, 사라지는 순간 위치와 틱을 따로
  // 적어 둔다. 프레임을 시계(ms)가 아니라 게임 틱으로 세는 이유: 카메라가 움직이면 칸이 다른 원으로 바뀌어 CSS
  // 애니메이션이 칸마다 다시 시작해 버리고, 틱이면 어느 칸이든 같은 프레임을 보여 준다(일시정지에도 함께 멈춘다).
  const rootsSpots = boss?.roots?.spots ?? null
  const lastRootsSpots = useRef(null)
  const [rootsBurst, setRootsBurst] = useState(null)
  useEffect(() => {
    if (lastRootsSpots.current && rootsSpots === null && !state.defeated && !state.cleared) {
      setRootsBurst({ spots: lastRootsSpots.current, startTick: state.tick })
    }
    lastRootsSpots.current = rootsSpots
    // 터지는 틱에 한 번만 보면 되고, 틱이 바뀔 때마다 다시 돌 이유가 없다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootsSpots])
  // 1~5번째 프레임만 쓴다. 0번(땅이 부푸는 장면)은 건너뛴다 — 피해가 들어가는 순간에 뿌리가 이미 올라와 있어야 한다.
  const burstFrame = rootsBurst ? state.tick - rootsBurst.startTick + 1 : 0
  const burstSpots = burstFrame >= 1 && burstFrame <= 5 ? rootsBurst.spots : null

  // 화면 배치(px). 창이 ×3 지도보다 작으면 지도 크기를 지키고 스크롤한다.
  const { scale, width: windowWidth, height: windowHeight } = useScale(MAP_ART, HUD_HEIGHT)
  const tileSize = FRAME_SIZE * scale
  const stageWidth = Math.max(windowWidth, MAP_ART.width * scale)
  const stageHeight = Math.max(windowHeight, MAP_ART.height * scale + HUD_HEIGHT)
  const mapHeight = CORRIDOR_HEIGHT * tileSize
  // 배율이 정수라 세로가 남는다. 남는 만큼 벽을 더 보여 주고, 벽을 다 보여 주고도 남으면 위아래로 나눈다.
  const spare = stageHeight - mapHeight - HUD_HEIGHT
  const wallShown = Math.min(spare, WALL_HEIGHT * scale)
  const mapTop = wallShown + Math.floor((spare - wallShown) / 2)

  // 카메라. 주인공 칸이 화면 가운데에 온다. 창 폭이 칸의 배수가 아니므로 격자는 양옆으로 넘치게 그리고
  // useMotions가 px로 민다. 내림은 픽셀 그림이 반 픽셀에 걸리지 않게 하려는 것이다.
  const heroLeft = Math.floor((stageWidth - tileSize) / 2)
  const leftColumns = Math.ceil(heroLeft / tileSize) + VIEW_MARGIN
  const columns = leftColumns * 2 + 1

  // 격자의 맨 왼쪽 칸이 복도의 몇 번째 칸(x)인가. 플레이어가 x = 0이면 음수다 — 복도 밖이 보인다는 뜻.
  const gridLeft = state.player.x - leftColumns

  // 격자는 이 칸에 맞춰 그리고, 걷는 동안의 "칸 사이"는 useMotions가 격자를 밀어서 보여 준다.
  const corridorRef = useRef(null)
  const barnRef = useRef(null)
  const motionsRef = useMotions({
    player: state.player,
    monsters: state.monsters,
    corridorRef,
    barnRef,
    heroLeft,
    leftColumns,
    step: tileSize,
    slowFromRef,
    stopsRef,
  })

  // 큰 타격에 복도 틀(칸·몸·이펙트)만 흔든다. 체력 막대·스킬 줄 같은 HUD는 이 틀 밖이라 움직이지 않는다.
  const shakeFrameRef = useRef(null)
  useShake({ events: state.events, monsters: state.monsters, scale, frameRef: shakeFrameRef, slowFromRef })

  // 격자의 칸을 위에서 아래로, 왼쪽에서 오른쪽으로 만든다.
  // col은 격자에서의 칸 번호(0부터), x는 복도에서의 칸 번호다. 둘을 섞지 말 것.
  const tiles = []
  for (let y = 0; y < CORRIDOR_HEIGHT; y++) {
    for (let col = 0; col < columns; col++) {
      const x = gridLeft + col

      // 복도는 x = 0 ~ CORRIDOR_LENGTH - 1이다. y는 물을 필요가 없다 — 바깥 for가
      // 복도 높이만큼만 돌기 때문이다.
      const inside = x >= 0 && x < CORRIDOR_LENGTH

      // 복도 좌표(x, y)끼리 비교한다. col을 쓰면 카메라가 움직일 때 엉뚱한 칸에 그려진다.
      // 한 칸에 여러 마리가 겹칠 수 있어서(2026-11-30) 하나만 찾지 않고 모두 고른다.
      const monsters = state.monsters.filter((m) => m.x === x && m.y === y)

      // 보스는 세 칸을 차지하므로 가운데가 아닌 칸을 눌러도 골라진다.
      const onBoss = inside && boss !== undefined && distanceBetween({ x, y }, boss) <= 0

      const isPlayer = x === state.player.x && y === state.player.y

      let className = 'tile'
      // 칸 표시는 "이 칸에 그런 몬스터가 있다"는 뜻이다. 그중 누구인지는 MonsterStack이 막대마다 단다.
      if (monsters.length > 0 || onBoss) className += ' tile-monster'
      if (monsters.some((m) => !m.reach && m.id === state.targetId)) className += ' tile-target'
      // Brutal Swing이 닿는 칸(내 줄 3칸과 앞 1줄 3칸)을 연하게 보여 준다. 바라보는 방향이 왜 중요한지 눈으로 보이게 하려는 것이다.
      if (inside && inSwingArea(state.player, x, y)) className += ' tile-swing'
      // Whirling Slash를 도는 동안은 틱이 닿는 칸(사거리 1, 특성이 있으면 2)을 칠한다. 몸이 겹친 적도 맞으므로 내 칸을 포함한다.
      if (inside && state.channel && inSpinArea(state.player, x, y)) {
        className += ' tile-spin'
      }
      // Tilling의 균열(3×3). 피해가 10% 더 들어가는 자리라 켠 순간에는 범위가 보여야 한다. 하지만 계속 칠해 두면
      // 이펙트를 가려서, 켠 뒤 1초만 보이고 옅어진다(riftFade). 어느 칸인지는 규칙서의 inRift가 정한다 —
      // 피해 계산과 같은 함수라 칠해진 칸과 실제로 세지는 칸이 어긋나지 않는다. 복도 밖은 균열이 걸쳐도
      // 칠하지 않는다(그 칸에는 아무것도 설 수 없다).
      const inRiftFlash = inside && riftFade > 0 && inRift(state, { x, y })
      if (inRiftFlash) className += ' tile-rift'
      // 보스의 돌진 예고. 균열처럼 규칙서의 함수로 칠해서 맞는 칸과 어긋나지 않는다.
      const inLane = inside && boss !== undefined && inChargeLane(boss, x, y)
      if (inLane) className += ' tile-charge'
      // 보스의 뿌리 폭발 예고(5단부터). 돌진 길과 같은 붉은 칠이다 — "붉은 칸은 나가라"가 하나의 약속이 되게 한다.
      const inRootsCircle = inside && boss !== undefined && inRoots(boss, x, y)
      if (inRootsCircle) className += ' tile-roots'
      // 그림 한 장(48×48)을 칸마다 잘라 깐다 — 울타리 문과 같은 방식이라 걸을 때 격자와 함께 밀린다. 이 칸이
      // 원의 어느 자리인지(0~2)를 --rx·--ry로 넘기고, CSS가 그림의 그 조각을 보여 준다.
      const warnCircle = inRootsCircle ? circleAt(boss.roots.spots, x, y) : undefined
      const burstCircle = inside && burstSpots ? circleAt(burstSpots, x, y) : undefined
      if (burstCircle) className += ' tile-roots-burst'
      const artCircle = burstCircle ?? warnCircle
      // 울타리 문은 그림 한 장을 줄마다 잘라 칸에 깐다. 그래야 걸을 때 격자와 함께 밀린다.
      const gate = inside && x === GATE_X && !state.gateOpen
      if (gate) className += ' tile-gate'

      tiles.push(
        // key는 복도 좌표(x)가 아니라 격자 좌표(col)다. 걸으면 x는 전부 바뀌지만
        // 격자의 칸은 그대로라, React가 같은 칸을 재사용하고 내용만 갈아끼운다.
        //
        // 몬스터 칸을 누르면 자동공격 대상으로 고른다(같은 칸을 다시 누르면 해제). 선택이
        // 일어나는 곳은 규칙서다 — 여기는 "이 몬스터를 골랐다"고 알리기만 한다. 여럿이 겹친 칸은 빈 곳을
        // 눌러서는 누구인지 정할 수 없으므로, 몸이나 막대를 눌러야 고른다.
        <div
          key={`${col},${y}`}
          className={className}
          style={
            gate || inLane || inRootsCircle || burstCircle || inRiftFlash
              ? {
                  '--gate-row': y,
                  '--rift-fade': riftFade,
                  '--charge': inRootsCircle && !inLane ? rootsRatio : chargeRatio,
                  ...(artCircle && {
                    '--rx': x - artCircle.x + ROOTS_RADIUS,
                    '--ry': y - artCircle.y + ROOTS_RADIUS,
                    '--frame': burstFrame,
                  }),
                }
              : undefined
          }
          onClick={
            onBoss || monsters.length === 1
              ? () => dispatch({ type: 'selectTarget', monsterId: onBoss ? boss.id : monsters[0].id })
              : undefined
          }
        >
          {monsters.length > 0 && (
            <MonsterStack
              monsters={monsters}
              templateOf={templateOf}
              targetId={state.targetId}
              stoppedIds={stoppedIds}
              tick={state.tick}
              withPlayer={isPlayer}
              scale={scale}
              roomAbove={mapTop + y * tileSize}
              onSelect={(monsterId) => dispatch({ type: 'selectTarget', monsterId })}
            />
          )}
          {/* 내 막대는 연두색이다 — 몬스터와 같은 빨강이면 붙어 싸울 때 어느 쪽이 내 체력인지 한눈에 안 갈린다. */}
          {isPlayer && <MiniHpBar data-body="player" hp={state.playerHp} max={state.playerMaxHp} className="mini-hp-player" />}
        </div>,
      )
    }
  }

  const buffed = state.tick < state.marketPriceRage.endTick
  // 결과창이 음식을 묻는 중인가. Esc 창에서 음식을 고르다 죽으면 그 선택은 버리고 결과창이 처음부터 뜬다.
  const resultChoosingFood = choosingFood && !menuOpen

  return (
    <div className="dungeon">
      <div className="dungeon-stage" style={{ '--scale': scale, width: stageWidth, height: stageHeight }}>
        {/* 헛간의 벽과 바닥, 그 위의 어둠과 등불. 칸과 몸은 이 둘보다 위라 어두워지지 않는다. */}
        <BarnLayer barnRef={barnRef} scale={scale} top={mapTop} tier={tier?.tier} />
        <LightLayer
          motionsRef={motionsRef}
          slowFromRef={slowFromRef}
          stopsRef={stopsRef}
          width={stageWidth}
          height={stageHeight}
          mapTop={mapTop}
          heroLeft={heroLeft}
          scale={scale}
        />

        <section ref={shakeFrameRef} className="corridor-frame" style={{ top: mapTop, height: mapHeight }}>
          {/* 칸 수·칸 크기를 CSS에 적지 않고 여기서 넘긴다. 이 숫자들이 두 파일에 적히면
              한쪽만 고쳤을 때 줄이 어긋난다. 줄 높이도 칸 크기로 정해서, 아래 canvas와 높이가 맞는다. */}
          <div
            ref={corridorRef}
            className="corridor"
            style={{
              gridTemplateColumns: `repeat(${columns}, ${tileSize}px)`,
              gridAutoRows: `${tileSize}px`,
            }}
          >
            {tiles}
          </div>
          {/* 몸(주인공·몬스터) 층. 칸보다 위, 체력 막대보다 아래다(game.css의 z-index). */}
          <SpriteLayer
            player={state.player}
            monsters={state.monsters}
            events={state.events}
            channel={state.channel}
            glowing={buffed}
            defeated={state.defeated}
            nameOf={nameOf}
            motionsRef={motionsRef}
            slowFromRef={slowFromRef}
            stopsRef={stopsRef}
            width={stageWidth}
            heroLeft={heroLeft}
            tile={tileSize}
          />
          {/* 복도 위에 겹친 이펙트 층. 사건과, 사건이 가리키는 칸을 찾는 데 필요한 것만 넘긴다. */}
          <EffectLayer
            events={state.events}
            monsters={state.monsters}
            nameOf={nameOf}
            player={state.player}
            pickups={state.pickups}
            channel={state.channel}
            tick={state.tick}
            raging={buffed && !state.defeated}
            // 끝난 판(죽음·클리어)은 상태가 멈춰서 디버프가 남아 있어도 불꽃을 끈다.
            bursting={state.bursting !== null && !state.defeated && !state.cleared}
            rift={state.tick < state.tilling.endTick && !state.defeated && !state.cleared ? state.tilling : null}
            motionsRef={motionsRef}
            slowFromRef={slowFromRef}
            stopsRef={stopsRef}
            width={stageWidth}
            heroLeft={heroLeft}
            tile={tileSize}
          />
        </section>

        {/* 보스 체력. 벽에 자리가 있으면 벽에, 없으면 지도 맨 위에 놓는다. */}
        {boss && (
          <section className="boss-bar" style={{ top: Math.max(8, mapTop - 40) }}>
            <HudBar
              className="hud-bar-enemy"
              ratio={boss.hp / boss.maxHp}
              left={
                boss.empower > 0
                  ? `${t(nameOf(boss))}  ${t('ATK +{n}%', { n: Math.round(boss.empower * EMPOWER_PER_STACK * 100) })}`
                  : t(nameOf(boss))
              }
              right={percent(boss.hp / boss.maxHp)}
            />
            {/* 끊어야 하는 시전. 몸 위가 아니라 체력 막대 밑에 크게 두어 3×3 몸 어디에 서 있든 보인다. */}
            {boss.drain && (
              <HudBar
                className="hud-bar-cast"
                ratio={(boss.drain.endTick - state.tick) / DRAIN_DURATION_TICKS}
                left={t('Root Drain')}
              />
            )}
            {/* 끊을 수 없는 시전은 회색 막대가 차오른다(WoW의 차단 불가 시전과 같은 읽기). */}
            {boss.summon && (
              <HudBar
                className="hud-bar-cast hud-bar-unstoppable"
                ratio={1 - (boss.summon.releaseTick - state.tick) / SUMMON_WINDUP_TICKS}
                left={t('Call the Swarm')}
              />
            )}
            {/* 끊긴 시전 막대는 초록으로 가득 채워 잠깐 남긴다. */}
            {!boss.drain && stoppedIds.has(boss.id) && (
              <HudBar className="hud-bar-cast hud-bar-stopped" ratio={1} left={t('Interrupted!')} />
            )}
          </section>
        )}

        {/* 단수·남은 시간·처치 수(WoW의 WarpDeplete 자리)와 그만두기 버튼. 버튼 말고는 클릭을 통과시킨다. */}
        <section className="run-panel" style={{ top: mapTop + 8 }}>
          {training ? (
            <>
              <div className="run-panel-sub">
                <span>{t('Training')}</span>
              </div>
              <button type="button" className="hud-button leave-button" onClick={() => dispatch({ type: 'reset' })}>
                <kbd className="main-key">R</kbd>
                {t('Reset')}
              </button>
              <button type="button" className="hud-button leave-button" onClick={onBack}>{t('Leave')}</button>
            </>
          ) : (
            <>
              <div className="run-panel-sub">
                <span>{t('Tier {n}', { n: tier.tier })}</span>
                <span>{t('Dungeon')}</span>
              </div>
              <div className="run-panel-clock">
                <strong className={remainingSeconds < 0 ? 'run-panel-time overtime' : 'run-panel-time'}>
                  {formatTimer(remainingSeconds)}
                </strong>
                <span>/ {formatTimer(tier.timeLimitSeconds)}</span>
              </div>
              <HudBar className="hud-bar-time" ratio={remainingSeconds / tier.timeLimitSeconds} />
              <HudBar
                className="hud-bar-kills"
                ratio={killed / totalMonsters}
                extraRatio={pulled / totalMonsters}
                left={`${killed + pulled}/${totalMonsters}`}
                right={percent((killed + pulled) / totalMonsters)}
              />
              {/* 런을 그만두는 버튼은 이 판 밑에 붙인다(J, 2026-12-04). 아래 띠 오른쪽 끝에 있다가 딜 미터에 자리를
                  내줬다. 판 안에 두면 판이 커지는 큰 창에서도 겹치지 않는다. */}
              {/* 시작하기 전에는 단수 방으로 물러난다. enter 요청이 나간 뒤에는 막는다 — 물러나면 방금 열린 런이 남는다. */}
              {!state.gateOpen && (
                <button
                  type="button"
                  className="hud-button leave-button"
                  onClick={onBack}
                  disabled={secondsToStart <= 0}
                >
                  {t('Leave')}
                </button>
              )}
              {/* 클리어하면 결과창의 Leave가 같은 일을 하므로 숨긴다. */}
              {/* 싸우는 중에는 Esc와 같은 창을 연다 — 한 번 눌러 런이 끝나지 않게(2026-12-10 J). 죽은 뒤에는
                  결과창에 홈으로 가는 버튼이 없어서 이 버튼이 바로 나간다. */}
              {state.gateOpen && !state.cleared && (
                <button type="button" className="hud-button leave-button" onClick={state.defeated ? onLeave : toggleMenu}>
                  {!state.defeated && <kbd className="main-key">Esc</kbd>}
                  {t('Abandon run')}
                </button>
              )}
            </>
          )}
        </section>

        {/* 아래 띠(WoW의 WeakAuras 자리, HUD C): 가운데 한 기둥에 분노·체력·스킬을 쌓고, 왼쪽에 내 버프,
            오른쪽에 딜 미터. 지도를 가리지 않게 띠 안에만 둔다. 대상 프레임(체력 막대·출혈 아이콘)은 2026-12-04에
            뺐다(J) — 대상의 체력은 머리 위 막대와 파란 테두리로 이미 보인다. */}
        <section className="hud" style={{ top: mapTop + mapHeight }}>
          <div className="hud-left">
            <CastTracker casts={state.recentCasts} />
            <div className="hud-buffs">
              {buffed && (
                <AuraIcon
                  icon={SKILL_ICONS.marketPriceRage}
                  seconds={secondsLeft(state.tick, state.marketPriceRage.endTick)}
                  ratio={(state.marketPriceRage.endTick - state.tick) / COOLDOWN_SKILLS.marketPriceRage.durationTicks}
                />
              )}
              {/* 파열(어픽스)은 버프 오른쪽, 가운데 기둥 쪽에 둔다. 체력 막대 위는 띠 높이가 고정이라 지도를 덮게 돼서
                  이 칸으로 옮겼다(J, 2026-12-04). */}
              {state.bursting && (
                <AuraIcon
                  icon={SKILL_ICONS.bursting}
                  seconds={secondsLeft(state.tick, state.bursting.endTick)}
                  ratio={(state.bursting.endTick - state.tick) / BURSTING_DURATION}
                  stacks={state.bursting.stacks}
                  debuff
                />
              )}
            </div>
          </div>

          <div className="hud-center">
            {/* 분노(Rage). 다섯 칸으로 세는 자원이라 칸을 나눠 그린다. 분노는 정수 단위(1c = 10)라, 칸
                i가 차려면 (i + 1)c 이상이어야 한다. */}
            <div className="rage-bar">
              {Array.from({ length: 5 }, (_, i) => (
                <div
                  key={i}
                  className={state.rage >= (i + 1) * RAGE_PER_POINT ? 'rage-cell rage-cell-full' : 'rage-cell'}
                />
              ))}
            </div>
            {/* 가운데 기둥이 좁아서 퍼센트는 빼고 숫자 하나만 가운데에 둔다. */}
            <HudBar
              className="hud-bar-hp"
              ratio={state.playerHp / state.playerMaxHp}
              left={state.playerHp}
              right={state.shield > 0 ? `+${state.shield}` : undefined}
            />
            <SkillBar state={state} attackPower={state.playerAttackPower} talents={state.talents} />
          </div>

          <DamageMeter meter={state.meter} />
        </section>

        {!state.gateOpen && secondsToStart > 0 && (
          <p className="run-countdown" style={{ top: mapTop + tileSize, margin: 0 }}>{secondsToStart}</p>
        )}

        {/* Esc 창. 죽거나 깨면 사라지고 결과창이 뜬다. */}
        {menuOpen && !state.defeated && !state.cleared && (
          <div className="run-result-place" style={{ top: mapTop, height: mapHeight }}>
            {choosingFood ? (
              <section className="run-result">{foodStep(onRestart)}</section>
            ) : (
              <RunMenu onResume={toggleMenu} onRestart={() => askFood(onRestart)} onTiers={onBack} onHome={onLeave} />
            )}
          </div>
        )}

        {/* 결과창. 런이 끝난 뒤라 칸을 덮어도 된다(J 결정, 2026-12-01). 죽었든 깼든 같은 자리에 뜬다. */}
        {(state.defeated || state.cleared) && (
          // 클리어 창만 느려지는 동안 기다렸다 나타난다(game.css의 result-in). 기다리는 시간을 CSS에 따로 적지
          // 않고 SLOW_MS를 넘긴다. 죽었을 때는 바로 뜬다.
          <div
            className={state.cleared ? 'run-result-place result-in' : 'run-result-place'}
            style={{ top: mapTop, height: mapHeight, '--slow-ms': `${SLOW_MS}ms` }}
          >
            <section className="run-result">
              {resultChoosingFood && foodStep(retryWith)}

              {/* 백로그: 죽어도 페널티는 없다. 마을로 나가기는 Abandon run이다. Tiers는 새로 연 높은 단에서 지고
                  한 단 내려가려는 경우를 위해 실패 창에도 둔다(J 결정, 2026-12-03). 마을을 돌아 다시 걸어오지 않게. */}
              {!resultChoosingFood && state.defeated && (
                <>
                  <h2 className="run-result-title overtime">{t('Defeated')}</h2>
                  <div className="run-result-row">
                    <button type="button" className="hud-button" onClick={handleAgain} disabled={starting}>{t('Try again')}</button>
                    <button type="button" className="hud-button" onClick={onBack}>{t('Tiers')}</button>
                  </div>
                </>
              )}

              {/* 보상은 응답이 온 뒤에만 그린다 — 응답 전이나 실패했을 때는 아직 받지 못한 보상이라서다
                  (실패 이유는 아래 줄이 보여 준다). */}
              {!resultChoosingFood && state.cleared && (
                <>
                  <h2 className="run-result-title">{t('Cleared')}</h2>
                  <div className="run-result-row">
                    {clearResult?.overtime && <span className="overtime">{t('Overtime')}</span>}
                    {clearResult && (
                      <span>
                        <img src="/art/greenhouse/Coin.png" alt="" className="coin-icon" /> +{clearResult.gained.gold}
                      </span>
                    )}
                    {crestName && (
                      <span>
                        <Icon of={crestName} className="stack-icon" /> +{clearResult.gained.crests}
                      </span>
                    )}
                    {alreadySaved && <span>{t('Saved')}</span>}
                  </div>
                  {/* 클리어를 서버에 알리지 못했을 때만 보인다. 보상은 서버가 주므로 받지 못했다는 뜻이다. */}
                  {completeError && <p className="overtime">{completeError.message}</p>}
                  <div className="run-result-row">
                    {canRetrySave && <button type="button" className="hud-button" onClick={handleRetrySave}>{t('Retry')}</button>}
                    <button
                      type="button"
                      className="hud-button"
                      onClick={handleAgain}
                      disabled={starting || clearPending || canRetrySave}
                    >
                      {t('Run again')}
                    </button>
                    {/* 단수 방으로. 시작 전 Leave와 같은 onBack이다 — 단수 방은 방금 깬 단의 문 앞에 세우고, 클리어
                        응답이 openTiers를 이미 고쳐 놓았으므로 새로 열린 문도 보인다. 응답 전에는 Leave와 같은 이유로
                        막는다 — 보상이 적히기 전에 화면을 떠나면 안 된다. */}
                    <button type="button" className="hud-button" onClick={onBack} disabled={clearPending}>{t('Tiers')}</button>
                    <button type="button" className="hud-button" onClick={onLeave} disabled={clearPending}>{t('Leave')}</button>
                  </div>
                </>
              )}

              {/* 순위는 클리어가 서버에 적힌 뒤에 그린다. Leaderboard는 뜰 때 순위를 받으므로, 먼저 그리면 방금
                  깬 기록이 서버에 적히기 전의 순위를 보여 준다. 이름은 여기서만 정한다(J 결정, 2026-11-27).
                  저장한 이름은 App의 player에도 넣어 둔다 — 다음 클리어 때 칸이 그 이름으로 채워져 있게. */}
              {!resultChoosingFood && clearSaved && (
                <Leaderboard
                  title={t('Leaderboard')}
                  nickname={nickname}
                  onNicknameSaved={(saved) => onPlayerChange((prev) => ({ ...prev, nickname: saved }))}
                />
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

// key가 바뀌면 React는 DungeonRun을 지우고 새로 만들어서, 상태(체력·몬스터·위치)와 타이머가 전부 처음으로
// 돌아간다. 상태를 되돌리는 reset 이벤트를 따로 만들지 않아도 되는 가장 짧은 방법이다. runId가 아니라 attempt인
// 이유: 첫 판은 복도에 선 뒤에야 런이 열려서, runId로 하면 문이 열리는 순간 서 있던 자리가 처음으로 돌아간다.
function Dungeon({ attempt, ...props }) {
  return <DungeonRun key={attempt} {...props} />
}

export default Dungeon
