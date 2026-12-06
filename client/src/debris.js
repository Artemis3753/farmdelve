// 몬스터가 죽은 자리에 남는 파편. 터지는 연기(poof)만으로는 몸이 "사라진" 것처럼 보여서, 몸의 색을 띤 조각
// 몇 개를 튀겨 바닥에 잠깐 남긴다. canvas도 React도 모르는 순수 함수가 대부분이라 node에서 바로 시험할 수 있다
// (그리는 drawDebris만 ctx를 받는다). 어느 사건에서 만드는지는 debrisFor, 어디에 그리는지는
// components/EffectLayer.jsx가 정한다.
//
// 좌표는 아트 픽셀이고, 파편의 자리는 "몬스터 발밑"에서 잰 차이다. 배율과 화소 맞춤은 그리는 쪽이 한다.

import { snap } from './motion.js'

// 몬스터 이름(시트) → 파편 색. 시트 PNG에서 많이 쓰인 색을 골랐다. 어두운 윤곽색(#1e1630)은 쥐와 애벌레에만 넣었다 —
// 몸이 밝은 쥐·애벌레는 윤곽 조각이 섞여야 "몸에서 떨어진 것"으로 읽히고, 초록 몸의 슬라임·대나무는 윤곽까지 섞으면
// 어두운 바닥에 묻힌다.
// Dummy는 일부러 없다: 허수아비는 죽지 않는다. 보스도 시트 이름이 이 표에 없어서 파편을 만들지 않는다
// (보스는 따로 느려지는 마무리가 있다).
export const DEBRIS_COLORS = {
  Mouse: ['#dcd3ec', '#ffcd96', '#1e1630'],
  Larva: ['#6aa15f', '#c8c037', '#1e1630'],
  Slime4: ['#cdde4a', '#8cc243', '#6aa15f'],
  Bamboo: ['#8cc243', '#6aa15f', '#cdde4a'],
}

// 한 마리가 남기는 조각 수. 범위기로 여럿이 한꺼번에 죽어도 조각마다 fillRect 한 번이라 그림 비용은 작다.
export const DEBRIS_COUNT = 5

// 날아가는 시간(밀리초)의 범위. 조각마다 조금씩 달라야 한꺼번에 내려앉는 기계적인 모양이 안 된다.
export const FLIGHT_MIN_MS = 280
export const FLIGHT_JITTER_MS = 80
// 바닥에 누워 있다 흐려지기 시작하는 때(시작부터). 가장 늦게 내려앉는 조각(360ms)도 0.64초는 누워 있다.
export const FADE_START_MS = 1000
// 흐려지는 길이. 짧게 끝내서 "치워졌다"기보다 "사라졌다"로 읽히게 한다.
export const FADE_MS = 150
export const DEBRIS_MS = FADE_START_MS + FADE_MS

// 떨어지는 자리까지의 거리(아트 픽셀). 칸이 16이라 이웃 칸을 크게 넘지 않는다.
export const DISTANCE_MIN = 6
export const DISTANCE_RANGE = 8
// 위에서 본 시점이라 세로 거리는 가로보다 짧게 보인다. 같은 거리를 그대로 쓰면 위아래로 너무 멀리 튄다.
export const DEPTH_SQUASH = 0.6
// 몸 한가운데에서 튀어나오므로 발밑(원점)에서 이만큼 높은 데서 시작한다.
export const START_HEIGHT = 5
// 위로 솟는 높이의 범위. 시점이 위에서라 깊이가 없어서, 세로 오프셋을 올렸다 내려서 포물선을 흉내 낸다.
export const HOP_MIN = 4
export const HOP_RANGE = 5
// 조각 한 변(아트 픽셀): 2 또는 3.
export const SIZE_SMALL = 2
export const SIZE_LARGE = 3
// 영웅 반대쪽으로 부채꼴이 퍼지는 각(라디안). 140도쯤이라 한쪽으로 치우치되 한 줄로 서진 않는다.
export const FAN_ANGLE = (Math.PI * 7) / 9

// 몬스터 칸에서 발밑 원점의 자리(아트 픽셀). 연기(poof)가 터지는 자리(skillEffects.js)와 같다.
export const ORIGIN_X = 8
export const ORIGIN_Y = 15

