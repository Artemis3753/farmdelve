// 맞은 몬스터의 몸이 주인공에게서 멀어지는 쪽으로 살짝 밀렸다가 돌아오는 움직임(그리기 전용).
// 돌진(lungeOffset)이 "때리는 쪽"의 몸짓이라면 이쪽은 "맞는 쪽"의 몸짓이다. 규칙의 자리는 그대로이고
// 그림만 움직이므로 클릭 영역(MonsterStack)과 판정은 건드리지 않는다.

import { directionToward } from './sprites.js'

// 전체 길이(밀리초). 번쩍임(120ms)보다 조금 길어서, 하얗게 번쩍인 뒤에 몸이 마저 돌아오는 것이 보인다.
// 더 길면 GCD 1초 안에서 평타를 연타할 때 다음 타격과 겹쳐 항상 밀려 있는 것처럼 보인다.
export const KNOCK_MS = 140
// 가장 멀리 밀렸을 때의 거리(아트 픽셀). 한두 칸이면 맞았는지 모르고 다섯 칸이 넘으면 몸이 칸을 벗어난다.
const KNOCK_DISTANCE = 2
// 치명타의 배율. 숫자만 커지고 몸이 그대로면 "세게 쳤다"가 안 읽힌다.
const KNOCK_HEAVY = 1.75
// 가장 멀리 밀리는 시점(전체 길이의 비율). 맞는 순간 확 밀려야 타격감이 있어서 앞쪽에 둔다.
const KNOCK_PEAK = 0.4

// 맞은 몸이 밀릴 방향: 주인공에게서 멀어지는 쪽. 같은 칸이면 가리킬 쪽이 없어서 주인공이 보던 쪽으로 민다 —
// 몬스터가 주인공 앞에 있었을 테니 어긋날 일이 적다.
export function knockDirection(player, monster) {
  return directionToward(player, monster) ?? player.facing
}

// 밀린 몸의 이동량(화면 px). scale은 아트 픽셀 하나가 화면에서 몇 px인가다. 처음엔 빠르게 나가고(ease-out)
// 돌아올 때는 부드럽게 닿는다(cos). 정수로 맞추는 것은 소수 픽셀에 걸려 그림이 흐려지지 않게 하려는 것이다.
export function knockbackOffset(direction, elapsed, scale, heavy = false) {
  if (elapsed < 0 || elapsed >= KNOCK_MS) return { dx: 0, dy: 0 }
  const t = elapsed / KNOCK_MS
  const reach = t < KNOCK_PEAK
    ? 1 - (1 - t / KNOCK_PEAK) ** 2
    : 0.5 * (1 + Math.cos(Math.PI * ((t - KNOCK_PEAK) / (1 - KNOCK_PEAK))))
  const amount = Math.round(reach * KNOCK_DISTANCE * (heavy ? KNOCK_HEAVY : 1) * scale)
  if (direction === 'left') return { dx: -amount, dy: 0 }
  if (direction === 'right') return { dx: amount, dy: 0 }
  if (direction === 'up') return { dx: 0, dy: -amount }
  return { dx: 0, dy: amount }
}
