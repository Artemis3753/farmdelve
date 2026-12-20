// 사건 하나를 "어느 이펙트를, 어디에, 어느 쪽으로" 그릴지로 바꾸는 계산. canvas도 React도 모르는 순수
// 함수라 node에서 바로 시험할 수 있다. 실제로 그리는 것은 components/EffectLayer.jsx이고, 그림의 원본은
// src/pixelfx(복사해 온 것)다.
//
// 좌표는 아트 픽셀이다(칸 하나가 16). 배율은 그리는 쪽이 곱한다.

import { FRAME_SIZE } from './sprites.js'
import { skillNumbers } from './combat/rules.js'

// 이펙트 모양을 줄이는 비율. 원본은 키 38픽셀인 캐릭터에 맞춰져 있어서 그대로 두면 주인공과 옆 칸까지 덮는다.
// 픽셀 하나의 크기는 그대로다 — 크기가 다른 픽셀이 한 화면에 섞이지 않는다.
export const EFFECT_SCALE = 0.6

// 채널 피해보다 고리를 먼저 돌리는 틱. 고리는 0.17초 만에 닫히므로, 2틱 먼저 돌면 닫힐 때 피해가 들어간다.
const SPIN_LEAD_TICKS = 2

// Brutal Swing의 불꽃을 늦추는 시간(초). 호가 지나간 뒤에 튀게 한다.
const SWING_SPARK_DELAY = 0.07

// 출혈은 끝나지 않는 이펙트라 이만큼 흐른 뒤 멈춘다(초). 피해는 2초마다 오므로 다음 것과 겹치지 않는다.
const BLEED_SECONDS = 0.6

// Overhead Slam의 불꽃을 늦추는 시간(초). 호가 대상을 지나간 뒤에 터지게 한다 — 호가 시작도 전에 맞은 것처럼 보이지 않게.
const SLAM_SPARK_DELAY = 0.03

// Overhead Slam의 호가 대상 한가운데를 지나 더 나가는 거리(아트 픽셀). 호는 안쪽으로 두께를 가져서, 바깥 테두리가
// 한가운데보다 조금 더 나가야 대상 칸 위에 호가 걸린다.
const SLAM_ARC_OVERSHOOT = 4

// 범위기의 반지름(아트 픽셀). 주인공 칸 한가운데에서 3칸 폭의 끝(24)을 살짝 넘는다.
const AREA_RADIUS = 25

// 원본 이펙트 안에서 무기를 쥔 손의 높이, 고리의 높이.
const THRUST_HAND = 20
const SPIN_HEIGHT = 14
// 원본 찌르기가 손에서 앞으로 띄우는 거리(reach에 더해진다).
const THRUST_START = 9

// 맞은 자리에서 원본의 바닥까지의 높이. 아래로 튀는 불꽃은 바닥이 가까우면 튕겨 올라와서 더 멀리 둔다.
const HIT_HEIGHT = 10
const SLAM_HEIGHT = 14
const FAR_FLOOR = 26

const STEEL = ['#26304a', '#4a5f86', '#8aa6c8', '#c9dcec', '#eef6ff', '#ffffff']
const RAGE = ['#3a0a14', '#7a1420', '#c9281f', '#ff7a2a', '#ffd27a', '#ffffff']
const WHEAT = ['#4a2c12', '#8a5a1c', '#d09a3e', '#f0cf6a', '#fff0b4', '#ffffff']
// 어픽스 두 색(J가 시안에서 고름, 2026-12-04). 분노는 몸이 빨개지는 것과 같은 빨강, 파열은 디버프 아이콘(Explosion)과
// 같은 주황·노랑이다. 칸 수가 이펙트마다 달라도 pixelfx가 늘이고 줄여 맞춘다(fit).
const ANGER = ['#1a0208', '#4a0612', '#8a0c1c', '#c81828', '#ff3040', '#ff7a7a', '#ffc8c8', '#ffffff']
const EMBER = ['#2a0a04', '#6a1a08', '#b8380c', '#f06a14', '#ff9a2a', '#ffc84a', '#ffe26b', '#fff3a6', '#ffffff']

