// 마을에 같이 있는 사람들. 서버와의 약속은 server/presence.ts 맨 위에 있다.
//
// 마을 화면이 떠 있는 동안만 연결한다. 문으로 들어가면 화면이 사라지면서 끊기고, 남들에게는
// 문으로 들어가 사라진 것으로 보인다.
import { useEffect, useRef, useState } from 'react'
import { STEP_MS } from './useWalk.js'

// server/presence.ts의 REPLACED_CODE와 같아야 한다.
const REPLACED_CODE = 4000

// 끊기면 1초 뒤에 다시 접속하고, 계속 실패하면 간격을 두 배씩 늘린다. 서버가 내려간 동안
// 1초마다 두드리지 않게 하려는 것이다.
const RETRY_FIRST_MS = 1000
const RETRY_MAX_MS = 30_000

// 남의 걷기 모션을 멈추기까지 기다리는 시간. 다음 걸음 소식이 STEP_MS 뒤에 오는데, 네트워크가
// 조금 늦어도 모션이 끊기지 않게 한 걸음보다 길게 잡는다.
const STILL_AFTER_MS = STEP_MS * 1.5

// 서버 메시지 하나를 받아 새 명단을 만든다. 'stopped'만은 서버가 아니라 이 파일의 타이머가 보낸다.
export function applyPresence(others, message) {
  switch (message.type) {
    case 'welcome':
      return message.players.map((player) => ({ ...player, walking: false }))
    case 'joined':
      return [
        ...others.filter((other) => other.id !== message.player.id),
        { ...message.player, walking: false },
      ]
    case 'moved':
      return others.map((other) => {
        if (other.id !== message.id) return other
        // 벽을 향해 방향만 바꾼 것은 걷기가 아니다.
        const walking = other.x !== message.x || other.y !== message.y
        return { ...other, x: message.x, y: message.y, facing: message.facing, walking }
      })
    case 'stopped':
      return others.map((other) => (other.id === message.id ? { ...other, walking: false } : other))
    case 'left':
      return others.filter((other) => other.id !== message.id)
    default:
      return others
  }
}

function say(socket, type, { x, y, facing }) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, x, y, facing }))
}

// player는 내 자리({ x, y, facing }). 바뀔 때마다 서버에 알린다. name은 서버가 알려 준 내 이름이고
// 연결되기 전에는 null이다.
export function usePresence(player) {
  const [others, setOthers] = useState([])
  const [name, setName] = useState(null)
  const socketRef = useRef(null)
  // 연결이 열리는 순간의 자리를 읽는다. 그 사이에 걸었을 수 있다.
  const playerRef = useRef(player)

  useEffect(() => {
    playerRef.current = player
    say(socketRef.current, 'move', player)
  }, [player])

  useEffect(() => {
    let disposed = false
    let retryTimer
    let retryMs = RETRY_FIRST_MS
    const stillTimers = new Map()

    function connect() {
      // 배포는 HTTPS라 wss여야 한다. 주소는 지금 페이지와 같은 곳이라 쿠키가 같이 간다.
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const socket = new WebSocket(`${scheme}://${window.location.host}/api/presence`)
      socketRef.current = socket

      socket.onopen = () => {
        retryMs = RETRY_FIRST_MS
        say(socket, 'enter', playerRef.current)
      }

      socket.onmessage = (event) => {
        const message = JSON.parse(event.data)
        if (message.type === 'welcome') setName(message.name)
        setOthers((prev) => applyPresence(prev, message))

        if (message.type !== 'moved') return
        clearTimeout(stillTimers.get(message.id))
        stillTimers.set(
          message.id,
          setTimeout(() => setOthers((prev) => applyPresence(prev, { type: 'stopped', id: message.id })), STILL_AFTER_MS),
        )
      }

      socket.onclose = (event) => {
        if (disposed) return
        // 끊긴 동안의 명단은 낡은 것이다. 다시 접속하면 welcome이 새로 준다.
        setOthers([])
        // 다른 탭이 자리를 가져갔다. 다시 접속하면 두 탭이 서로를 계속 밀어낸다.
        if (event.code === REPLACED_CODE) return
        retryTimer = setTimeout(connect, retryMs)
        retryMs = Math.min(retryMs * 2, RETRY_MAX_MS)
      }
    }

    // 바로 부르지 않고 한 박자 미룬다. 개발 모드의 StrictMode는 effect를 켜고-끄고-켜는데,
    // 미루면 첫 번째 것은 접속하기 전에 취소된다. 바로 접속하면 서버에 연결이 두 개 도착해서
    // 순서가 뒤집힐 때 진짜 연결이 밀려날 수 있다.
    retryTimer = setTimeout(connect, 0)

    return () => {
      disposed = true
      clearTimeout(retryTimer)
      for (const timer of stillTimers.values()) clearTimeout(timer)
      socketRef.current?.close()
      socketRef.current = null
    }
  }, [])

  return { others, name }
}
