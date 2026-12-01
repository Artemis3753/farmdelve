// 칸에서 칸으로 미끄러지는 움직임의 계산. 규칙서는 0.4초에 한 칸씩 건너뛰고, 화면은 그 사이를 매 프레임
// 나눠서 그린다(보간). 규칙은 그대로라 판정은 걸음을 시작한 순간 이미 새 칸에서 일어난다.
//
// canvas도 React도 모르는 순수 함수다. 매 프레임 쓰는 곳은 SpriteLayer·EffectLayer·useMotions다.

import { MOVE_TICKS, TICKS_PER_SECOND } from './combat/rules.js'
import { bodyOffset, FRAME_SIZE } from './sprites.js'

// 한 칸을 미끄러지는 시간. 걸음 간격(0.4초)보다 조금 길다 — 똑같으면 틱이 몇 밀리초 늦을 때마다 다 와서
// 잠깐 멈췄다 가고, 계속 걷는 동안 그게 떨림으로 보인다. 다음 걸음은 지금 그려진 자리에서 이어진다.
export const SLIDE_MS = (MOVE_TICKS / TICKS_PER_SECOND) * 1000 + 30

// 겹친 몸이 옆으로 비켜 서는 시간. 걸음이 아니라서 빨리 끝낸다.
const OFFSET_MS = 150

// 주인공과 같은 칸에 선 몬스터를 내리는 길이(아트 픽셀). 그대로 겹치면 몬스터가 주인공 얼굴을 덮는다.
const SHARED_DROP = 5

// 움직임 하나: from에서 to까지 start부터 duration 동안. 가만히 있는 것은 from과 to가 같은 움직임이다.
function still(point) {
  return { from: point, to: point, start: 0, duration: 0 }
}

// 지금 시각의 자리. rAF가 주는 now는 프레임이 시작된 시각이라 start보다 조금 이를 수 있어서 0 아래를 자른다.
export function slideAt({ from, to, start, duration }, now) {
  const t = duration === 0 ? 1 : Math.min(1, Math.max(0, (now - start) / duration))
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }
}

// 목적지를 바꾼다. 이전 목적지가 아니라 "지금 그려진 자리"에서 출발해서, 도중에 바뀌어도 튀지 않는다.
// 목적지가 그대로면 받은 움직임을 그대로 돌려준다 — 새로 만들면 틱마다 처음부터 다시 미끄러진다.
export function retarget(slide, to, now, duration) {
  if (slide.to.x === to.x && slide.to.y === to.y) return slide
  return { from: slideAt(slide, now), to, start: now, duration }
}

// 몸 하나의 움직임을 새 상태에 맞춘다. motion이 없으면(처음 보는 몸) 제자리에서 시작한다.
//   tile   칸의 자리(px). 걸을 때 바뀐다.
//   offset 칸 안에서 비켜 선 만큼(px). 겹친 수가 바뀔 때 바뀐다. 걸음과 시간이 달라서 따로 둔다.
//   x, y   지금 서 있는 칸(규칙의 자리). movedAt은 마지막으로 칸을 옮긴 시각이다.
function follow(motion, body, offset, step, now) {
  const tile = { x: body.x * step, y: body.y * step }
  if (!motion) return { x: body.x, y: body.y, tile: still(tile), offset: still(offset), movedAt: -Infinity }

  const moved = motion.x !== body.x || motion.y !== body.y
  return {
    x: body.x,
    y: body.y,
    tile: retarget(motion.tile, tile, now, SLIDE_MS),
    offset: retarget(motion.offset, offset, now, OFFSET_MS),
    movedAt: moved ? now : motion.movedAt,
  }
}

// 모든 몸의 움직임을 새 상태에 맞춘 표('player' 또는 몬스터 id → motion). 죽어서 사라진 몬스터의 줄도
// 남긴다 — 터짐과 마지막 피해 숫자를 그릴 자리가 필요하다. 많아야 22줄이라 쌓여도 문제없다.
// step은 칸 한 변(화면 px)이다.
export function followAll(motions, player, monsters, step, now) {
  const scale = step / FRAME_SIZE
  const next = new Map(motions)
  next.set('player', follow(motions.get('player'), player, { x: 0, y: 0 }, step, now))
  for (const m of monsters) {
    const mates = monsters.filter((other) => other.x === m.x && other.y === m.y)
    const withPlayer = m.x === player.x && m.y === player.y
    const offset = {
      x: bodyOffset(mates.indexOf(m), mates.length, scale),
      // 보스는 3×3칸에 서서 내려 세울 필요가 없다. 내리면 보이는 몸이 판정과 어긋난다.
      y: withPlayer && !m.reach ? SHARED_DROP * scale : 0,
    }
    next.set(m.id, follow(motions.get(m.id), m, offset, step, now))
  }
  return next
}

// 소수 px를 실제 화소에 맞춘다(레티나는 0.5px 단위). 화소 중간에 걸리면 픽셀 그림의 가장자리가 흐려진다.
//
// 몸·막대·격자가 저마다 다른 식을 반올림하면 서로 1px씩 어긋나 떨린다. 그래서 "몸의 자리"와 "카메라"를
// 각각 한 번만 반올림하고, 화면 위치는 언제나 그 둘의 차로 구한다.
export function snap(value, dpr) {
  return Math.round(value * dpr) / dpr
}

// 화면 왼쪽 끝이 복도의 몇 px인가. 주인공의 그려진 자리를 따라가므로 주인공은 늘 화면의 같은 곳에 있다.
// heroLeft는 화면에서 주인공 칸의 왼쪽 끝(px)이다. 칸 수가 아니라 px인 것은 창 폭이 칸의 배수가 아니라서다.
export function cameraLeft(motions, heroLeft, now, dpr) {
  return snap(slideAt(motions.get('player').tile, now).x, dpr) - heroLeft
}
