import { useState, useEffect, useRef } from 'react'
import { playSound } from '../audio.js'
import ItemIcon from '../components/ItemIcon.jsx'
import Tooltip from '../components/Tooltip.jsx'
import LoopEffects from '../components/LoopEffects.jsx'
import { cropStage } from '../crops.js'
import { harvestSound } from '../sounds.js'
import GREENHOUSE_EFFECTS from '../greenhouseEffects.json'
import { mergeStack } from '../stacks.js'
import { stackTooltip } from '../tooltips.js'
import { useHover } from '../useHover.js'
import { useScale } from '../useScale.js'
// 밭 옆의 주인공은 홈 화면의 .avatar를 그대로 쓴다(거처와 같은 이유 — 그림자·숨쉬기 박자가 같아야 한다).
import './home.css'
import './greenhouse.css'
import { t } from '../i18n.js'

// 온실. 심고 거두는 일이 전부 여기서 일어난다 — 메인 화면에 보이는 밭은
// 들어오는 문이고, 실제 작업대는 이 화면이다(백로그 2026-08-26에 갈라짐).

// 좌표는 전부 시안의 360×200 창을 기준으로 한 아트 px이다(정본은 mockups/gfx/greenhouse/REPORT.md).
// 방 그림(art/greenhouse/Room.png)은 그보다 크고, margin은 창의 왼쪽·위로 나간 폭이다.
const PICTURE = { width: 544, height: 352, marginLeft: 92, marginTop: 76 }

// 배율을 정할 때 재는 영역. 중요한 것(간판부터 작업대 바닥까지)이 x 14..345, y 13..187에 다 들어 있다.
const FIT_ART = { width: 344, height: 176 }
const FIT_LEFT = 8
const FIT_TOP = 12

// 밭 칸(흙 27×16), 5×5. 칸 사이 1px은 그림 속 나무 줄이다.
const plotCell = (i) => [110 + 28 * (i % 5), 39 + 17 * Math.floor(i / 5)]

// 씨앗 카드 그림(68×33)의 왼쪽 위. 카드 몸통은 그 안의 (2,2)부터 64×29다.
// 카드 사이에 바닥이 22px 보이고, 가운데 두 장의 바깥 끝이 밭·명판의 양 끝(105..254)과 맞는다.
const cardCell = (i) => [17 + 86 * i, 155]

// Crops.png의 줄 순서. 작물 이름(DB의 name)이 열쇠다 — ItemIcon의 FILES와 같은 방식.
const CROP_ROWS = ['Wheat', 'Potato', 'Chili Pepper', 'Ironroot']

// 심기·거두기 띠 한 칸의 크기와, 밭 칸 왼쪽 위에서 띠 칸 왼쪽 위까지의 거리(정본은 mockups/gfx/fx/REPORT.md).
// 띠가 칸보다 큰 것은 작물이 위로 솟고 흙이 옆으로 튀기 때문이다. 시트(art/greenhouse/Harvest.png·Plant.png)는
// 줄 = 작물(CROP_ROWS 순서), 칸 = 프레임이다.
const PLOT_EFFECT_BOX = {
  harvest: { dx: -8, dy: -26, width: 43, height: 42 },
  plant: { dx: -4, dy: -10, width: 35, height: 26 },
}

// 잭팟이 터진 칸에서 퍼지는 반짝이들. 밭 칸 안에 놓이며, 칸이 position: absolute라
// 여기의 절대 위치가 그 칸을 기준으로 잡힌다.
//
// at을 key로 받는 이유는 이 컴포넌트를 매번 새로 만들기 위해서다. 같은 요소에
// 같은 애니메이션을 다시 걸면 브라우저가 다시 돌리지 않는다.
//
// 처음에는 ⭐ 이모지였다. 픽셀 그림 위에서 매끈한 이모지가 튀어서, 다 자란 칸의 반짝이 그림을 같이 쓴다(J 결정 2026-12-02).
function Stars({ count, at }) {
  return (
    // 별이 열여덟이면 씨앗이 4개 나온 2%다. 크기와 거리를 CSS가 알아야 해서
    // 개수를 클래스로 한 번 더 옮긴다 — CSS는 count를 볼 수 없다.
    <span className={`greenhouse-stars${count >= 18 ? ' greenhouse-stars-big' : ''}`} key={at}>
      {Array.from({ length: count }, (_, i) => (
        // 별을 원 둘레에 고르게 나눠 세운다. CSS가 이 각도로 회전한 뒤 바깥으로
        // 밀어내므로, 별마다 x와 y를 따로 계산할 필요가 없다.
        <span
          key={i}
          className="greenhouse-star"
          style={{ '--angle': `${(360 / count) * i}deg` }}
        />
      ))}
    </span>
  )
}

