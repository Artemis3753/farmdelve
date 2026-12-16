// 스프라이트 그리기에 필요한 계산. canvas도 React도 모르는 순수 함수라 node에서 바로 시험할 수 있다.
// 실제로 그리는 것은 components/SpriteLayer.jsx다.
//
// 그림은 Ninja Adventure 팩(CC0)이고 client/public/art/sprites/에 있다. 팩의 시트는 열이 방향, 행이 걷기
// 프레임인 격자다.

import { MOVE_TICKS, PICKUP_ARM_TICKS, TICKS_PER_SECOND } from './combat/rules.js'

// 시트 한 칸의 크기(아트 픽셀).
export const FRAME_SIZE = 16

// 다리를 붙인 주인공의 한 칸 높이(아트 픽셀). 발을 칸 바닥에 맞추므로 머리가 칸 위로 나간다.
export const HERO_FRAME_HEIGHT = 20

// 머리가 칸 위로 나가는 길이(아트 픽셀). 주인공의 그림과 체력 막대가 같이 쓴다.
export const HERO_RISE = HERO_FRAME_HEIGHT - FRAME_SIZE

// 방향 → 시트의 열.
const DIRECTION_COLUMNS = { down: 0, up: 1, left: 2, right: 3 }

const WALK_FRAMES = 4

// 걷기 프레임 한 장이 머무는 시간. 네 장이 한 걸음 동안 한 바퀴 돈다.
const WALK_FRAME_MS = ((MOVE_TICKS / TICKS_PER_SECOND) * 1000) / WALK_FRAMES

// 마지막으로 칸을 옮긴 뒤 이 시간 동안 걷는 것으로 친다. 한 걸음 간격보다 조금 길어야, 틱이 조금 늦게
// 와도 계속 걷는 중에 한 프레임 멈췄다 가는 일이 없다.
const WALK_MS = (MOVE_TICKS / TICKS_PER_SECOND) * 1000 + 100

// Whirling Slash로 도는 동안 한 방향을 보는 시간과 도는 순서.
const SPIN_STEP_MS = 80
const SPIN_ORDER = ['down', 'left', 'up', 'right']

// 몬스터가 때릴 때 튀어 나가는 길이(밀리초)와 거리(아트 픽셀). 팩의 몬스터에는 공격 그림이 없어서 움직임으로 대신한다.
export const LUNGE_MS = 180
const LUNGE_DISTANCE = 4

// 몸 사이의 간격과, 맨 왼쪽 몸과 맨 오른쪽 몸의 최대 거리(아트 픽셀). 많이 겹치면 간격을 좁혀서 이 안에 다
// 세운다 — 더 벌리면 옆 칸의 몬스터와 섞여서 누가 어느 칸에 있는지 읽히지 않는다.
const BODY_STEP = 6
const BODY_SPREAD = 10

// 몬스터 이름 → 시트 파일 이름. 농장 테마에 맞춘 배역이다(백로그 Art and sound assets).
export const MONSTER_SHEETS = {
  'Field Rat': 'Mouse',
  Thresher: 'Larva',
  'Blight Slug': 'Slime4',
  Seedspitter: 'Bamboo',
  // 연습장 허수아비. 걷지 않아서 걷기 네 줄은 같은 그림이다.
  Dummy: 'Dummy',
}

// 시트 이름 → 서 있을 때의 박자 [줄, 밀리초]. 0~3번 줄은 걷기이고 쉬는 자세는 4번 줄부터다. 무리가 같이 서 있어도
// 종류가 구별되도록 몬스터마다 다르게 움직인다 — 쥐는 두 번 킁킁대고, 대나무는 좌우로 흔들린다.
export const IDLE_STEPS = {
  Villager3WalkLegs: [[0, 600], [4, 600]],
  Mouse: [[0, 700], [4, 110], [0, 110], [4, 110], [0, 170]],
  Larva: [[0, 800], [4, 800]],
  Slime4: [[0, 450], [4, 450]],
  Bamboo: [[0, 400], [4, 500], [0, 400], [5, 500]],
  Dummy: [[0, 1400], [4, 700]],
}

// 몬스터 id 하나마다 박자를 미는 길이(밀리초). 모두 한꺼번에 움직이면 무리가 한 덩어리로 보인다.
export const IDLE_STAGGER_MS = 370

// 바닥 회복템(새싹)의 6프레임. 개수마다 어긋나게 해서 여러 개가 한 몸처럼 살랑이지 않는다.
const PICKUP_FRAMES = 6
const PICKUP_FRAME_MS = 130

