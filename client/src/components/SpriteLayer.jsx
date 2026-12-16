// 몸(스프라이트) 층. 주인공과 몬스터를 canvas 하나에 그린다. 칸(DOM)보다 위, 체력 막대보다 아래다.
//
// 이펙트 층(EffectLayer)과 canvas를 나눈 이유: 피해 숫자는 체력 막대보다 위에, 몸은 막대보다 아래에
// 있어야 한다. canvas 한 장은 막대(DOM)의 위나 아래 중 한쪽에만 놓일 수 있다.
//
// 몸의 자리는 움직임 표(motionsRef)에서 오고, 짧은 동작(공격·돌진·번쩍임)은 사건(events)에서
// 온다. 상태는 "지금 모습"만 담아서 방금 때렸는지는 모르기 때문이다.

import { useEffect, useLayoutEffect, useRef } from 'react'
import { CORRIDOR_HEIGHT, distanceBetween } from '../combat/rules.js'
import { darknessAt } from '../light.js'
import { knockbackOffset, knockDirection } from '../knockback.js'
import { cameraLeft, slideAt, snap, SLIDE_MS } from '../motion.js'
import { visualNow } from '../hitStop.js'
import {
  attackSource,
  bossPlacement,
  empowerAuraIntensity,
  empowerTintAlpha,
  bossPose,
  bossSource,
  directionToward,
  idleRow,
  lungeOffset,
  monsterFacing,
  spinDirection,
  walkSource,
  BOSS_FRAME_SIZE,
  BOSS_POSES,
  FRAME_SIZE,
  HERO_FRAME_HEIGHT,
  HERO_RISE,
  IDLE_STAGGER_MS,
  LUNGE_MS,
  MONSTER_SHEETS,
} from '../sprites.js'
import { AURA_RISE, createBossAura } from '../bossAura.js'

// 주인공이 공격 자세로 서 있는 시간. GCD(1초)보다 훨씬 짧아야 연타할 때마다 휘두르는 게 따로 보인다.
const ATTACK_MS = 220
// 맞았을 때 하얗게 번쩍이는 시간.
const FLASH_MS = 120
// 씨앗을 연사하는 몸이 좌우로 뒤집히는 간격과, 붉은 사본으로 바뀌는 간격.
const TREMBLE_MS = 50
const GLARE_MS = 150

// 버프(Market Price Rage)가 켜진 동안 주인공을 두르는 테두리. 스킬 칸의 테두리(.skill-key-active)와 같은 금색이다.
const GLOW_COLOR = '#FFD24A'
// 테두리가 한 번 반짝이는 데 걸리는 시간.
const GLOW_MS = 900

// 분노 어픽스로 피해가 2배가 된 몬스터에 덮는 빨강(J 결정 A, 2026-12-04). 반투명이라 무늬가 비쳐서 어떤 몬스터인지는
// 그대로 보인다. 테두리(B)는 기각 — 1픽셀 선은 붉은 체력 막대·피해 숫자와 섞여 묻힌다.
const ENRAGED_COLOR = 'rgba(220, 30, 30, 0.55)'
// 강해진 보스의 빨강. 진하기가 중첩마다 달라서 사본은 불투명하게 만들고 그릴 때 흐리게 덮는다.
const EMPOWER_COLOR = '#DC1E1E'

// 어둠 속 몬스터의 발밑에 고이는 빛. 안쪽부터 [반지름 비율, 불투명도]이고, 몸보다 넓어야 옆으로 비친다(아트 px).
const POOL_COLOR = '134, 184, 232'
const POOL_RINGS = [[1, 0.1], [0.78, 0.2], [0.5, 0.3]]
const POOL_RADIUS_X = 15
const POOL_RADIUS_Y = 8
// 발밑의 가운데. 프레임 왼쪽 위에서 잰다.
const POOL_CENTER_X = 8
const POOL_CENTER_Y = 13

// 웅덩이와 눈빛이 켜지기 시작하는 어둠과 다 켜지는 어둠. 한 번에 켜면 걸을 때 깜빡여서 사이를 이어 준다.
const GLOW_FROM = 0.15
const GLOW_FULL = 0.4