// 같은 (seed, i)는 늘 같은 0~1 값이다. Math.random을 쓰면 같은 사건이 다시 그려질 때 모양이 바뀌고, 시험이 안 된다.
function rand(seed, i) {
  let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

// 조각 count개. away는 "영웅에서 몬스터 쪽" 방향({ x, y }, 길이는 상관없다)이고, 같은 자리라 방향이 없으면 사방으로
// 고르게 퍼진다. 조각마다 부채꼴을 count로 나눈 한 칸씩을 맡아서(그 안에서 흔들린다), 모두 한 점에 겹치지 않는다.
export function makeDebris(seed, count, away) {
  const length = Math.hypot(away.x, away.y)
  const base = Math.atan2(away.y, away.x)
  const fan = length === 0 ? Math.PI * 2 : FAN_ANGLE
  const pieces = []
  for (let i = 0; i < count; i++) {
    const r = (k) => rand(seed, i * 6 + k)
    const slot = (i + r(0)) / count
    const angle = length === 0 ? slot * fan : base + (slot - 0.5) * fan
    const distance = DISTANCE_MIN + r(1) * DISTANCE_RANGE
    pieces.push({
      landX: Math.cos(angle) * distance,
      landY: Math.sin(angle) * distance * DEPTH_SQUASH,
      hop: HOP_MIN + r(2) * HOP_RANGE,
      flight: FLIGHT_MIN_MS + r(3) * FLIGHT_JITTER_MS,
      size: r(4) < 0.5 ? SIZE_SMALL : SIZE_LARGE,
      // 어느 색인가는 0~1 값으로 들고 있다가 그릴 때 색 수로 나눈다(tone이 색 목록 길이를 몰라도 되게).
      tone: r(5),
    })
  }
  return pieces
}

// 조각 하나의 elapsed 밀리초 때 발밑 원점에서의 자리와 투명도. 날아가는 동안은 포물선, 내려앉은 뒤에는 제자리.
export function pieceAt(piece, elapsed) {
  const u = Math.min(1, Math.max(0, elapsed / piece.flight))
  // 높이 = 시작 높이가 땅으로 줄어드는 것 + 포물선(u=0.5에서 hop). 올랐다가 내려와서 u=1에 정확히 0이 된다.
  const height = START_HEIGHT * (1 - u) + piece.hop * 4 * u * (1 - u)
  const alpha = elapsed <= FADE_START_MS ? 1 : Math.max(0, 1 - (elapsed - FADE_START_MS) / FADE_MS)
  return { x: piece.landX * u, y: piece.landY * u - height, alpha }
}

export function toneColor(colors, tone) {
  return colors[Math.min(colors.length - 1, Math.floor(tone * colors.length))]
}

// 사건 하나 → 파편 이펙트 0~1개. 파편이 없는 몸(허수아비·보스·모르는 몸)과 플레이어의 죽음은 빈 배열이다.
// sheet는 죽은 몬스터의 시트 이름이고, 몬스터는 죽는 순간 상태에서 지워져서 EffectLayer가 미리 적어 둔 것을 받는다.
// 이펙트는 몬스터 칸(복도 좌표 x, y)만 들고 있다 — 화면 자리는 그리는 쪽이 그때의 카메라로 구한다.
export function debrisFor(event, start, positionOf, sheet) {
  if (event.type !== 'death' || event.target === 'player') return []
  const colors = DEBRIS_COLORS[sheet]
  if (!colors) return []
  const at = positionOf(event.target)
  if (!at) return []
  const hero = positionOf('player')
  // 영웅을 모르면(그릴 자리가 없으면) 방향 없이 퍼진다.
  const away = hero ? { x: at.x - hero.x, y: at.y - hero.y } : { x: 0, y: 0 }
  return [{ kind: 'debris', ...at, start, duration: DEBRIS_MS, colors, pieces: makeDebris(event.seq, DEBRIS_COUNT, away) }]
}

// 이펙트 하나를 그린다. left, top은 몬스터 칸의 왼쪽 위(화면 px)이고 scale은 아트 픽셀 하나의 화면 px다.
// 조각의 가장자리는 화소에 맞춘다 — 소수 px에 걸리면 2~3 픽셀짜리 조각이 번져서 사라진 듯 보인다.
export function drawDebris(ctx, effect, elapsed, left, top, scale, dpr) {
  for (const piece of effect.pieces) {
    const { x, y, alpha } = pieceAt(piece, elapsed)
    if (alpha <= 0) continue
    // 왼쪽 위와 오른쪽 아래를 따로 맞추고 그 차를 크기로 쓴다. 크기만 맞추면 조각마다 1화소씩 어긋난다.
    const x0 = snap(left + (ORIGIN_X + x) * scale, dpr)
    const y0 = snap(top + (ORIGIN_Y + y) * scale, dpr)
    const x1 = snap(left + (ORIGIN_X + x + piece.size) * scale, dpr)
    const y1 = snap(top + (ORIGIN_Y + y + piece.size) * scale, dpr)
    ctx.globalAlpha = alpha
    ctx.fillStyle = toneColor(effect.colors, piece.tone)
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  }
  ctx.globalAlpha = 1
}