// 느낌표 원본은 키 38픽셀인 캐릭터의 머리 위에 뜬다. 몬스터(16) 머리 위에 오도록 그만큼 내린다(아트 픽셀).
const ENRAGE_MARK_DROP = 13
// 보스의 머리는 가운데 칸에서 이만큼(아트 픽셀) 위에 있다(sprites.js의 bossPlacement, ×4 화면 기준).
const BOSS_HEAD_RISE = 38

// 구슬 원본이 빛을 모으고(0.2초) 날아가(0.62초) 닿기까지의 시간(초). 처치 소리를 이때 낸다.
export const BURST_ORB_HIT = 0.82

// 씨앗 탄: 원본(magic-missile)의 모으는 0.2초를 건너뛰고 3배로 흘려 약 0.2초에 닿는다.
const SEED_SKIP = 0.2
const SEED_SPEED = 3

// Market Price Rage(J 결정 2026-12-04, 목업에서 B와 "오라 그대로"를 골랐다). 시전할 때 금·빨강 폭발과 고리, 버프가
// 도는 15초 동안 분노 오라. 금은 버프의 금색 테두리, 빨강은 분노 막대와 맞춘다.
const RAGE_BURST = ['#1e0606', '#5a0c10', '#a8181c', '#e0401c', '#ff8a2a', '#ffc84a', '#fff0a0', '#ffffff']
const RAGE_AURA = {
  palette: ['#1a0208', '#4a0612', '#8a0c1c', '#c81828', '#ff3a30', '#ff9a5a', '#ffe0a0', '#ffffff'],
  heat: ['#5a2a0a', '#c8641a', '#ffb42a', '#ffe68a'],
  // 원본의 흰 김은 금·빨강 사이에서 혼자 튀어서 주황 열기로 바꿨다.
  steam: '#ff9a50',
  // 빛 세기. 원본 값(1)은 어두운 바닥에 맞춰져 있어서, 등불이 비추는 던전 바닥에서는 붉은 빛이 거의 안 보였다.
  light: 2,
}
// 폭발 원본은 0.22초 동안 빛을 모은 뒤 터진다. 키를 누른 순간 터져야 해서 모으는 앞부분을 건너뛴다(초).
const RAGE_BURST_SKIP = 0.18

// Tilling(E)의 균열 이펙트(J 결정 2026-12-06, 목업에서 시전 A "땅이 갈라짐"과 지속 A "금빛 룬 고리"를 골랐다).
// 켜질 때 땅이 갈라지고(Quake), 균열이 있는 15초 동안 3×3 바닥에 룬 고리가 돈다(Rune circle). 갈라진 땅은 밭흙색,
// 갈라진 틈에서 나는 빛은 지금 균열 표시(주황 빗금·테두리)와 같은 주황이고, 고리는 낫의 금빛이다.
const RIFT_QUAKE = {
  palette: ['#140e0a', '#241810', '#33241a', '#47321e', '#5e4228', '#7a5834', '#9a7444', '#bd9a62'],
  glow: ['#3a1a08', '#8a4a14', '#d9731f', '#f0b424', '#fff0b0'],
  // 균열은 3칸 폭이다(48). 원본은 288폭이라 그만큼만 벌어지게 줄인다(reach는 원본 단위).
  reach: 40,
}
const RIFT_RUNE = {
  palette: ['#1e1206', '#4a2c08', '#86520c', '#c48412', '#f0b424', '#ffe066', '#fff6c4', '#ffffff'],
  // 고리 하나의 폭이 3칸(48)쯤 되도록 줄인다. 다른 이펙트의 0.6배로는 4.5칸이라 옆 칸까지 번진다.
  scale: 0.4,
}