// 어둠이 짙을수록 세진다. 등불 안의 몬스터는 스스로 빛나지 않는다.
function glowStrength(dark) {
  return Math.max(0, Math.min(1, (dark - GLOW_FROM) / (GLOW_FULL - GLOW_FROM)))
}

// 공격 자세를 취하는 스킬. 쿨기 둘은 휘두르는 동작이 아니라서 뺀다. Whirling Slash는 도는 그림이 따로 있다.
const SWING_SKILLS = ['furiousThrust', 'brutalSwing', 'overheadSlam']

// 낫을 쥔 자리. 방향마다 낫 그림을 어떻게 돌리고(회전·반전) 프레임 왼쪽 위에서 어디에 놓는가. 팩의 무기
// 그림은 자루가 위, 날이 아래라 "아래"가 원래 그림이다. x, y는 돌린 뒤의 왼쪽 위(아트 픽셀)이고, 자루
// 끝 한 픽셀이 공격 그림의 손 픽셀과 겹치게 잡은 값이다. 오른쪽은 왼쪽의 거울상이다.
const SICKLE_POSES = {
  down: { x: 5, y: 15, turns: 0, mirror: false },
  up: { x: -2, y: -10, turns: 2, mirror: false },
  left: { x: -10, y: 11, turns: 1, mirror: false },
  right: { x: 15, y: 11, turns: 1, mirror: true },
}

// 몬스터 시트 이름 → 눈 시트 이름.
function eyesOf(name) {
  return `${name}Eyes`
}

const SHEET_NAMES = [
  'Villager3WalkLegs', 'Villager3AttackLegs', 'Villager3Dead', 'SickleInHand',
  ...Object.values(MONSTER_SHEETS),
  // 눈만 그린 시트. 몸과 프레임 배열이 같다.
  ...Object.values(MONSTER_SHEETS).map(eyesOf),
  ...new Set(Object.values(BOSS_POSES).map(([name]) => name)),
]

// 파일 이름 → { image, white, gold, enraged, red }. 모듈에 한 번만 두어서 Try again으로 화면이 새로 만들어져도 다시 받지 않는다.
const sheets = new Map()

