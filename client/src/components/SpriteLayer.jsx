// 몸(스프라이트) 층. 주인공과 몬스터를 canvas 하나에 그린다. 칸(DOM)보다 위, 체력 막대보다 아래다.
//
// 이펙트 층(EffectLayer)과 canvas를 나눈 이유: 피해 숫자는 체력 막대보다 위에, 몸은 막대보다 아래에
// 있어야 한다. canvas 한 장은 막대(DOM)의 위나 아래 중 한쪽에만 놓일 수 있다.
//
// 몸의 자리는 상태(player, monsters)에서 그대로 오고, 짧은 동작(공격·돌진·번쩍임)은 사건(events)에서
// 온다. 상태는 "지금 모습"만 담아서 방금 때렸는지는 모르기 때문이다.

import { useEffect, useRef } from 'react'
import { CORRIDOR_HEIGHT } from '../combat/rules.js'
import {
  attackSource,
  bodyOffset,
  directionToward,
  lungeOffset,
  monsterFacing,
  spinDirection,
  walkSource,
  FRAME_SIZE,
  MONSTER_SHEETS,
} from '../sprites.js'

// 주인공이 공격 자세로 서 있는 시간. GCD(1초)보다 훨씬 짧아야 연타할 때마다 휘두르는 게 따로 보인다.
const ATTACK_MS = 220
// 맞았을 때 하얗게 번쩍이는 시간.
const FLASH_MS = 120

// 공격 자세를 취하는 스킬. 쿨기 둘은 휘두르는 동작이 아니라서 뺀다. Whirling Slash는 도는 그림이 따로 있다.
const SWING_SKILLS = ['furiousThrust', 'brutalSwing', 'overheadSlam']

// 주인공과 같은 칸에 선 몬스터를 내리는 길이(아트 픽셀). 그대로 겹치면 몬스터가 주인공 얼굴을 덮는다.
const SHARED_DROP = 5

// 낫을 쥔 자리. 방향마다 낫 그림을 어떻게 돌리고(회전·반전) 프레임 왼쪽 위에서 어디에 놓는가. 팩의 무기
// 그림은 자루가 위, 날이 아래라 "아래"가 원래 그림이다. x, y는 돌린 뒤의 왼쪽 위(아트 픽셀)이고, 자루
// 끝 한 픽셀이 공격 그림의 손 픽셀과 겹치게 잡은 값이다. 오른쪽은 왼쪽의 거울상이다.
const SICKLE_POSES = {
  down: { x: 5, y: 15, turns: 0, mirror: false },
  up: { x: -2, y: -10, turns: 2, mirror: false },
  left: { x: -10, y: 11, turns: 1, mirror: false },
  right: { x: 15, y: 11, turns: 1, mirror: true },
}

const SHEET_NAMES = [
  'Villager3Walk', 'Villager3Attack', 'Villager3Dead', 'SickleInHand',
  ...Object.values(MONSTER_SHEETS),
]

// 파일 이름 → { image, white }. 모듈에 한 번만 두어서 Try again으로 화면이 새로 만들어져도 다시 받지 않는다.
const sheets = new Map()