// 바닥 회복템(J 결정 2026-12-15, 시안 E): 돋을 때 빛이 모여 팡, 주울 때 초록 반짝이 터짐. 터짐 원본은 한 칸에
// 비해 커서 0.4배로 줄이고, 원본이 길어서 1.5배 빠르게 돌려 0.42초(화면 시간)에 멈춘다.
const LEAF = ['#06140a', '#0E3A1E', '#1F6B33', '#2E8A3A', '#5CCB48', '#A8F07E', '#E2FFC8', '#ffffff']
const COLLECT_SCALE = 0.4
const DRAIN_SCALE = 0.9
const COLLECT_SPEED = 1.5
const COLLECT_STOP = 0.42 * COLLECT_SPEED

const HALF = FRAME_SIZE / 2

const FACINGS = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
}

// 칸 번호 → 그 칸의 바닥 가운데(아트 픽셀).
function floorOf({ x, y }) {
  return { x: x * FRAME_SIZE + HALF, y: (y + 1) * FRAME_SIZE }
}

// 칸의 왼쪽 위 → 한가운데.
function center({ x, y }) {
  return { x: x + HALF, y: y + HALF }
}

// 때린 쪽에서 맞은 쪽으로의 벡터. 같은 자리면 향할 곳이 없어서 주인공이 바라보는 쪽으로 친다.
function blowBetween(from, to, facing) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  return dx === 0 && dy === 0 ? FACINGS[facing] : { dx, dy }
}

// 원본은 전부 오른쪽을 향한다. 왼쪽은 돌리지 않고 뒤집는다 — 반 바퀴 돌리면 위아래까지 뒤집힌다. 뒤집은 뒤
// 남는 기울기가 angle이다.
function turn({ dx, dy }) {
  const flip = dx < 0
  return { flip, angle: flip ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx) }
}

// 원본의 (0, -height)가 point에 오도록 이펙트를 놓을 자리. 돌려도 그 점이 point에 남는다.
function anchor(point, height, angle = 0) {
  return {
    x: point.x - height * Math.sin(angle) * EFFECT_SCALE,
    y: point.y + height * Math.cos(angle) * EFFECT_SCALE,
  }
}

// body가 null이면 x, y는 복도의 자리이고, 아니면 그 몸의 왼쪽 위에서 잰 값이라 몸을 따라다닌다.
// skip은 처음부터가 아니라 그만큼 흐른 데서 시작하는 시간(초)이다.
// sound가 있으면 그리는 쪽이 이펙트가 soundAt초 흘렀을 때 그 소리를 낸다 — 사건 순간이 아니라 그림에 맞춰 나야 하는 소리다.
// speed는 그림이 흐르는 빠르기(1이 원본)다. stopAfter와 soundAt은 그림의 시계로 잰다.
function spec(effect, { x, y }, options = {}, { body = null, delay = 0, stopAfter = null, skip = 0, sound = null, soundAt = 0, speed = 1 } = {}) {
  return { effect, x, y, body, delay, stopAfter, skip, sound, soundAt, speed, options }
}

// 맞은 자리에서 때린 방향으로 튀는 것(불꽃, 내려치기). 통째로 돌리면 바닥까지 돌아가서 튀는 방향(aim)만 준다.
function burst(effect, at, blow, baseHeight, options, timing) {
  const height = blow.dy > Math.abs(blow.dx) ? FAR_FLOOR : baseHeight
  const aim = Math.atan2(blow.dy, Math.abs(blow.dx))
  return spec(effect, anchor(center(at), height), { height, aim, flip: blow.dx < 0, ...options }, timing)
}

// 구슬과 같은 그림을 모으는 시간 없이(skip) 빠르게 흘려서, 피해 숫자와 거의 같이 닿게 한다.
function seedShot(from, to, seed) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  return spec('seedShot', { x: from.x - to.x + HALF, y: from.y - to.y + HALF }, {
    palette: LEAF, height: 0, reach: Math.hypot(dx, dy) / EFFECT_SCALE, angle: Math.atan2(dy, dx), seed,
  }, { body: 'player', skip: SEED_SKIP, speed: SEED_SPEED })
}