// 새싹은 돋는 빛(EffectLayer)이 한 점에 모인 뒤에 나타난다. 빛은 0.28초에 모이고, 틱은 0.1초라 3틱이다.
const PICKUP_SHOW_AFTER_TICKS = 3

// 떨어진 틱은 readyTick에서 줍기까지의 기다림을 뺀 값이다.
export function pickupShown(pickup, tick) {
  return tick >= pickup.readyTick - PICKUP_ARM_TICKS + PICKUP_SHOW_AFTER_TICKS
}

export function pickupSource(now, id) {
  const frame = Math.floor((now + id * IDLE_STAGGER_MS) / PICKUP_FRAME_MS) % PICKUP_FRAMES
  return { sx: frame * FRAME_SIZE, sy: 0 }
}

// from에서 to를 볼 때의 방향. 칸 차이가 큰 축으로, 같으면 가로다. 규칙서의 추격(chaseStep)이 같은 축으로
// 걸어서, 쫓아오는 몬스터는 걷는 쪽을 본다. 같은 칸이면 볼 쪽이 없어서 null이다.
export function directionToward(from, to) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (dx === 0 && dy === 0) return null
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

// 몬스터가 보는 방향. 규칙에는 몬스터의 방향이 없다(사거리만 있고 앞뒤가 없다) — 그래서 상태에 넣지 않고
// 그릴 때 계산한다. 어그로가 없으면 플레이어가 들어오는 왼쪽을 보고 기다린다.
export function monsterFacing(monster, player) {
  if (!monster.aggro) return 'left'
  return directionToward(monster, player) ?? 'left'
}

// 시트에서 오려 낼 왼쪽 위 좌표. frameHeight는 시트 한 칸의 높이다(다리가 있는 주인공만 다르다). movedAt은 마지막으로 칸을 옮긴 시각이고 옮긴 적이 없으면 -Infinity다.
// restRow는 서 있을 때 보일 줄이다(idleRow).
// 프레임을 movedAt이 아니라 시계(now)로 고르는 이유: 걸음마다 0번 프레임으로 돌아가면 계속 걸을 때 발이 튄다.
export function walkSource(direction, now, movedAt, frameHeight = FRAME_SIZE, restRow = 0) {
  const walking = now - movedAt < WALK_MS
  const frame = walking ? Math.floor(now / WALK_FRAME_MS) % WALK_FRAMES : restRow
  return { sx: DIRECTION_COLUMNS[direction] * FRAME_SIZE, sy: frame * frameHeight }
}

// 서 있는 몸이 지금 보일 줄. offset만큼 박자를 앞으로 밀어서, 같은 종류라도 저마다 다른 때에 움직인다.
export function idleRow(name, now, offset) {
  const steps = IDLE_STEPS[name]
  const whole = steps.reduce((sum, [, ms]) => sum + ms, 0)
  let left = (now + offset) % whole
  for (const [row, ms] of steps) {
    if (left < ms) return row
    left -= ms
  }
}

// 공격 시트는 방향마다 한 장뿐이라 행이 언제나 0이다.
export function attackSource(direction) {
  return { sx: DIRECTION_COLUMNS[direction] * FRAME_SIZE, sy: 0 }
}

// 도는 동안 지금 보는 방향.
export function spinDirection(now) {
  return SPIN_ORDER[Math.floor(now / SPIN_STEP_MS) % SPIN_ORDER.length]
}

// 돌진 중인 몸의 이동량(화면 px). scale은 아트 픽셀 하나가 화면에서 몇 px인가다. 나갔다가 제자리로 돌아온다(sin 반 바퀴). 정수로 맞추는 것은 그림이
// 소수 픽셀에 걸려 흐려지지 않게 하려는 것이다.
export function lungeOffset(direction, elapsed, scale) {
  if (elapsed < 0 || elapsed >= LUNGE_MS) return { dx: 0, dy: 0 }
  const amount = Math.round(Math.sin((elapsed / LUNGE_MS) * Math.PI) * LUNGE_DISTANCE * scale)
  if (direction === 'left') return { dx: -amount, dy: 0 }
  if (direction === 'right') return { dx: amount, dy: 0 }
  if (direction === 'up') return { dx: 0, dy: -amount }
  return { dx: 0, dy: amount }
}