// 시트를 같은 모양의 흰색으로 칠한 사본. source-in은 "이미 그려진 픽셀 자리에만" 칠하므로 투명한 곳은
// 그대로 남는다. 번쩍일 때마다 만들지 않고 받을 때 한 번 만든다.
function whiten(image) {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

function loadSheets() {
  if (sheets.size > 0) return
  for (const name of SHEET_NAMES) {
    const sheet = { image: null, white: null }
    sheets.set(name, sheet)
    const image = new Image()
    // 다 받은 뒤에만 채운다. 그 전에는 그리는 쪽이 건너뛴다 — 받는 동안에도 클릭과 체력 막대는 DOM이라 움직인다.
    image.onload = () => {
      sheet.image = image
      sheet.white = whiten(image)
    }
    image.src = `/art/sprites/${name}.png`
  }
}

function SpriteLayer({ player, monsters, events, channel, defeated, nameOf, viewLeft, columns, tile, gap }) {
  const canvasRef = useRef(null)

  // 그리기 루프가 읽을 최신 장면. 루프는 한 번 만든 함수가 계속 도는 것이라 props를 직접 보면 처음 값에 머문다.
  const sceneRef = useRef(null)

  // 누가('player' 또는 몬스터 id) → 마지막 자리와 칸을 옮긴 시각.
  const movesRef = useRef(new Map())
  // 누가 → 번쩍이기 시작한 시각, 몬스터 id → 돌진을 시작한 시각.
  const flashesRef = useRef(new Map())
  const lungesRef = useRef(new Map())
  // 주인공이 마지막으로 휘두른 시각과 방향.
  const swingRef = useRef({ start: -Infinity, direction: 'right' })
  // 마지막으로 처리한 사건 번호. 키로 쓴 스킬의 사건은 다음 틱까지 남아서 여러 렌더에 걸쳐 들어온다(EffectLayer와 같다).
  const lastSeqRef = useRef(-1)

  const width = columns * tile + (columns - 1) * gap
  const height = CORRIDOR_HEIGHT * tile + (CORRIDOR_HEIGHT - 1) * gap

  useEffect(() => {
    const now = performance.now()

    const moves = new Map()
    for (const [id, body] of [['player', player], ...monsters.map((m) => [m.id, m])]) {
      const last = movesRef.current.get(id)
      const moved = last && (last.x !== body.x || last.y !== body.y)
      moves.set(id, { x: body.x, y: body.y, movedAt: moved ? now : (last?.movedAt ?? -Infinity) })
    }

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
          const hit = moves.get(event.target) ?? movesRef.current.get(event.target)
          const direction = (hit && directionToward(player, hit)) ?? player.facing
          swingRef.current = { start: now, direction }
        }
        if (event.target === 'player') lungesRef.current.set(event.source, now)
      }
    }

    movesRef.current = moves
    sceneRef.current = { player, monsters, channel, defeated, nameOf, viewLeft }
  })

  useEffect(() => {
    loadSheets()
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')

    // 레티나 대응은 EffectLayer와 같다. 속 크기를 배율만큼 키우고 그릴 때는 CSS 픽셀 단위로 그린다.
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)

    const scale = tile / FRAME_SIZE

    // 시트에서 한 프레임을 오려 (left, top)에 그린다. 번쩍이는 중이면 흰 사본을 쓴다.
    function drawFrame(name, { sx, sy }, left, top, flashing) {
      const sheet = sheets.get(name)
      if (!sheet.image) return
      const source = flashing ? sheet.white : sheet.image
      ctx.drawImage(source, sx, sy, FRAME_SIZE, FRAME_SIZE, left, top, tile, tile)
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

    function drawHero(scene, attacking, now, left, top) {
      const flashing = now - (flashesRef.current.get('player') ?? -Infinity) < FLASH_MS
      if (scene.defeated) {
        drawFrame('Villager3Dead', { sx: 0, sy: 0 }, left, top, false)
        return
      }
      if (attacking) {
        const direction = scene.channel ? spinDirection(now) : swingRef.current.direction
        // 낫을 먼저 그려야 손이 자루 끝을 덮어서 쥔 것처럼 보인다.
        drawSickle(direction, left, top)
        drawFrame('Villager3Attack', attackSource(direction), left, top, flashing)
        return
      }
      const { movedAt } = movesRef.current.get('player')
      drawFrame('Villager3Walk', walkSource(scene.player.facing, now, movedAt), left, top, flashing)
    }

    function drawMonster(monster, scene, now, left, top) {
      const direction = monsterFacing(monster, scene.player)
      const { movedAt } = movesRef.current.get(monster.id)
      const { dx, dy } = lungeOffset(direction, now - (lungesRef.current.get(monster.id) ?? -Infinity))
      const flashing = now - (flashesRef.current.get(monster.id) ?? -Infinity) < FLASH_MS
      drawFrame(
        MONSTER_SHEETS[scene.nameOf(monster)],
        walkSource(direction, now, movedAt),
        left + dx, top + dy, flashing,
      )
    }

    let frameId
    function draw(now) {
      frameId = requestAnimationFrame(draw)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, width, height)

      const scene = sceneRef.current
      const step = tile + gap
      const leftOf = (x) => (x - scene.viewLeft) * step

      // 무엇을 먼저 그릴지 정하는 앞뒤 값(depth). 작은 것부터 그린다. 아랫줄(앞)의 몸이 윗줄(뒤)의 몸을
      // 가려야 3/4 시점으로 읽힌다. 주인공과 같은 칸의 몬스터는 아래로 내려 서므로 주인공보다 앞이다.
      // 휘두르는 동안은 주인공이 맨 앞이다 — 낫은 옆 칸까지 뻗어서, 그대로면 맞는 몬스터 뒤로 숨는다.
      const attacking = !scene.defeated && (scene.channel !== null || now - swingRef.current.start < ATTACK_MS)
      const heroDepth = attacking ? CORRIDOR_HEIGHT : scene.player.y + 0.25

      const bodies = [{
        depth: heroDepth,
        paint: () => drawHero(scene, attacking, now, leftOf(scene.player.x), scene.player.y * step),
      }]
      for (const monster of scene.monsters) {
        const left = leftOf(monster.x)
        // 화면 밖의 몬스터까지 매 프레임 그릴 필요는 없다.
        if (left < -tile || left > width) continue
        // 같은 칸에 겹친 몸은 MonsterStack의 클릭 영역과 같은 순번(id 순)으로 비켜 선다.
        const mates = scene.monsters.filter((m) => m.x === monster.x && m.y === monster.y)
        const offset = bodyOffset(mates.indexOf(monster), mates.length)
        const withHero = monster.x === scene.player.x && monster.y === scene.player.y
        const drop = withHero ? SHARED_DROP * scale : 0
        bodies.push({
          depth: withHero ? heroDepth + 0.25 : monster.y,
          paint: () => drawMonster(monster, scene, now, left + offset, monster.y * step + drop),
        })
      }
      // sort는 값이 같은 것의 순서를 바꾸지 않아서, 같은 줄의 몬스터는 id 순서 그대로 그려진다.
      bodies.sort((p, q) => p.depth - q.depth)
      for (const body of bodies) body.paint()
    }
    frameId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frameId)
  }, [width, height, tile, gap])

  return (
    <canvas
      ref={canvasRef}
      className="sprite-layer"
      style={{ width: `${width}px`, height: `${height}px` }}
    />
  )
}

export default SpriteLayer