function effectFor(event, player, positionOf) {
  if (event.type === 'cast' && event.ability === 'brutalSwing') {
    return spec('swing', { x: HALF, y: HALF }, {
      ...turn(FACINGS[player.facing]), radius: AREA_RADIUS / EFFECT_SCALE, palette: STEEL,
    }, { body: 'player' })
  }

  // 발밑(칸 바닥 가운데)에서 터진다. 주인공을 따라다닌다.
  if (event.type === 'cast' && event.ability === 'marketPriceRage') {
    return spec('rageBurst', { x: HALF, y: FRAME_SIZE }, { palette: RAGE_BURST, seed: event.seq }, {
      body: 'player', skip: RAGE_BURST_SKIP,
    })
  }

  // 분노가 켜진 몬스터의 머리 위 느낌표. 몬스터를 따라다닌다.
  if (event.type === 'enrage') {
    return positionOf(event.target) && spec('enrage', { x: HALF, y: FRAME_SIZE + ENRAGE_MARK_DROP }, { palette: ANGER }, {
      body: event.target,
    })
  }

  // 흡수에 성공해 강해진 보스도 같은 느낌표를 쓴다.
  if (event.type === 'empower' && event.first) {
    const y = FRAME_SIZE + ENRAGE_MARK_DROP - BOSS_HEAD_RISE
    return positionOf(event.source) && spec('enrage', { x: HALF, y }, { palette: ANGER }, { body: event.source })
  }

  // 파열 중첩: 죽은 자리에서 주인공에게 날아가 터지는 구슬. 주인공의 몸을 기준으로 놓아서, 나는 동안 주인공이
  // 움직여도 길 전체가 같이 옮겨져 끝은 언제나 주인공에게 닿는다.
  if (event.type === 'burst') {
    const from = positionOf(event.source)
    const hero = positionOf('player')
    if (!from || !hero) return undefined
    const dx = hero.x - from.x
    const dy = hero.y - from.y
    return spec('burstOrb', { x: from.x - hero.x + HALF, y: from.y - hero.y + HALF }, {
      palette: EMBER, height: 0, reach: Math.hypot(dx, dy) / EFFECT_SCALE, angle: Math.atan2(dy, dx), seed: event.seq,
    }, { body: 'player', sound: 'burst', soundAt: BURST_ORB_HIT })
  }

  // 새싹이 돋는 자리와 줍는 자리는 몸이 아니라 칸이다 — 죽은 몬스터는 이미 지워졌고, 회복템은 제자리에 있다.
  if (event.type === 'drop') {
    return spec('sproutGather', floorOf(event))
  }
  if (event.type === 'heal' && event.ability === 'pickup') {
    return spec('collect', floorOf(event), { scale: COLLECT_SCALE, palette: LEAF, seed: event.seq }, {
      stopAfter: COLLECT_STOP, speed: COLLECT_SPEED,
    })
  }

  // 보스가 뿌리로 빨아들일 때마다 발밑에서 잎빛이 터진다.
  if (event.type === 'drain') {
    const at = positionOf(event.source)
    return at && spec('collect', { x: at.x + HALF, y: at.y + FRAME_SIZE }, { scale: DRAIN_SCALE, palette: LEAF, seed: event.seq }, {
      stopAfter: COLLECT_STOP, speed: COLLECT_SPEED,
    })
  }

  // 무리 호출로 나타난 몬스터의 발밑에도 죽을 때와 같은 연기가 핀다.
  if ((event.type === 'death' && event.target !== 'player') || event.type === 'spawn') {
    const at = positionOf(event.target)
    return at && spec('poof', { x: at.x + HALF, y: at.y + FRAME_SIZE - 1 })
  }

  // 내려치기의 초승달 호. 피해 사건 바로 앞에 effectsFor가 끼워 넣는 사건이다(withSlamArcs).
  // 주인공 몸을 따라다니고, 바깥 테두리가 대상 한가운데를 지난다.
  if (event.type === 'slamArc') {
    const at = positionOf(event.target)
    const from = positionOf('player')
    if (!at || !from) return undefined
    const blow = blowBetween(from, at, player.facing)
    return spec('slamArc', { x: HALF, y: HALF }, {
      ...turn(blow), radius: (Math.hypot(blow.dx, blow.dy) + SLAM_ARC_OVERSHOOT) / EFFECT_SCALE, palette: RAGE,
    }, { body: 'player' })
  }

  if (event.type !== 'damage') return undefined
  const at = positionOf(event.target)
  if (!at) return undefined

  // 주인공이 맞은 것 중 씨앗 난사와 규칙서가 shot을 붙인 평타는 씨앗이 날아온다.
  const shooter = event.target === 'player' ? positionOf(event.source) : null
  if (shooter && (event.ability === 'volley' || event.shot)) return seedShot(shooter, at, event.seq)

  if (event.ability === 'bleed') {
    return spec('bleed', { x: HALF, y: FRAME_SIZE - 1 }, {}, { body: event.target, stopAfter: BLEED_SECONDS })
  }

  const from = positionOf(event.source) ?? at
  const blow = blowBetween(from, at, player.facing)

  if (event.ability === 'furiousThrust') {
    const turned = turn(blow)
    // 끝의 별이 대상 한가운데를 조금 지나게 한다.
    const reach = (Math.hypot(blow.dx, blow.dy) + 3) / EFFECT_SCALE - THRUST_START
    return spec('thrust', anchor(center(from), THRUST_HAND, turned.angle), {
      ...turned, reach: Math.max(0, reach), palette: STEEL,
    })
  }
  if (event.ability === 'overheadSlam') return burst('slam', at, blow, SLAM_HEIGHT, { palette: RAGE }, { delay: SLAM_SPARK_DELAY })

  const delay = event.ability === 'brutalSwing' ? SWING_SPARK_DELAY : 0
  return burst('hit', at, blow, HIT_HEIGHT, { seed: event.seq }, { delay })
}

