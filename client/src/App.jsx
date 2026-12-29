import { useEffect, useRef, useState } from 'react'
import { playMusic, playSound } from './audio.js'
import { dungeonMusic } from './hall.js'
import './game.css'
import DoorIris, { IRIS_CLOSE_MS, IRIS_OPEN_MS } from './components/DoorIris.jsx'
import MainScreen from './screens/MainScreen.jsx'
import Smithy from './screens/Smithy.jsx'
import Shelter from './screens/Shelter.jsx'
import Greenhouse from './screens/Greenhouse.jsx'
import Dungeon from './screens/Dungeon.jsx'
import DungeonHall from './screens/DungeonHall.jsx'
import { applyFood, gearStats, talentKeys } from './stats.js'
import { mergeStack } from './stacks.js'
import { t } from './i18n.js'

// 내 플레이어 상태를 받는다. 처음 온 방문자이거나 쿠키가 만료됐으면(서버가 30일
// 안 온 게스트를 지운 경우) 서버가 401 guest_not_found로 답한다. 그때 게스트를 하나
// 만들고 한 번만 다시 묻는다(2026-11-23).
//
// 쿠키를 코드에서 다루는 줄이 없다. 서버가 POST 응답에 Set-Cookie를 실으면 브라우저가
// 저장하고, 같은 사이트로 가는 다음 fetch부터 알아서 붙인다. httpOnly라 여기서 읽을
// 수도 없다 — 읽을 수 없어야 안전하다는 게 그 쿠키를 고른 이유다.
//
// res.ok를 보는 이유: 예전에는 바로 res.json()을 해서, 서버가 500을 보내면 에러 객체
// { reason }이 플레이어 상태인 척 화면으로 들어갔다. 이제 실패는 화면의 error로 간다.
async function fetchPlayer() {
  let res = await fetch('/api/player')

  if (res.status === 401) {
    const created = await fetch('/api/guest', { method: 'POST' })

    // 429는 같은 네트워크(같은 공인 IP)에서 한 시간에 게스트를 5명 넘게 만든 경우다.
    if (created.status === 429) {
      throw new Error('too many new players from this network, try again later')
    }
    if (!created.ok) throw new Error(`could not create a player (${created.status})`)

    res = await fetch('/api/player')

    // 방금 만든 게스트로도 401이면 쿠키가 저장되지 않은 것이다 — 브라우저가 쿠키를
    // 막아 둔 경우. 여기서 다시 만들러 가지 않는다. 서버는 차단을 모른 채 매번 게스트를
    // 만들므로, 반복하면 주인 없는 게스트만 쌓이다 속도 제한에 걸린다.
    if (res.status === 401) {
      throw new Error('cookies seem to be blocked — enable them for this site to play')
    }
  }

  if (!res.ok) throw new Error(`could not load the player (${res.status})`)
  return res.json()
}