// 시트를 같은 모양의 한 가지 색으로 칠한 사본(번쩍임의 흰색, 버프의 금색). source-in은 "이미 그려진 픽셀
// 자리에만" 칠하므로 투명한 곳은 그대로 남는다. 그릴 때마다 만들지 않고 받을 때 한 번 만든다.
function tint(image, color) {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

// 시트 위에 반투명한 색을 덮은 사본(분노의 빨강). tint와 달리 source-atop이라 원래 픽셀이 지워지지 않고 그 위에
// 겹쳐져서, 무늬가 비친다. 투명한 곳에 칠하지 않는 것은 tint와 같다.
function overlay(image, color) {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

function loadSheets() {
  if (sheets.size > 0) return
  for (const name of SHEET_NAMES) {
    const sheet = { image: null, white: null, gold: null, enraged: null, red: null }
    sheets.set(name, sheet)
    const image = new Image()
    // 다 받은 뒤에만 채운다. 그 전에는 그리는 쪽이 건너뛴다 — 받는 동안에도 클릭과 체력 막대는 DOM이라 움직인다.
    image.onload = () => {
      sheet.image = image
      sheet.white = tint(image, '#FFFFFF')
      sheet.gold = tint(image, GLOW_COLOR)
      sheet.enraged = overlay(image, ENRAGED_COLOR)
      sheet.red = tint(image, EMPOWER_COLOR)
    }
    image.src = `/art/sprites/${name}.png`
  }
}

// 웅덩이 한 장. 매 프레임 몬스터마다 다시 칠하지 않으려고 한 번 그려 둔다. 픽셀 하나가 아트 픽셀 하나다.
let pool = null

function poolImage() {
  if (pool) return pool
  pool = document.createElement('canvas')
  pool.width = POOL_RADIUS_X * 2
  pool.height = POOL_RADIUS_Y * 2
  const ctx = pool.getContext('2d')
  for (let y = 0; y < pool.height; y++) {
    for (let x = 0; x < pool.width; x++) {
      const distance = Math.hypot(
        (x + 0.5 - POOL_RADIUS_X) / POOL_RADIUS_X,
        (y + 0.5 - POOL_RADIUS_Y) / POOL_RADIUS_Y,
      )
      // 안쪽 고리일수록 뒤에 있으므로 마지막으로 맞는 것이 그 자리의 불투명도다.
      const ring = POOL_RINGS.findLast(([ratio]) => distance < ratio)
      if (!ring) continue
      ctx.fillStyle = `rgba(${POOL_COLOR}, ${ring[1]})`
      ctx.fillRect(x, y, 1, 1)
    }
  }
  return pool
}

function SpriteLayer({ player, monsters, events, channel, glowing, defeated, nameOf, motionsRef, slowFromRef, stopsRef, width, heroLeft, tile }) {
  const canvasRef = useRef(null)

  // 그리기 루프가 읽을 최신 장면. 루프는 한 번 만든 함수가 계속 도는 것이라 props를 직접 보면 처음 값에 머문다.
  const sceneRef = useRef(null)

  // 누가 → 번쩍이기 시작한 시각, 몬스터 id → 돌진을 시작한 시각.
  const flashesRef = useRef(new Map())
  const lungesRef = useRef(new Map())
  // 몬스터 id → 맞아서 밀리기 시작한 시각·방향·치명타 여부. 방향은 맞은 순간에 정한다 — 그리는 때 정하면 주인공이 걸어서 지나가는 동안 밀리는 쪽이 뒤집힌다.
  const knocksRef = useRef(new Map())
  // 주인공이 마지막으로 휘두른 시각과 방향.
  const swingRef = useRef({ start: -Infinity, direction: 'right' })
  // 마지막으로 처리한 사건 번호. 키로 쓴 스킬의 사건은 다음 틱까지 남아서 여러 렌더에 걸쳐 들어온다(EffectLayer와 같다).
  const lastSeqRef = useRef(-1)
  // 지난 렌더의 몬스터 자리. 방금 죽은 몬스터는 새 상태에 없어서, 어느 쪽을 때렸는지 여기서 찾는다.
  const positionsRef = useRef(new Map())

  // 맨 윗줄에 서면 주인공과 보스의 머리가 격자 밖으로 나가므로, canvas를 그만큼 위로 늘린다. height는 격자의 높이다.
  const height = CORRIDOR_HEIGHT * tile
  const scale = tile / FRAME_SIZE
  const rise = HERO_RISE * scale
  const headroom = Math.max(HERO_RISE * scale, bossPlacement(scale).rise, AURA_RISE * scale)

  // 격자와 같은 프레임에 바뀌어야 해서 useLayoutEffect다(useMotions와 같은 이유).
  useLayoutEffect(() => {
    const now = visualNow(performance.now(), slowFromRef.current, stopsRef.current)
    const positions = new Map(monsters.map((m) => [m.id, m]))

    for (const event of events) {
      if (event.seq <= lastSeqRef.current) continue
      lastSeqRef.current = event.seq

      if (event.type === 'cast' && SWING_SKILLS.includes(event.ability)) {
        swingRef.current = { start: now, direction: player.facing }
      }
      if (event.type === 'damage') {
        // 출혈은 저절로 새는 피해라 번쩍이지 않는다. 번쩍임은 "방금 맞혔다"는 표시다.
        if (event.ability !== 'bleed') flashesRef.current.set(event.target, now)

        // 한 명만 때리는 공격은 규칙이 주인공을 돌려 주지 않는다. 그림까지 그대로면 뒤에 있는 적을 때리면서 앞의
        // 허공을 휘두르므로, 휘두르는 동안만 맞은 쪽을 보게 한다. 방금 죽은 몬스터는 상태에 없어서 기억해 둔 자리를 쓴다.
        if (event.source === 'player' && ['autoAttack', 'furiousThrust', 'overheadSlam'].includes(event.ability)) {
          const hit = positions.get(event.target) ?? positionsRef.current.get(event.target)
          const direction = (hit && directionToward(player, hit)) ?? player.facing
          swingRef.current = { start: now, direction }
        }
        if (event.target === 'player') lungesRef.current.set(event.source, now)

        // 출혈은 맞는 순간이 없으므로 밀지 않는다. 보스는 몸이 커서 두어 픽셀 밀려도 읽히지 않아 뺀다.
        const struck = event.source === 'player' && event.ability !== 'bleed' ? positions.get(event.target) : undefined
        if (struck && !struck.reach) {
          knocksRef.current.set(event.target, { start: now, direction: knockDirection(player, struck), heavy: event.crit })
        }
      }
    }

    positionsRef.current = positions
    sceneRef.current = { player, monsters, channel, glowing, defeated, nameOf }
  })

  useEffect(() => {
    loadSheets()
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')

    // 레티나 대응은 EffectLayer와 같다. 속 크기를 배율만큼 키우고 그릴 때는 CSS 픽셀 단위로 그린다.
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round((height + headroom) * dpr)
    const bossSpot = bossPlacement(scale)
    const aura = createBossAura()

    // 시트에서 한 프레임을 오려 (left, top)에 그린다. 번쩍이는 중이면 흰 사본을 쓴다.
    function drawFrame(name, { sx, sy }, left, top, flashing, frameHeight = FRAME_SIZE, variant = 'image') {
      const sheet = sheets.get(name)
      if (!sheet.image) return
      const source = flashing ? sheet.white : sheet[variant]
      ctx.drawImage(source, sx, sy, FRAME_SIZE, frameHeight, left, top, tile, frameHeight * scale)
    }

    // 다리가 있는 주인공 한 장. 버프 중이면 금색 사본을 네 방향으로 한 픽셀씩 밀어 먼저 그려서 테두리를 만든다.
    // 몸 둘레에 빛을 깔면 주인공이 묻혀 안 보여서(J, 2026-12-01) 테두리만 반짝인다.
    function drawHeroFrame(name, source, left, top, flashing, glow, now) {
      if (glow) {
        // 0.25까지만 흐려져서 반짝이는 동안에도 버프가 켜져 있다는 것은 늘 보인다.
        ctx.globalAlpha = 0.625 + 0.375 * Math.sin((now / GLOW_MS) * 2 * Math.PI)
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          drawFrame(name, source, left + dx * scale, top + dy * scale, false, HERO_FRAME_HEIGHT, 'gold')
        }
        ctx.globalAlpha = 1
      }
      drawFrame(name, source, left, top, flashing, HERO_FRAME_HEIGHT)
    }

    function drawSickle(direction, left, top) {
      const { image } = sheets.get('SickleInHand')
      if (!image) return
      const pose = SICKLE_POSES[direction]
      // 90도(홀수 번) 돌리면 가로와 세로가 바뀐다.
      const w = (pose.turns % 2 ? image.height : image.width) * scale
      const h = (pose.turns % 2 ? image.width : image.height) * scale
      ctx.save()
      // 놓일 상자의 한가운데로 옮긴 뒤 돌린다. 가운데를 축으로 해야 돌려도 상자가 그 자리에 있다.
      ctx.translate(left + pose.x * scale + w / 2, top + pose.y * scale + h / 2)
      if (pose.mirror) ctx.scale(-1, 1)
      ctx.rotate((pose.turns * Math.PI) / 2)
      ctx.drawImage(
        image,
        (-image.width * scale) / 2, (-image.height * scale) / 2,
        image.width * scale, image.height * scale,
      )
      ctx.restore()
    }

    // 발밑의 그림자. 몸이 바닥에 떠 보이지 않게 한다. 다른 픽셀 그림과 같은 굵기로 세 줄을 쌓아 타원을 만든다.
    // 보스의 그림자는 밑동에 맞춰 넓고 세 칸의 아래 끝에 놓인다.
    function drawBossShadow(left, top) {
      ctx.fillStyle = 'rgba(12, 6, 20, 0.45)'
      for (const [inset, row] of [[-12, 28], [-15, 29], [-16, 30], [-15, 31]]) {
        ctx.fillRect(left + inset * scale, top + row * scale, (FRAME_SIZE - 2 * inset) * scale, scale)
      }
    }

    function drawShadow(left, top) {
      ctx.fillStyle = 'rgba(12, 6, 20, 0.45)'
      for (const [inset, row] of [[3, 13], [2, 14], [3, 15]]) {
        ctx.fillRect(left + inset * scale, top + row * scale, (FRAME_SIZE - 2 * inset) * scale, scale)
      }
    }

    // 어둠 속 몬스터의 발밑을 비춘다.
    function drawPool(left, top, glow) {
      if (glow === 0) return
      ctx.globalAlpha = glow
      ctx.drawImage(
        poolImage(),
        left + (POOL_CENTER_X - POOL_RADIUS_X) * scale, top + (POOL_CENTER_Y - POOL_RADIUS_Y) * scale,
        POOL_RADIUS_X * 2 * scale, POOL_RADIUS_Y * 2 * scale,
      )
      ctx.globalAlpha = 1
    }

    function drawHero(scene, attacking, now, left, top) {
      const flashing = now - (flashesRef.current.get('player') ?? -Infinity) < FLASH_MS
      // 쓰러진 그림은 앞으로 엎어져 다리가 몸 뒤에 가린 모양이라 다리 없이 칸에 꼭 맞는다.
      if (scene.defeated) {
        drawFrame('Villager3Dead', { sx: 0, sy: 0 }, left, top, false)
        return
      }
      // 발이 칸 바닥에 닿게 머리만큼 올린다.
      const headTop = top - rise
      if (attacking) {
        const direction = scene.channel ? spinDirection(now) : swingRef.current.direction
        // 낫을 먼저 그려야 손이 자루 끝을 덮어서 쥔 것처럼 보인다.
        drawSickle(direction, left, headTop)
        drawHeroFrame('Villager3AttackLegs', attackSource(direction), left, headTop, flashing, scene.glowing, now)
        return
      }
      const { movedAt } = motionsRef.current.get('player')
      drawHeroFrame(
        'Villager3WalkLegs',
        walkSource(
          scene.player.facing, now, movedAt, HERO_FRAME_HEIGHT, idleRow('Villager3WalkLegs', now, 0),
        ),
        left, headTop, flashing, scene.glowing, now,
      )
    }

    function drawMonster(monster, scene, now, left, top, glow) {
      const direction = monsterFacing(monster, scene.player)
      const { movedAt } = motionsRef.current.get(monster.id)
      const lungedFor = now - (lungesRef.current.get(monster.id) ?? -Infinity)
      const lunge = lungeOffset(direction, lungedFor, scale)
      // 돌진과 밀림은 더한다. 맞으면서 때리는 순간에도 둘 다 보여야 한다.
      const knock = knocksRef.current.get(monster.id)
      const pushed = knock ? knockbackOffset(knock.direction, now - knock.start, scale, knock.heavy) : { dx: 0, dy: 0 }
      // 연사 중인 몬스터는 좌우로 떨고 붉은 사본과 번갈아 깜빡인다 — 멀리 선 몸만 보고도 누가 쏘는지 알게 한다.
      const trembling = monster.volley ? (Math.floor(now / TREMBLE_MS) % 2 ? scale : -scale) : 0
      const hot = monster.volley && Math.floor(now / GLARE_MS) % 2
      const dx = lunge.dx + pushed.dx + trembling
      const dy = lunge.dy + pushed.dy
      const flashing = now - (flashesRef.current.get(monster.id) ?? -Infinity) < FLASH_MS
      const name = MONSTER_SHEETS[scene.nameOf(monster)]
      // 돌진하는 동안은 쉬는 자세를 섞지 않는다. 때리는 순간의 몸이 두 가지로 흔들려 보인다.
      const restRow = lungedFor < LUNGE_MS ? 0 : idleRow(name, now, monster.id * IDLE_STAGGER_MS)
      const source = walkSource(direction, now, movedAt, FRAME_SIZE, restRow)
      // 분노한 몬스터는 붉은 사본으로 그린다. 맞아서 번쩍이는 순간은 흰색이 이긴다(drawFrame) — 맞았다는 신호가 더 짧고 급하다.
      drawFrame(name, source, left + dx, top + dy, flashing, FRAME_SIZE, monster.enraged || hot ? 'enraged' : 'image')
      // 하얗게 번쩍이는 동안은 눈도 흰 몸에 묻히는 것이 맞다.
      if (glow > 0 && !flashing) {
        ctx.globalAlpha = glow
        drawFrame(eyesOf(name), source, left + dx, top + dy, false)
        ctx.globalAlpha = 1
      }
    }

    function drawBoss(boss, now, left, top, direction) {
      const { tile: slide } = motionsRef.current.get(boss.id)
      const sliding = now - slide.start < SLIDE_MS
      const lungedFor = now - (lungesRef.current.get(boss.id) ?? -Infinity)
      const pose = bossPose({
        // 흡수 채널도 힘을 모으는 자세로 그린다.
        windup: boss.charge !== null || Boolean(boss.drain),
        slidTiles: sliding ? Math.hypot(slide.to.x - slide.from.x, slide.to.y - slide.from.y) / tile : 0,
        lunging: lungedFor < LUNGE_MS,
      })
      const { name, sx, sy } = bossSource(pose, now)
      const sheet = sheets.get(name)
      if (!sheet.image) return
      const flashing = now - (flashesRef.current.get(boss.id) ?? -Infinity) < FLASH_MS
      // 돌진으로 맞힌 순간에도 사건이 오지만, 이미 미끄러지는 중이라 튀어 나가는 움직임을 얹지 않는다.
      const { dx, dy } = pose === 'charge' ? { dx: 0, dy: 0 } : lungeOffset(direction, lungedFor, scale)
      // 흡수하는 동안은 연사하는 몬스터처럼 좌우로 떤다. 돌진 예고와 같은 자세라 떨림이 둘을 가른다.
      const trembling = boss.drain ? (Math.floor(now / TREMBLE_MS) % 2 ? scale : -scale) : 0
      const draw = (source) => ctx.drawImage(
        source, sx, sy, BOSS_FRAME_SIZE, BOSS_FRAME_SIZE,
        left + bossSpot.left + dx + trembling, top + bossSpot.top + dy,
        BOSS_FRAME_SIZE * bossSpot.pixel, BOSS_FRAME_SIZE * bossSpot.pixel,
      )
      draw(flashing ? sheet.white : sheet.image)
      // 맞아서 번쩍이는 순간은 흰색이 이긴다.
      if (boss.empower > 0 && !flashing) {
        ctx.globalAlpha = empowerTintAlpha(boss.empower)
        draw(sheet.red)
        ctx.globalAlpha = 1
      }
    }

    let frameId
    let last = visualNow(performance.now(), slowFromRef.current, stopsRef.current)
    // 보스를 잡은 뒤 느려지는 동안 숨쉬기·돌진·번쩍임도 같이 느려진다(slowMotion.js).
    function draw(realNow) {
      const now = visualNow(realNow, slowFromRef.current, stopsRef.current)
      const dt = Math.max(0, now - last) / 1000
      last = now
      frameId = requestAnimationFrame(draw)
      // 원점을 격자의 왼쪽 위로 옮겨서, 아래 계산은 늘린 만큼을 몰라도 된다.
      ctx.setTransform(dpr, 0, 0, dpr, 0, headroom * dpr)
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, -headroom, width, height + headroom)

      const scene = sceneRef.current
      const motions = motionsRef.current
      const camera = cameraLeft(motions, heroLeft, now, dpr)
      // 칸의 그려진 자리. 격자·막대와 같은 식(몸의 자리와 카메라를 각각 반올림한 차)이라 어긋나지 않는다.
      const tileAt = (id) => {
        const { x, y } = slideAt(motions.get(id).tile, now)
        return { left: snap(x, dpr) - camera, top: snap(y, dpr) }
      }

      // 무엇을 먼저 그릴지 정하는 앞뒤 값(depth). 작은 것부터 그린다. 아랫줄(앞)의 몸이 윗줄(뒤)의 몸을
      // 가려야 3/4 시점으로 읽힌다. 주인공과 같은 칸의 몬스터는 아래로 내려 서므로 주인공보다 앞이다.
      // 휘두르는 동안은 주인공이 맨 앞이다 — 낫은 옆 칸까지 뻗어서, 그대로면 맞는 몬스터 뒤로 숨는다.
      const attacking = !scene.defeated && (scene.channel !== null || now - swingRef.current.start < ATTACK_MS)
      // 앞뒤는 규칙의 칸이 아니라 그려진 자리로 정한다. 칸으로 정하면 위아래로 걷기 시작하는 순간 앞뒤가 뒤바뀐다.
      const hero = tileAt('player')
      const heroDepth = attacking ? CORRIDOR_HEIGHT : hero.top / tile + 0.25

      // 화면 밖의 몬스터까지 매 프레임 그릴 필요는 없다.
      const placed = []
      for (const monster of scene.monsters) {
        const { left, top } = tileAt(monster.id)
        // 보스는 세 칸짜리라 한 칸 더 나가야 안 보인다.
        const reach = (monster.reach ?? 0) * tile
        if (left < -tile - reach || left > width + reach) continue
        // 같은 칸에 겹친 몸이 비켜 선 만큼. 표가 MonsterStack의 클릭 영역과 같은 bodyOffset으로 정한다.
        const offset = slideAt(motions.get(monster.id).offset, now)
        const bodyLeft = left + Math.round(offset.x)
        const bodyTop = top + Math.round(offset.y)
        const glow = glowStrength(darknessAt((bodyLeft - hero.left) / scale, (bodyTop - hero.top) / scale))
        // 보스는 발이 한 칸 아래에 있어서 그만큼 앞이다. 어둠 속에서도 큰 몸이 보이므로 웅덩이와 눈빛은 없다.
        placed.push({
          monster, bodyLeft, bodyTop,
          depth: (top + offset.y + reach) / tile,
          glow: monster.reach ? 0 : glow,
        })
      }

      // 강해진 보스의 오라. 뒤층은 모든 몸보다 먼저 그려야 옆에 선 주인공을 덮지 않는다.
      const empowered = placed.find(({ monster }) => monster.empower > 0)
      if (empowered) {
        aura.update(empowerAuraIntensity(empowered.monster.empower), dt)
        aura.draw(ctx, 'back', empowered.bodyLeft, empowered.bodyTop, scale)
      }

      // 바닥에 놓이는 것은 어느 몸보다도 먼저 그린다. 웅덩이를 다 그린 뒤에 그림자를 그려야, 옆 몬스터의 빛이
      // 그림자를 지우지 않는다.
      for (const { bodyLeft, bodyTop, glow } of placed) drawPool(bodyLeft, bodyTop, glow)
      drawShadow(hero.left, hero.top)
      for (const { monster, bodyLeft, bodyTop } of placed) {
        if (monster.reach) drawBossShadow(bodyLeft, bodyTop)
        else drawShadow(bodyLeft, bodyTop)
      }

      const bodies = [{
        depth: heroDepth,
        paint: () => drawHero(scene, attacking, now, hero.left, hero.top),
      }]
      for (const { monster, bodyLeft, bodyTop, depth, glow } of placed) {
        if (monster.reach) {
          // 보스 몸 안으로 걸어 들어간 주인공은 앞에 그린다. 큰 몸 뒤로 가면 자기 자리를 놓친다.
          const inside = distanceBetween(monster, scene.player) <= 0
          bodies.push({
            depth: inside ? Math.min(depth, heroDepth - 0.1) : depth,
            paint: () => {
              drawBoss(monster, now, bodyLeft, bodyTop, monsterFacing(monster, scene.player))
              if (monster.empower > 0) aura.draw(ctx, 'front', bodyLeft, bodyTop, scale)
            },
          })
          continue
        }
        const withHero = monster.x === scene.player.x && monster.y === scene.player.y
        bodies.push({
          // 주인공과 같은 칸이면 내려 선 만큼(offset.y) 앞이 된다. 휘두르는 주인공은 맨 앞이라, 그동안 몬스터가
          // 뒤로 깜빡 숨지 않게 같이 올린다.
          depth: attacking && withHero ? heroDepth + 0.25 : depth,
          paint: () => drawMonster(monster, scene, now, bodyLeft, bodyTop, glow),
        })
      }
      // sort는 값이 같은 것의 순서를 바꾸지 않아서, 같은 줄의 몬스터는 id 순서 그대로 그려진다.
      bodies.sort((p, q) => p.depth - q.depth)
      for (const body of bodies) body.paint()
    }
    frameId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frameId)
  }, [width, height, scale, rise, headroom, heroLeft, tile, motionsRef, slowFromRef, stopsRef])

  return (
    <canvas
      ref={canvasRef}
      className="sprite-layer"
      style={{ top: `${-headroom}px`, width: `${width}px`, height: `${height + headroom}px` }}
    />
  )
}

export default SpriteLayer