// Overhead Slam의 피해 사건마다 그 앞에 호를 그리라는 사건을 하나 끼운다. 사건 하나가 이펙트 둘(호와 맞은 자리의
// 터짐)을 내야 하는데, effectFor는 사건 하나에 이펙트 하나만 돌려주기 때문이다.
function withSlamArcs(events) {
  return events.flatMap((event) =>
    event.type === 'damage' && event.ability === 'overheadSlam' && event.source === 'player'
      ? [{ ...event, type: 'slamArc' }, event]
      : [event],
  )
}

// 사건 목록 → 그릴 이펙트 목록. positionOf(id)는 그려진 몸의 왼쪽 위(아트 픽셀)이고, 모르는 몸이면 undefined다.
//
// 같은 칸의 같은 이펙트는 하나만 남긴다. 몬스터가 겹칠 수 있어서, 범위기 한 번에 같은 자리의 불꽃 여덟이
// 하얀 덩어리가 된다. 출혈은 몬스터마다 따로 걸리므로 몸으로 센다. 구슬은 주인공을 따라다니지만 떠나는 자리(죽은
// 몬스터)로 센다 — 한 번에 셋을 잡으면 구슬 셋이 날아온다.
//
// 이펙트가 내는 소리도 같은 소리는 하나만 남긴다(sounds.js와 같은 규칙, J 결정 2026-12-01). 구슬 셋이 한꺼번에 닿아도
// 터지는 소리는 한 번이다.
// 같은 칸인지 가를 때 쓰는 자리. 칸에 그리는 이펙트(body도 대상도 없는 것)는 사건이 가진 칸 번호를 쓴다.
function tileOf(made, event, positionOf) {
  if (made.effect === 'sproutGather' || made.effect === 'collect') return { x: event.x * FRAME_SIZE, y: event.y * FRAME_SIZE }
  return positionOf(made.effect === 'burstOrb' || made.effect === 'seedShot' ? event.source : made.body ?? event.target)
}