function Greenhouse({ templates, player, onPlayerChange, onLeave }) {
  // 시간이 흐르는 것은 React 입장에서 아무 사건도 아니다. 아무도 알려주지 않으면
  // 다시 그릴 이유가 없어서 남은 시간이 멈춰 있다. 그래서 "지금"을 state에 담고
  // 1초마다 갈아끼운다 — 시간의 흐름을 React가 아는 사건으로 번역하는 것이다.
  //
  // 초기값을 Date.now()가 아니라 () => Date.now()로 넘긴다. 앞의 모양은 render
  // 중에 호출되어 순수성 규칙에 걸리지만, 화살표로 감싸면 React가 첫 렌더에 한 번
  // 불러 쓰고 만다. 린트로 둘을 직접 돌려서 확인한 결과다.
  const [now, setNow] = useState(() => Date.now())
  const [hover, bind] = useHover()

  // 손에 든 씨앗. 객체가 아니라 id 하나만 담는다 — 작물 정보가 필요하면 cropOf로
  // 찾으면 되고, 그래야 같은 사실이 templates와 state 두 곳에 생기지 않는다.
  //
  // 심고 나서도 풀지 않는다. 밭이 25칸이라 같은 작물을 여러 칸에 잇달아 심는 것이
  // 기본 동작이기 때문이다.
  const [selectedCropId, setSelectedCropId] = useState(null)

  // 문자열 하나가 아니라 객체다. 거두기가 성공하면 글자만이 아니라 별을 몇 개
  // 어떻게 그릴지도 함께 정해지는데, 그 둘은 항상 같이 바뀌므로 같이 둔다.
  // 따로 두면 "메시지는 지웠는데 별은 남은" 상태를 만들 수 있다.
  //
  // { text, seeds } — seeds는 거두기가 성공했을 때만 있다.
  const [message, setMessage] = useState(null)

  // 몇 번째 수확인가. 화면에 이 숫자를 그리지는 않는다 — 아래 메시지의 key로만
  // 쓴다. 같은 요소에 같은 애니메이션을 다시 걸면 브라우저가 다시 돌리지 않아서,
  // 잭팟이 연달아 터지면 두 번째가 조용해지는 것을 막으려는 것이다.
  //
  // Date.now()를 쓸 수도 있었지만 린터가 순수하지 않은 호출로 잡는다. 이벤트
  // 핸들러 안이라 실제로는 안전한데, 린터는 이 함수가 언제 불리는지 알 수 없어서
  // 보수적으로 막는다. 규칙이 틀렸다고 끄는 것보다, 애초에 순수한 값을 세는 쪽이
  // 낫다고 판단했다 (2026-09-07).
  const [harvestCount, setHarvestCount] = useState(0)

  // 칸 위로 뜨는 ×n(2개부터). { [칸 번호]: { seeds, at } }.
  const [seedPops, setSeedPops] = useState({})

  // 화면 가운데 대박 배너(3개부터). { seeds, at, plotNumber }.
  //
  // message와 따로 두는 이유: 칸을 잇달아 거두면 다음 수확이 message를 바로 갈아치워서 배너가 보이자마자
  // 사라진다. 배너는 자기 애니메이션이 끝나야 지운다.
  const [jackpot, setJackpot] = useState(null)
  const stageRef = useRef(null)
  // 연출의 순번. harvestCount는 응답이 겹치면 같은 값을 두 번 줄 수 있어서 ref로 따로 센다.
  const celebrationRef = useRef(0)

  // 지금 도는 심기·거두기 띠. { [칸 번호]: { kind: 'harvest' | 'plant', cropName } }.
  //
  // 대장간처럼 마지막 하나만 기억하지 않는다. 다 자란 칸을 잇달아 거두는 것이 기본 동작이라, 마지막 것만
  // 기억하면 앞 칸의 띠가 도중에 끊긴다. 띠가 끝나면 그 칸 항목만 지운다(clearPlotEffect).
  const [plotEffects, setPlotEffects] = useState({})

  useEffect(() => {
    // setInterval이 돌려주는 id를 받아둬야 한다. 없으면 멈출 방법이 사라진다.
    const id = setInterval(() => setNow(Date.now()), 1000)

    // StrictMode가 개발 중에 이 effect를 일부러 두 번 돌린다 — 정리를 빠뜨린
    // 코드를 즉시 드러내려는 장치다. 정리하지 않으면 화면에 들어간 순간부터
    // 타이머가 2개고, Leave 후 다시 들어올 때마다 늘어난다. 사라진 화면을
    // 갱신하려는 호출이라 에러도 경고도 없이 조용히 쌓인다.
    return () => clearInterval(id)
  }, [])
  // ↑ 빈 배열이라 처음 한 번만 실행된다. 타이머는 한 번만 걸면 되기 때문이다.

  // 대박 연출은 아무 키나 누르거나 어디든 누르면 닫는다. 배너는 클릭을 가로채지 않으므로(pointer-events: none)
  // 밭 칸을 눌러 닫으면 그 칸도 그대로 거둔다.
  useEffect(() => {
    if (jackpot === null) return
    // 누르고 있던 키의 자동 반복은 새로 누른 것이 아니다. 마우스에는 repeat이 없어 늘 닫힌다.
    const close = (e) => {
      if (!e.repeat) setJackpot(null)
    }
    window.addEventListener('keydown', close)
    window.addEventListener('pointerdown', close)
    return () => {
      window.removeEventListener('keydown', close)
      window.removeEventListener('pointerdown', close)
    }
  }, [jackpot])

  // crop_template에는 이름도 아이콘도 없다. 밭 한 칸을 그리려면 작물 정의를
  // 거쳐 수확물 아이템까지 한 번 더 건너가야 하는 이유가 그것이다 — 감자의
  // 이름과 그림을 stack_template 한 곳에만 두기로 한 대가다.
  const cropOf = (id) => templates.crops.find((c) => c.cropTemplateId === id)
  const stackOf = (id) => templates.stacks.find((s) => s.stackTemplateId === id)
  const heldOf = (id) =>
    player.stacks.find((s) => s.stackTemplateId === id)?.amount ?? 0

  // 띠가 다 돌면 그 칸 항목을 지운다. 원본 객체를 고치지 않고 복사본에서 지운다 — state는 새 객체를 줘야
  // React가 바뀐 줄 안다.
  function clearPlotEffect(plotNumber) {
    setPlotEffects((prev) => {
      const next = { ...prev }
      delete next[plotNumber]
      return next
    })
  }

  // 남은 초를 "2:14" 모양으로 만든다. 초가 한 자리일 때 "2:4"가 되지 않도록
  // 두 자리를 0으로 채운다.
  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    return `${m}:${String(s).padStart(2, '0')}`
  }

  // 빈 칸 하나에 손에 든 씨앗을 심는다.
  //
  // 어느 씨앗이 들어가는지는 보내지 않는다. crop_template이 정하는 값이라 서버가
  // 읽는다 — 장착에서 슬롯을 서버가 읽기로 한 것과 같은 이유다.
  async function handlePlant(plotNumber) {
    setMessage(null)

    try {
      const res = await fetch(`/api/plots/${plotNumber}/plant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cropTemplateId: selectedCropId }),
      })
      const data = await res.json()

      // 409나 404는 fetch 입장에서 실패가 아니다. 응답이 정상적으로 도착했으므로
      // catch로 가지 않는다 — 상태 코드는 res.ok로 직접 봐야 한다.
      if (!res.ok) {
        playSound('reject')
        setMessage({ text: t('Rejected: {reason}', { reason: data.reason }) })
        return
      }

      // 서버 DB가 바뀌었다고 화면이 아는 것은 아니다. 응답으로 받은 것을 내 손의
      // player에도 반영해야 새로고침 없이 밭에 나타난다.
      //
      // 응답에는 바뀐 것만 실려 온다 — 칸 하나(data.plot)와 줄어든 씨앗
      // 하나(data.seedStack). 나머지 24칸과 다른 재료들은 건드리지 않는다.
      //
      // 심을 씨앗은 반드시 갖고 있으므로 여기서 mergeStack은 갈아끼우는 갈래로만
      // 간다. 그래도 쓰는 이유는 같은 일을 두 모양으로 적어 두지 않으려는 것이다.
      onPlayerChange((prev) => ({
        ...prev,
        plots: prev.plots.map((p) =>
          p.plotNumber === data.plot.plotNumber ? data.plot : p,
        ),
        stacks: mergeStack(prev.stacks, data.seedStack),
      }))
      // 작물 이름은 손에 든 씨앗이 아니라 서버가 돌려준 칸에서 읽는다. 실제로 심긴 것이 그것이다.
      const planted = stackOf(cropOf(data.plot.cropTemplateId).cropStackTemplateId).name
      setPlotEffects((prev) => ({ ...prev, [data.plot.plotNumber]: { kind: 'plant', cropName: planted } }))
      playSound('plant')
    } catch (err) {
      playSound('reject')
      setMessage({ text: t('Request failed: {message}', { message: err.message }) })
    }
  }

  // 다 자란 칸 하나를 거둔다.
  //
  // 심기와 달리 body가 없다. 어느 칸인지는 URL에 있고 나머지는 전부 서버가 아는
  // 값이라 보낼 것이 없다. 그래서 Content-Type 헤더도 필요 없다 — 헤더는 "지금
  // 보내는 몸통이 어떤 형식인가"를 알리는 것인데, 몸통이 없으니 알릴 것도 없다.
  async function handleHarvest(plotNumber) {
    setMessage(null)

    try {
      const res = await fetch(`/api/plots/${plotNumber}/harvest`, {
        method: 'POST',
      })
      const data = await res.json()

      // 안 자란 칸을 눌렀을 때 여기로 온다 — not_ready. 화면에서 안 막기로 했으니
      // 서버의 거절 경로가 실제로 도는 것을 눈으로 보게 된다.
      if (!res.ok) {
        playSound('reject')
        setMessage({ text: t('Rejected: {reason}', { reason: data.reason }) })
        return
      }

      // 거두기는 셋을 한꺼번에 바꾼다 — 칸이 비고, 스택 둘이 늘고, 골드가 붙는다.
      //
      // 골드는 서버가 계산한 잔액을 그대로 받는다. 이쪽에서 더하면 harvest_gold가
      // 두 곳에 생기고, 요청이 겹쳤을 때 화면의 숫자가 DB와 어긋난다.
      //
      // 스택은 안쪽 mergeStack이 만든 새 배열을 바깥이 다시 받는다. 수확물은
      // 없던 줄이라 붙고 씨앗은 있던 줄이라 갈아끼워지는데, 어느 쪽인지 여기서
      // 가릴 필요가 없다 — mergeStack이 각각 알아서 고른다.
      onPlayerChange((prev) => ({
        ...prev,
        gold: data.gold,
        plots: prev.plots.map((p) =>
          p.plotNumber === data.plot.plotNumber ? data.plot : p,
        ),
        stacks: mergeStack(
          mergeStack(prev.stacks, data.stacks[0]),
          data.stacks[1],
        ),
      }))

      // 무엇이 들어왔는지 한 줄로 알린다. 이름과 아이콘은 응답에 없고 templates에
      // 있으므로 여기서 붙인다 — 서버가 같은 이름을 모든 응답에 싣지 않기로 한
      // 결정의 대가이자 목적이다.
      const cropStack = stackOf(data.stacks[0].stackTemplateId)
      const seedStack = stackOf(data.stacks[1].stackTemplateId)

      // 칸은 이미 비었다(data.plot). 띠의 첫 칸이 다 자란 작물 그림과 같아서, 빈 칸 위에서 틀면 이어 보인다.
      setPlotEffects((prev) => ({ ...prev, [plotNumber]: { kind: 'harvest', cropName: cropStack.name } }))

      // 완성된 문장이 아니라 조각으로 담는다. <Icon>은 글자가 아니라 "무엇을
      // 그릴지 적은 객체"라서 문자열 안에 못 들어간다 — 넣으면 [object Object]가
      // 찍힌다. 조립은 아래 렌더가 한다.
      setMessage({
        crop: { name: cropStack.name, amount: data.gained.crop },
        gold: data.gained.gold,

        // 씨앗 상자에 개수를 안 넣는다. 아래 seeds가 이미 같은 값을 들고 있어서
        // 두 곳에 두면 한쪽만 고쳐지는 날이 오는데, 그 seeds를 여기로 옮길 수도
        // 없다 — 잭팟 판정이 세 곳에서 그 값을 본다. 상자 안은 "메시지에 그릴
        // 것"이고 seeds는 "이 수확이 대박인가"라서, 같은 숫자지만 다른 일을 한다.
        seed: { name: seedStack.name },

        seeds: data.gained.seeds,

        // 별이 터질 자리. 메시지 줄에서 터뜨렸더니 <p>가 가로 폭을 다 차지해서
        // 글자와 동떨어진 곳에서 터졌다. 어느 칸이 대박이었는지도 보이는 편이
        // 나아서 칸으로 옮겼다 (2026-09-07).
        plotNumber,
      })

      // 이 한 줄이 애니메이션을 다시 트리거한다. 값 자체는 아무 데도 안 보이고,
      // 달라진다는 사실만이 일을 한다.
      //
      // 앞의 값을 받아 더하는 모양을 쓴다. onPlayerChange가 prev를 받는 것과
      // 같은 이유다 — 지금 화면에 있는 숫자가 아니라 React가 들고 있는 최신 값에
      // 더해야 연달아 눌렀을 때 세다 만 숫자가 나오지 않는다.
      setHarvestCount((n) => n + 1)

      playSound(harvestSound(data.gained.seeds))
      celebrate(plotNumber, data.gained.seeds)
    } catch (err) {
      playSound('reject')
      setMessage({ text: t('Request failed: {message}', { message: err.message }) })
    }
  }

  // 거둔 씨앗이 2개 이상일 때의 연출. 2개는 칸 위 ×2까지, 3개부터 배너·번쩍임·흔들림.
  function celebrate(plotNumber, seeds) {
    if (seeds < 2) return
    // 같은 칸에서 또 터져도 처음부터 다시 돌도록 시각이 아니라 순번을 key로 쓴다.
    celebrationRef.current += 1
    const at = celebrationRef.current
    setSeedPops((prev) => ({ ...prev, [plotNumber]: { seeds, at } }))
    if (seeds < 3) return
    setJackpot({ seeds, at, plotNumber })

    // class를 붙였다 떼는 대신 animate()를 쓴다 — 잇달아 터져도 매번 처음부터 흔들린다.
    const power = (seeds >= 4 ? 3 : 1.5) * scale
    stageRef.current?.animate(
      [0, -1, 1, -0.7, 0.7, -0.3, 0].map((x, i) => ({ transform: `translate(${x * power}px, ${(i % 2 ? 1 : -1) * Math.abs(x) * power * 0.5}px)` })),
      { duration: seeds >= 4 ? 450 : 280 },
    )
  }

  function clearSeedPop(plotNumber) {
    setSeedPops((prev) => {
      const next = { ...prev }
      delete next[plotNumber]
      return next
    })
  }

  // 별을 몇 개 그릴지. 4개는 두 주사위가 다 터진 2%라 18개, 3개는 10개.
  //
  // 잭팟이 아닌 경우가 0인 것은 방어다 — 아래에서 seeds >= 3일 때만 그리므로
  // 0이 실제로 쓰이지는 않지만, 무엇이 들어가든 상관없는 자리에 뜻이 없는 숫자를
  // 남기지 않는다.
  //
  // message는 null일 수 있다. ?. 로 꺼낸 undefined는 어느 비교에도 false라
  // 그대로 마지막 갈래로 떨어진다.
  const starCount = jackpot?.seeds >= 4 ? 18 : 10

  const { scale, width, height } = useScale(FIT_ART)
  const stageWidth = Math.max(width, FIT_ART.width * scale)
  const stageHeight = Math.max(height, FIT_ART.height * scale)
  // 내림은 픽셀 그림이 반 픽셀에 걸리지 않게 하려는 것이다.
  const left = Math.floor((stageWidth - FIT_ART.width * scale) / 2) - FIT_LEFT * scale
  const top = Math.floor((stageHeight - FIT_ART.height * scale) / 2) - FIT_TOP * scale

  // 아트 px 사각형 → 화면 px.
  const place = (x, y, w, h) => ({
    left: x * scale,
    top: y * scale,
    width: w * scale,
    height: h * scale,
  })

  return (
    <div className="greenhouse">
      <div
        ref={stageRef}
        className="greenhouse-stage"
        style={{
          '--scale': scale,
          width: stageWidth,
          height: stageHeight,
          // 12px의 배수에서만 글꼴의 픽셀이 또렷하다. 대장간·거처와 같은 크기다.
          fontSize: 12 * Math.max(2, Math.floor(scale / 2)),
          backgroundSize: `${PICTURE.width * scale}px ${PICTURE.height * scale}px`,
          backgroundPosition: `${left - PICTURE.marginLeft * scale}px ${top - PICTURE.marginTop * scale}px`,
        }}
      >
        <div className="greenhouse-room" style={{ left, top }}>
          {/* 먼지 빛줄기는 방 그림 바로 위, 밭·카드·캐릭터보다 아래. 맨 먼저 나와야 그것들 뒤에 깔린다. */}
          <LoopEffects effects={GREENHOUSE_EFFECTS} folder="greenhouse" left={0} top={0} scale={scale} />
          {/* 25칸은 서버가 항상 25행으로 보내준다. 빈 칸도 행으로 오기 때문에
              화면은 이 배열만 훑으면 격자가 다 채워진다. */}
          {player.plots.map((plot, i) => {
            const [x, y] = plotCell(i)

            // 빈 칸은 심고, 찬 칸은 거둔다. 두 갈래가 다른 요청을 보내므로
            // button도 따로 그린다.
            if (plot.cropTemplateId === null) {
              return (
                <button
                  key={plot.plotNumber}
                  type="button"
                  className="greenhouse-plot greenhouse-plot-empty"
                  style={place(x, y, 27, 16)}
                  // 씨앗을 안 고르면 심을 수 없다. 서버도 막지만 이쪽은 편의다 —
                  // 누를 수 있게 해놓고 거절하는 것보다 못 누르게 하는 편이 낫다.
                  disabled={selectedCropId === null}
                  onClick={() => handlePlant(plot.plotNumber)}
                  aria-label={t('Plant')}
                />
              )
            }

            const crop = cropOf(plot.cropTemplateId)
            const cropName = stackOf(crop.cropStackTemplateId).name
            const remaining = (new Date(plot.readyAt).getTime() - now) / 1000
            const stage = cropStage(plot.readyAt, crop.growthSeconds, now)

            // 안 자란 칸도 누를 수 있게 둔다. 씨앗 0개를 disabled로 막은 것과
            // 반대 선택인데, 여기서는 서버의 not_ready 거절이 화면에서 확인되는
            // 값어치가 더 크다고 봤다 (2026-09-07).
            //
            // 다 자란 칸에는 글자 대신 반짝이를 단다(J 결정 2026-12-02). 예전엔 "Ready"와 초록 테두리였다.
            return (
              <button
                key={plot.plotNumber}
                type="button"
                className="greenhouse-plot"
                style={place(x, y, 27, 16)}
                onClick={() => handleHarvest(plot.plotNumber)}
                aria-label={t(cropName)}
              >
                {/* Crops.png는 줄 = 작물, 칸 = 단계. 칸 하나가 흙과 같은 27×16이라 어긋남 없이 그대로 덮는다.
                    심기 띠가 도는 동안은 숨긴다 — 띠가 말뚝이 솟는 장면이라 단계 0 그림과 겹치면 안 된다. 띠의
                    마지막 칸이 단계 0과 같아서, 띠가 끝나고 다시 보여도 튀지 않는다. */}
                {plotEffects[plot.plotNumber]?.kind !== 'plant' && (
                  <span
                    className="greenhouse-crop"
                    style={{
                      ...place(0, 0, 27, 16),
                      backgroundPosition: `${-27 * stage * scale}px ${-16 * CROP_ROWS.indexOf(cropName) * scale}px`,
                    }}
                  />
                )}
                {stage === 3 ? (
                  <span className="greenhouse-sparkle" style={place(20, -1, 7, 7)} />
                ) : (
                  <span className="greenhouse-time" style={place(2, 7, 23, 9)}>
                    {formatTime(remaining)}
                  </span>
                )}
              </button>
            )
          })}

          {/* 심기·거두기 띠. 25칸 다음에 그려야 띠가 옆·위 칸으로 삐져나간 부분까지 작물 위에 온다. 명판보다는 앞이다.

              key가 칸 번호 + kind라서 같은 칸에서도 사건마다 새 요소가 된다. 같은 사건이 한 칸에 잇달아 올 수는
              없다 — 거둔 칸은 다시 심어야 하고, 심은 칸은 자라야 거둔다. 그래서 대장간의 count 같은 숫자가 필요 없다.

              Object.entries의 열쇠는 언제나 문자열이라 칸 번호를 Number로 되돌린다. */}
          {Object.entries(plotEffects).map(([key, effect]) => {
            const plotNumber = Number(key)
            const [x, y] = plotCell(player.plots.findIndex((p) => p.plotNumber === plotNumber))
            const box = PLOT_EFFECT_BOX[effect.kind]
            return (
              <span
                key={`${plotNumber}-${effect.kind}`}
                className={`greenhouse-${effect.kind}`}
                style={{
                  ...place(x + box.dx, y + box.dy, box.width, box.height),
                  backgroundPositionY: `${-box.height * CROP_ROWS.indexOf(effect.cropName) * scale}px`,
                }}
                onAnimationEnd={() => clearPlotEffect(plotNumber)}
              />
            )
          })}

          {/* 별과 ×n은 띠 뒤에 그린다. 칸 안에 두었을 때는 수확 띠에 가려졌다. */}
          {jackpot && (
            <span
              key={`burst-${jackpot.at}`}
              className="greenhouse-burst"
              style={place(...plotCell(player.plots.findIndex((p) => p.plotNumber === jackpot.plotNumber)), 27, 16)}
            >
              <Stars count={starCount} at={jackpot.at} />
            </span>
          )}
          {Object.entries(seedPops).map(([key, pop]) => {
            const plotNumber = Number(key)
            const [x, y] = plotCell(player.plots.findIndex((p) => p.plotNumber === plotNumber))
            return (
              <span
                key={`pop-${plotNumber}-${pop.at}`}
                className={`greenhouse-pop greenhouse-pop-${pop.seeds}`}
                style={place(x - 6, y - 4, 39, 14)}
                onAnimationEnd={() => clearSeedPop(plotNumber)}
              >
                ×{pop.seeds}
              </span>
            )
          })}

          {/* 확률표. 숫자는 서버가 굴리는 주사위에서 계산해 보낸 것이다. */}
          <dl className="greenhouse-odds" style={place(263, 44, 46, 62)}>
            <dt>{t('Seeds')}</dt>
            {templates.seedOdds.map((odd) => (
              <dd key={odd.seeds} className={odd.seeds >= 3 ? 'greenhouse-odds-rare' : undefined}>
                <span>×{odd.seeds}</span>
                <span>{odd.percent}%</span>
              </dd>
            ))}
          </dl>

          <div className="avatar" data-facing="right" style={place(84, 100, 16, 20)} />

          {/* 거둔 결과와 거절. 알릴 것이 없으면 명판도 없다. */}
          {message && (
            <div className="greenhouse-plate" style={place(105, 133, 149, 22)}>
              {/* 3개 이상이면 잭팟이다. 확률은 8%(3개) + 2%(4개) = 10%라 밭 한 바퀴에
                  평균 두세 번 나온다. 4개는 두 주사위가 다 터진 경우라 더 크게 알린다.

                  key가 harvestCount라 거둘 때마다 새 요소가 되고, 그래서 잭팟이 연달아
                  나와도 매번 처음부터 터진다. 밭 25칸의 key={plot.plotNumber}와 정확히
                  반대 방향의 쓰임이다 — 거기서는 "같은 칸이니 재사용해"였고, 여기서는
                  "다른 것이니 새로 만들어"다. */}
              <p
                key={harvestCount}
                className={`greenhouse-plate-line${message.seeds >= 3 ? ' greenhouse-jackpot' : ''}${
                  message.seeds >= 4 ? ' greenhouse-jackpot-big' : ''
                }`}
                // 아이콘이 들어가는 줄은 16줄 높이, 글자만 있는 줄은 10줄이다(REPORT의 PLATE_LINE·PLATE_TEXT).
                style={message.crop ? place(5, 4, 138, 16) : place(5, 7, 138, 10)}
                role="status"
              >
                {/* 수확 성공에만 조각이 들어 있다. 거절과 요청 실패는 text 하나뿐이다.
                    아이콘과 숫자를 한 묶음(span)으로 싸는 이유는 묶음 사이만 띄우기 위해서다 —
                    공백 문자로 띄우면 글꼴 크기만큼만 벌어져서 큰 아이콘 옆에서는 붙어 보였다. */}
                {message.crop ? (
                  <>
                    <span className="greenhouse-plate-part">
                      <ItemIcon of={message.crop.name} style={place(0, 0, 16, 16)} />×{message.crop.amount}
                    </span>
                    <span className="greenhouse-plate-part">
                      <span className="greenhouse-coin" style={place(0, 0, 9, 9)} />+{message.gold}
                    </span>
                    <span className="greenhouse-plate-part">
                      <ItemIcon of={message.seed.name} style={place(0, 0, 16, 16)} />×{message.seeds}
                    </span>
                  </>
                ) : (
                  message.text
                )}
              </p>
            </div>
          )}

          {templates.crops.map((crop, i) => {
            const [x, y] = cardCell(i)
            const seed = stackOf(crop.seedStackTemplateId)

            // 카드에 적는 이름은 씨앗이 아니라 작물이다. "Seed"는 봉지 모양 아이콘이 이미 말한다.
            //
            // 문자열에서 잘라내지 않는다. 그러면 이름에 "Seed"가 들어있다는
            // 가정에 기대게 되고, 규칙이 바뀌는 날 조용히 깨진다. 아래 값은
            // 밭 칸이 작물 이름을 꺼낼 때 쓰는 것과 같은 필드다.
            const cropStack = stackOf(crop.cropStackTemplateId)

            const held = heldOf(crop.seedStackTemplateId)
            const selected = crop.cropTemplateId === selectedCropId

            return (
              <button
                key={crop.cropTemplateId}
                type="button"
                // Cards.png는 보통 / 고름 / 0개 세 장이 위아래로 쌓여 있다.
                className={`greenhouse-card${selected ? ' greenhouse-card-on' : ''}`}
                style={place(x, y, 68, 33)}
                // 0개인 씨앗은 고를 수 없다. 서버가 409로 막는 것과 같은 규칙을
                // 화면에서 한 번 더 세우는 것인데, 중복이 아니라 다른 일이다 —
                // 서버는 규칙을 지키고 이쪽은 헛걸음을 줄인다.
                disabled={held === 0}
                onClick={() => setSelectedCropId(crop.cropTemplateId)}
                {...bind({ stack: seed.name })}
              >
                {/* 아이콘은 씨앗 쪽 그대로다. 봉지 그림이 "이건 심는 것"을
                    말하는 자리라, 글자에서 뺀 정보를 여기가 대신 든다. */}
                <ItemIcon of={seed.name} className={held === 0 ? 'greenhouse-dim' : undefined} style={place(4, 13, 16, 16)} />
                <span className="greenhouse-card-name" style={place(5, 4, 58, 9)}>{t(cropStack.name)}</span>
                <span className="greenhouse-card-count" style={place(36, 19, 27, 9)}>×{held}</span>
              </button>
            )
          })}

          <button type="button" className="greenhouse-leave" style={place(301, 13, 40, 18)} onClick={onLeave}>
            {t('Leave')}
          </button>

          <h1 className="greenhouse-sign" style={place(22, 16, 64, 9)}>{t('Greenhouse')}</h1>
          {/* 골드는 재료가 아니라 player의 컬럼 하나다. 동전 그림은 방에 구워져 있고 숫자만 얹는다. */}
          <span className="greenhouse-sign" style={place(245, 16, 25, 9)}>{player.gold}</span>
        </div>

        {hover && <Tooltip {...stackTooltip(hover.what.stack, player, templates)} at={hover.rect} />}

        {/* 방(.greenhouse-room) 밖에 둔다 — 번쩍임과 배너는 그림 영역이 아니라 화면 전체의 가운데에 온다. */}
        {jackpot && (
          <div
            key={jackpot.at}
            className={`greenhouse-celebration greenhouse-celebration-${jackpot.seeds}`}
            // 자식의 animationend도 여기로 올라오므로 자기 것만 받는다.
            onAnimationEnd={(e) => e.target === e.currentTarget && setJackpot(null)}
          >
            <span className="greenhouse-flash" />
            <p className="greenhouse-banner">
              {t('Jackpot')} ×{jackpot.seeds}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default Greenhouse