function App() {
  // 정적 정의(이름·아이콘·비용표)와 내 상태(장비·재료)를 따로 들고 있는다.
  // 서버에서 두 엔드포인트로 나눠 받은 경계를 화면에서도 그대로 유지한다.
  const [templates, setTemplates] = useState(null)
  const [player, setPlayer] = useState(null)
  const [error, setError] = useState(null)

  // 지금 어느 화면인가. 라우터를 쓰지 않는 이유는 주소로 공유할 화면도 아니고
  // 브라우저 뒤로가기가 오히려 어색해서다 — 필요한 건 이름 하나뿐이다.
  //
  // 'main'은 문 넷의 id('greenhouse' / 'dungeon' / 'smithy' / 'shelter')와 겹치지 않는 이름이다. 앱을 열면
  // 여기서 시작한다. 'hall'은 던전 문과 복도 사이의 단수 방이다.
  const [screen, setScreen] = useState('main')

  // 지금 도는 던전 런. enter 응답 그대로({ runId, tier, startTime, timeLimitSeconds })이고,
  // 복도의 카운트다운이 끝나 서버가 런을 열어 줄 때까지 null이다.
  const [run, setRun] = useState(null)

  // 들어가기로 한 단수. 단수 방으로 물러났을 때 그 문 앞에 세우는 데도 쓴다. 홈에서 새로 들어오면 null이다.
  const [tier, setTier] = useState(null)

  // 이번 입장에서 몇 번째 도전인가. 0은 울타리 뒤에서 기다렸다 시작하고, 다시 하기는 바로 시작한다.
  const [attempt, setAttempt] = useState(0)

  // 연습장(허수아비 방)에 들어갔다 나온 참인가. 단수 방이 연습장 문 앞에 세우는 데 쓴다.
  const [fromTraining, setFromTraining] = useState(false)

  // 마지막으로 들어간 문. 돌아왔을 때 그 문 앞에 세운다.
  const [lastDoor, setLastDoor] = useState(null)

  // 런을 열지 못한 이유(서버의 reason이나 네트워크 에러). 단수 방에 한 줄로 보여 준다.
  const [enterError, setEnterError] = useState(null)
  // 이번 런에 먹은 음식의 stackTemplateId. 안 먹었으면 null. 다음 시작 창이 이 값을 미리 골라 둔다.
  const [foodId, setFoodId] = useState(null)

  // 화면 전환 효과의 단계(null / 'closing' / 'opening'). DoorIris가 이것만 보고 그린다.
  const [iris, setIris] = useState(null)

  // 전환이 도는 중인가. state가 아니라 ref인 이유: 같은 순간에 go가 두 번 불리면 두 번째 호출은 아직 다시
  // 그려지기 전이라 state로는 '도는 중'을 볼 수 없다. ref는 바꾸는 즉시 읽힌다.
  const turning = useRef(false)

  // 던전에 들어갈 때마다 하나씩 올라가는 번호표. 입장 요청을 보낸 때의 번호를 기억해 두고, 응답이 왔을 때
  // 번호가 달라졌으면 그 응답은 지난 판의 것이다. state가 아니라 ref인 이유는 turning과 같다 — 응답이 오는
  // 시점의 현재 값을 바로 읽어야 하고, 이 값이 바뀐다고 화면을 다시 그릴 필요는 없다.
  const dungeonVisit = useRef(0)

  // 개발 모드(vite)에서는 main.jsx의 StrictMode가 이 effect를 일부러 두 번 실행한다.
  // 쿠키 없이 처음 열면 fetchPlayer 두 개가 동시에 401을 받고 게스트를 둘 만든다 —
  // 서버는 동시 요청을 구분하지 못한다. 쿠키는 나중 것이 남고, 앞 게스트는 주인 없이
  // 30일 정리를 기다린다. 배포 빌드는 한 번만 실행하므로 생기지 않는다. 개발에서만
  // 생기는 고아 하나를 막으려고 구조를 바꾸지 않기로 했다(2026-11-23).
  useEffect(() => {
    Promise.all([
      fetch('/api/templates').then((res) => res.json()),
      fetchPlayer(),
    ])
      .then(([templateData, playerData]) => {
        setTemplates(templateData)
        setPlayer(playerData)
      })
      .catch((err) => setError(err.message))
  }, [])

  // 화면마다 음악이 다르다. 음악은 "지금 이 화면이기 때문에" 나는 것이라 문을 여는 자리마다 적지 않고 여기서
  // 한 번만 맞춘다. 던전 안에서 런이 끝나고 다시 시작하는 것은 화면이 그대로라 던전이 맞춘다(Dungeon.jsx).
  // 던전만 단수에 따라 곡이 다르다.
  useEffect(() => {
    playMusic(screen === 'dungeon' ? dungeonMusic(tier) : screen)
  }, [screen, tier])

  if (error) return <div className="screen"><p>{t('Could not load: {error}', { error })}</p></div>
  if (!templates || !player) return <div className="screen"><p>{t('Loading...')}</p></div>

  // 화면을 바꾸는 유일한 길. 구멍이 닫힌 뒤에 화면을 바꾸고, 새 화면에서 다시 연다.
  //
  // 이미 도는 중이면 무시한다 — 닫히는 사이에 다른 화면을 또 고르면 두 전환이 겹쳐 엉뚱한 화면에 멈춘다.
  //
  // setTimeout을 정리하지 않는 이유: App은 페이지가 살아 있는 동안 내려가지 않으므로, 타이머가 사라진
  // 컴포넌트를 건드릴 일이 없다.
  function go(next) {
    if (turning.current) return

    turning.current = true
    setIris('closing')

    setTimeout(() => {
      setScreen(next)
      setIris('opening')

      setTimeout(() => {
        setIris(null)
        turning.current = false
      }, IRIS_OPEN_MS)
    }, IRIS_CLOSE_MS)
  }

  const goHome = () => go('main')

  // 지금 장비에 고른 음식을 얹은 능력치. 던전만 쓴다 — 연습장과 단수 방의 툴팁은 음식 없이 본다.
  const runStats = () => applyFood(gearStats(player, templates), templates.foods.find((f) => f.stackTemplateId === foodId))

  // 서버에 새 런을 연다. 카운트다운이 끝났을 때와 다시 하기를 눌렀을 때 쓴다. 성공하면 enter 응답, 실패하면 null.
  //
  // 실패하면 어느 쪽이든 단수 방으로 돌아가 이유를 보여 준다. runId 없이 싸우면 클리어해도 서버에 알릴 수 없기
  // 때문이다.
  async function openRun(chosenFoodId) {
    setEnterError(null)

    // 응답이 오기 전에 다른 판에 들어갔으면 이 응답은 낡았다. 응답이 몇 초 늦을 수 있어서 생긴다.
    const visit = dungeonVisit.current
    const isStale = () => visit !== dungeonVisit.current

    try {
      const res = await fetch('/api/dungeon/enter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, foodId: chosenFoodId }),
      })
      const data = await res.json()
      if (res.ok) {
        // 서버가 음식을 뺐으면 가방 숫자를 맞춘다. 안 썼으면 빈 배열이라 그대로다. 낡은 응답이어도 이미 뺀
        // 음식은 되돌릴 수 없으므로 가방은 맞춘다.
        setPlayer((prev) => ({ ...prev, stacks: data.stacks.reduce(mergeStack, prev.stacks) }))
        // 낡은 응답의 런은 쓰지 않는다. 쓰면 지금 판이 지난 판의 런으로 바뀌어 기록과 보상이 엉뚱한 단에 적힌다.
        return isStale() ? null : data
      }
      if (isStale()) return null
      setEnterError(t('Rejected: {reason}', { reason: data.reason }))
    } catch (err) {
      if (isStale()) return null
      setEnterError(t('Request failed: {message}', { message: err.message }))
    }

    playSound('reject')
    go('hall')
    return null
  }

  // 카운트다운이 끝났다. 복도 화면은 그대로 두고 런만 끼운다(서 있던 자리가 지켜진다).
  async function handleStartRun() {
    const data = await openRun(foodId)
    if (data) setRun(data)
    return data !== null
  }

  // 결과창의 Try again과 Run again. run과 attempt는 반드시 한 번에 바꾼다 — 새 run이 깬 판의 화면에 먼저 끼워지면 그
  // 화면이 "깬 판"이라 새 런의 클리어를 서버에 알려 버린다.
  async function handleRetry(nextFoodId) {
    const data = await openRun(nextFoodId)
    if (!data) return
    // 음식도 run·attempt와 같이 바꾼다. 새 판은 뜰 때 능력치를 한 번 읽는다.
    setFoodId(nextFoodId)
    setRun(data)
    setAttempt((n) => n + 1)
  }

  // Esc 창의 Try again. 하던 런을 버리고 울타리 뒤에서 카운트다운부터 다시 한다. 서버의 런은 여기서 닫지 않는다 —
  // 카운트다운이 끝나 새 런을 열 때 서버가 열려 있던 런을 failed로 닫는다.
  function handleRestart(nextFoodId) {
    setFoodId(nextFoodId)
    setRun(null)
    setAttempt((n) => n + 1)
  }

  // 지금 화면 하나를 고른다. 화면마다 return하던 것을 함수 안으로 옮긴 이유는 DoorIris 때문이다 — 화면이
  // 바뀌는 순간에도 같은 자리에 남아 있어야 해서, 화면 분기 바깥(아래 return)에 함께 그린다.
  function renderScreen() {
    if (screen === 'smithy') {
      return (
        <Smithy
          templates={templates}
          player={player}
          // setPlayer를 그대로 넘긴다. 대장간은 "player가 이렇게 바뀐다"만 말하고,
          // 그 상태를 어디에 보관하는지는 계속 App의 일로 남는다.
          onPlayerChange={setPlayer}
          onLeave={goHome}
        />
      )
    }

    if (screen === 'shelter') {
      return (
        <Shelter
          templates={templates}
          player={player}
          onPlayerChange={setPlayer}
          onLeave={goHome}
        />
      )
    }

    if (screen === 'greenhouse') {
      return (
        <Greenhouse
          templates={templates}
          player={player}
          onPlayerChange={setPlayer}
          onLeave={goHome}
        />
      )
    }

    if (screen === 'training') {
      return (
        <Dungeon
          training
          templates={templates}
          stats={gearStats(player, templates)}
          talents={talentKeys(player, templates)}
          attempt={0}
          onBack={() => go('hall')}
        />
      )
    }

    if (screen === 'hall') {
      return (
        <DungeonHall
          templates={templates}
          profile={player}
          onPlayerChange={setPlayer}
          openTiers={player.openTiers}
          attackPower={gearStats(player, templates).attackPower}
          talents={talentKeys(player, templates)}
          fromTier={tier}
          fromTraining={fromTraining}
          error={enterError}
          onTrain={() => {
            setEnterError(null)
            setFromTraining(true)
            playSound('door')
            go('training')
          }}
          heldStacks={player.stacks}
          lastFoodId={foodId}
          onStart={(chosen, chosenFoodId) => {
            setFoodId(chosenFoodId)
            setFromTraining(false)
            setEnterError(null)
            setTier(chosen)
            setRun(null)
            setAttempt(0)
            dungeonVisit.current += 1
            playSound('door')
            go('dungeon')
          }}
          onLeave={() => {
            playSound('door')
            goHome()
          }}
        />
      )
    }

    // 클리어 보상(골드·Seed Crest)이 플레이어 상태를 바꾸므로 던전도 onPlayerChange를 받는다.
    if (screen === 'dungeon') {
      return (
        <Dungeon
          templates={templates}
          run={run}
          tier={templates.tiers.find((t) => t.tier === tier)}
          stats={runStats()}
          talents={talentKeys(player, templates)}
          foodId={foodId}
          heldStacks={player.stacks}
          attempt={attempt}
          nickname={player.nickname}
          onPlayerChange={setPlayer}
          onStart={handleStartRun}
          onBack={() => go('hall')}
          onLeave={goHome}
          onRetry={handleRetry}
          onRestart={handleRestart}
        />
      )
    }

    // MainScreen은 밟은 문의 id를 그대로 넘겨준다. 그 id가 곧 화면 이름이고, 던전만 단수 방을 먼저 거친다.
    return (
      <MainScreen
        lastDoor={lastDoor}
        onEnter={(id) => {
          setLastDoor(id)
          playSound('door')
          if (id !== 'dungeon') {
            go(id)
            return
          }
          setEnterError(null)
          setTier(null)
          setFromTraining(false)
          go('hall')
        }}
      />
    )
  }

  return (
    <>
      {renderScreen()}
      <DoorIris phase={iris} />
    </>
  )
}

export default App