// 한 칸에 선 count마리 중 i번째 몸의 가로 이동(화면 px). 순번으로만 정해서 같은 칸에 같은 몬스터가 있으면 늘
// 같은 자리다. 한 마리면 0이라 칸 한가운데다. 그림(SpriteLayer)과 클릭 영역(MonsterStack)이 같이 써서,
// 보이는 몸과 눌리는 자리가 어긋나지 않는다.
export function bodyOffset(i, count, scale) {
  if (count === 1) return 0
  // 간격은 아트 픽셀이 아니라 화면 px로 내림한다. 아트 픽셀로 내림하면 열두 마리부터 간격이 0이 된다.
  const step = Math.min(BODY_STEP * scale, Math.floor((BODY_SPREAD * scale) / (count - 1)))
  return Math.round((i - (count - 1) / 2) * step)
}

// 보스(Rootmaw)의 시트. 팩의 큰 몬스터는 정면 한 방향뿐이고 동작마다 파일이 따로이며, 프레임이 가로로 놓여 있다.
// 쉬는 그림이 시트에 이미 있어서 idleRow를 쓰지 않는다.
export const BOSS_FRAME_SIZE = 62

// 프레임에서 3×3칸의 아래 가운데(두 발 사이)에 오는 점(아트 픽셀). 그림을 키워도 이 점을 그 자리에 둬야 발이
// 판정 칸 바닥에 붙어 있고, 몸이 3×3칸의 가로 가운데에 선다.
const BOSS_FOOT_X = 31
const BOSS_FOOT_Y = 50

// 보스를 그릴 자리와 크기(화면 px). 그림 픽셀 하나를 다른 몸보다 한 단계 굵게 그린다 — ×4 화면이면 5px라
// 1.25배다(2026-12-02 J 결정). 소수 배율이 아니라 정수 px라서 픽셀 폭이 들쭉날쭉하지 않다. 판정(3×3, reach 1)은
// 그대로라 몸이 판정 칸보다 조금 넘친다.
//
// left·top은 프레임 왼쪽 위를 보스의 가운데 칸 왼쪽 위에서 얼마나 옮기는가, rise는 머리가 3×3칸 위로 나가는
// 길이다. canvas를 rise만큼 위로 늘려야 맨 윗줄에서 머리가 잘리지 않는다.
export function bossPlacement(scale) {
  const pixel = scale + 1
  return {
    pixel,
    left: (FRAME_SIZE / 2) * scale - BOSS_FOOT_X * pixel,
    top: FRAME_SIZE * 1.5 * scale - BOSS_FOOT_Y * pixel,
    rise: BOSS_FOOT_Y * pixel - FRAME_SIZE * 2.5 * scale,
  }
}

// 뿌리 흡수로 강해진 보스를 덮는 붉은색의 진하기. 시전 한 번 분량(4중첩)마다 한 단계씩 진해지고, 몸의 무늬가
// 보이도록 1까지 올리지 않는다.
const EMPOWER_TINT_ALPHAS = [0, 0.2, 0.35, 0.5, 0.65]

export function empowerTintAlpha(stacks) {
  return EMPOWER_TINT_ALPHAS[Math.ceil(stacks / 4)]
}

// 오라의 강도(0~1). 몸의 색과 같은 때에 한 단계씩 커진다.
export function empowerAuraIntensity(stacks) {
  return Math.ceil(stacks / 4) / 4
}

// 동작 → [시트 파일, 프레임 번호들, 프레임 하나의 길이(밀리초)].
export const BOSS_POSES = {
  idle: ['GiantBambooIdle', [0, 1, 2, 3, 4, 5], 180],
  // 열두 장이 좌우로 한 번씩 뛰는 한 바퀴다. 두 걸음(0.8초)에 맞춘다.
  walk: ['GiantBambooWalk', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 67],
  // 웅크린 두 장을 번갈아 떨게 한다.
  windup: ['GiantBambooCharge', [1, 2], 120],
  charge: ['GiantBambooAttack', [0, 1, 2, 3], 70],
  // 평타는 입을 벌린 한 장이다. 튀어 나가는 움직임(lungeOffset)이 나머지를 맡는다.
  attack: ['GiantBambooAttack', [0], LUNGE_MS],
}

// 보스의 지금 동작. 예고가 무엇보다 먼저다 — 플레이어가 놓치면 안 되는 그림이다. slidTiles는 미끄러지는 거리(칸)이고,
// 걷기는 한 칸씩이라 그보다 길면 돌진이다.
export function bossPose({ windup, slidTiles, lunging }) {
  if (windup) return 'windup'
  if (slidTiles > 1.5) return 'charge'
  if (lunging) return 'attack'
  return slidTiles > 0 ? 'walk' : 'idle'
}

// 보스 시트에서 오려 낼 자리.
export function bossSource(pose, now) {
  const [name, frames, ms] = BOSS_POSES[pose]
  return { name, sx: frames[Math.floor(now / ms) % frames.length] * BOSS_FRAME_SIZE, sy: 0 }
}