export function effectsFor(events, player, positionOf) {
  const seen = new Set()
  const sounded = new Set()
  const specs = []
  for (const event of withSlamArcs(events)) {
    let made = effectFor(event, player, positionOf)
    if (!made) continue
    // 자리가 소수(미끄러지는 중)일 수 있어서 가까운 칸으로 묶는다.
    const tile = tileOf(made, event, positionOf)
    const key = [made.effect, Math.round(tile.x / FRAME_SIZE), Math.round(tile.y / FRAME_SIZE), made.effect === 'bleed' ? made.body : ''].join()
    if (seen.has(key)) continue
    seen.add(key)
    if (made.sound !== null) {
      if (sounded.has(made.sound)) made = { ...made, sound: null }
      else sounded.add(made.sound)
    }
    specs.push(made)
  }
  return specs
}

// Whirling Slash가 이번에 돌릴 고리의 번호(그 피해 틱). 아직이면 null이다. 사건이 아니라 상태를 보는 이유: 아무도
// 안 맞은 틱은 사건이 남지 않아서, 사건만 보면 헛친 회전이 화면에 안 나온다.
export function spinCue(channel, tick) {
  if (!channel || tick < channel.nextTickTick - SPIN_LEAD_TICKS) return null
  return channel.nextTickTick
}

// 주인공을 따라다니며 3×3칸을 도는 고리. 반지름은 칸 수에 비례한다 — 크기는
// 규칙서의 skillNumbers에서 읽어서, 고리와 실제 범위가 어긋나지 않는다.
export function spinEffect() {
  const size = skillNumbers(0).whirlingSlash.size
  return spec('spin', anchor({ x: HALF, y: HALF }, SPIN_HEIGHT), {
    radius: (AREA_RADIUS * size) / 3 / EFFECT_SCALE, palette: WHEAT,
  }, { body: 'player' })
}

// Market Price Rage가 도는 동안 주인공의 발밑에 까는 오라. 끝나지 않는 이펙트라, 버프가 끝나면 그리는 쪽이 멈춘다.
// 모양을 줄이지 않는다(scale 1) — 원본의 분노 마크와 균열이 주인공(16×20)과 비슷한 크기의 몸에 맞춰져 있다.
export function rageAuraEffect() {
  return spec('rageAura', { x: HALF, y: FRAME_SIZE }, { ...RAGE_AURA, scale: 1 }, { body: 'player' })
}

// 파열 디버프가 걸린 동안 주인공의 몸에서 이는 주황 불꽃. 끝나지 않는 이펙트라, 디버프가 끝나면 그리는 쪽이 멈춘다.
export function burstAuraEffect() {
  return spec('burstAura', { x: HALF, y: FRAME_SIZE }, { palette: EMBER }, { body: 'player' })
}

// 균열이 켜진 순간 한 번 땅이 갈라진다. rift는 상태의 tilling({ x, y, endTick }): 쓴 순간 주인공이 선 칸에 고정이라
// 몸을 따라다니지 않고(body null) 복도의 자리에 그린다. 칸의 바닥 가운데에서 벌어진다. 시드는 켠 시각이라 번마다 모양이 다르다.
export function riftQuakeEffect(rift) {
  return spec('riftQuake', { x: rift.x * FRAME_SIZE + HALF, y: (rift.y + 1) * FRAME_SIZE }, {
    ...RIFT_QUAKE, seed: rift.endTick,
  })
}

// 균열이 있는 동안 3×3 바닥에서 도는 고리. 끝나지 않는 이펙트라, 균열이 끝나면 그리는 쪽이 멈춘다.
// 원본은 바닥 가운데보다 위(공중 반짝이가 오르는 쪽)가 길어서 칸 한가운데보다 4픽셀 아래에 둔다.
export function riftRuneEffect(rift) {
  return spec('riftRune', { x: rift.x * FRAME_SIZE + HALF, y: rift.y * FRAME_SIZE + HALF + 4 }, RIFT_RUNE)
}
