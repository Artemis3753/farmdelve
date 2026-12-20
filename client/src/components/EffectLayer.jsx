// 전투 이펙트 층. 복도(DOM 칸) 위에 투명한 canvas 하나를 겹쳐 놓고, 규칙서가 남긴 사건(state.events)을
// 보고 짧은 그림을 그린다: 스킬 이펙트(pixelfx)와 떠오르는 숫자. 어느 사건에 어느 이펙트인지는 skillEffects.js가
// 정한다. 맞은 몸의 번쩍임은 몸을 그리는 SpriteLayer가 맡는다.
//
// 칸 자체(클릭·대상 테두리·범위 표시)는 그대로 DOM이 맡는다. 이 층은 pointer-events: none이라
// 클릭이 아래 칸으로 그대로 내려간다 — 그림만 얹고 입력은 건드리지 않는다.
//
// 그림은 상태가 아니라 "사건"을 보고 고른다. 상태는 지금 모습만 담아서, 몬스터 hp가 줄었다는 것은
// 알아도 무엇에 얼마나 맞았는지는 모르기 때문이다.

import { useEffect, useRef } from 'react'
import { playSound } from '../audio.js'
import { CORRIDOR_HEIGHT } from '../combat/rules.js'
import { debrisFor, drawDebris } from '../debris.js'
import { cameraLeft, slideAt, snap } from '../motion.js'
import { clearFrame, composite, createFrame, createFx } from '../pixelfx/core/index.js'
import * as critHit from '../pixelfx/fx/impacts/crit-hit.js'
import * as hitSpark from '../pixelfx/fx/impacts/hit-spark.js'
import * as spinSlash from '../pixelfx/fx/melee/spin-slash.js'
import * as swordSlash from '../pixelfx/fx/melee/sword-slash.js'
import * as manaBurst from '../pixelfx/fx/arcane/mana-burst.js'
import * as runeCircle from '../pixelfx/fx/arcane/rune-circle.js'
import * as quake from '../pixelfx/fx/nature/quake.js'
import * as thrust from '../pixelfx/fx/melee/thrust.js'
import * as poof from '../pixelfx/fx/spawn/poof.js'
import * as sproutGather from '../pixelfx/fx/spawn/sprout-gather.js'
import * as collectBurst from '../pixelfx/fx/pickups/collect-burst.js'
import * as bleeding from '../pixelfx/fx/status/bleeding.js'
import * as burning from '../pixelfx/fx/status/burning.js'
import * as rage from '../pixelfx/fx/status/rage.js'
import * as exclamation from '../pixelfx/fx/ui/exclamation.js'
import * as magicMissile from '../pixelfx/fx/projectiles/magic-missile.js'
import { t } from '../i18n.js'
import { soundsFor } from '../sounds.js'
import {
  burstAuraEffect, effectsFor, rageAuraEffect, riftQuakeEffect, riftRuneEffect, spinCue, spinEffect, EFFECT_SCALE,
} from '../skillEffects.js'
import { visualNow } from '../hitStop.js'
import { whiteFirst } from '../whiteFlash.js'
import { FRAME_SIZE, MONSTER_SHEETS, pickupShown, pickupSource } from '../sprites.js'

// skillEffects.js의 이름 → 원본. 묶음(import *)을 통째로 넘기지 않고 쓰는 것만 꺼내 담으면, 안 쓰는 원본의 캐릭터
// 자세(act)가 번들에서 빠진다.
const EFFECTS = {
  thrust: { meta: thrust.meta, create: thrust.create },
  slam: { meta: critHit.meta, create: critHit.create },
  // 호는 처음 잠깐 순백으로 그린다(whiteFlash.js). 휘두르기와 내려치기가 같은 호 원본을 색만 달리 쓴다.
  swing: whiteFirst(swordSlash),
  slamArc: whiteFirst(swordSlash),
  spin: { meta: spinSlash.meta, create: spinSlash.create },
  hit: { meta: hitSpark.meta, create: hitSpark.create },
  poof: { meta: poof.meta, create: poof.create },
  sproutGather: { meta: sproutGather.meta, create: sproutGather.create },
  collect: { meta: collectBurst.meta, create: collectBurst.create },
  bleed: { meta: bleeding.meta, draw: bleeding.draw, drawBack: bleeding.drawBack },
  rageBurst: { meta: manaBurst.meta, create: manaBurst.create },
  rageAura: { meta: rage.meta, draw: rage.draw, drawBack: rage.drawBack },
  enrage: { meta: exclamation.meta, create: exclamation.create },
  burstOrb: { meta: magicMissile.meta, create: magicMissile.create },
  seedShot: { meta: magicMissile.meta, create: magicMissile.create },
  burstAura: { meta: burning.meta, draw: burning.draw, drawBack: burning.drawBack },
  riftQuake: { meta: quake.meta, create: quake.create },
  riftRune: { meta: runeCircle.meta, draw: runeCircle.draw, drawBack: runeCircle.drawBack },
}

// 출혈 이펙트는 몸의 윤곽에서 상처 자리를 찾는다. 원본은 사람 윤곽이라 몬스터 크기의 타원을 대신 넘긴다.
const BLEED_BODY = ovalBody(22, 20)
// 주인공 한 칸(16×20)의 몸. 분노 오라는 여기서 분노 마크(머리 오른쪽 위)와 발밑 균열의 자리를 재고,
// 파열 불꽃은 불이 붙을 자리를 찾는다.
const HERO_BODY = ovalBody(16, 20)

function ovalBody(w, h) {
  const data = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2)
      const dy = (y + 0.5 - h / 2) / (h / 2)
      if (dx * dx + dy * dy <= 1) data[y * w + x] = 1
    }
  }
  return { mask: { w, h, data }, x: -w / 2, y: -h, w, h }
}

// 한 프레임에 흐를 수 있는 가장 긴 시간(초). 탭을 떠났다 오면 이펙트가 건너뛰지 않고 이어진다.
const MAX_STEP = 0.05

// 복도 위아래로 더 그리는 길이(아트 픽셀). 맨 윗줄·아랫줄의 이펙트가 복도 끝에서 잘리지 않게 한다.
// 맨 윗줄에 붙은 보스의 느낌표가 복도 위로 두 칸 반쯤 나가서 세 칸을 둔다.
const MARGIN = FRAME_SIZE * 3

// 숫자 글꼴. HUD와 같은 픽셀 글꼴이다.
const NUMBER_FONT = "'Galmuri11', monospace"

// 길이(밀리초). 틱이 0.1초라, 0.6초짜리 숫자는 6틱 동안 떠 있다 — 연타 중에도 숫자가 읽힐 만큼
// 남고, 다음 숫자들이 쌓여 칸을 덮기 전에 사라지는 길이다.
const NUMBER_MS = 600
const PLAYER_DEATH_MS = 600

// 글꼴의 픽셀 격자(px). 이 배수에서만 픽셀이 또렷하다.
const FONT_GRID = 12

// 숫자 크기(px). steps는 격자의 몇 배인지를 배율 4에서 센 값이다. 지도가 커지면 같이 커지되 격자는 지킨다.
function numberSize(steps, scale) {
  return Math.max(1, Math.round((steps * scale) / 4)) * FONT_GRID
}

// 색. 대상 테두리의 붉은색(#B4402F)과 출혈 줄의 보라(#B15CFF)는 game.css와 같은 값을 쓴다 — 같은 뜻에 같은 색.
// canvas는 CSS 변수를 직접 못 읽어서 여기 숫자로 적는다.
const PLAYER_FLASH = '224, 22, 43'
const HIT_TEXT = '#FFFFFF'
// 회복 숫자. 흰 피해·붉은 치명타·보라 출혈과 한눈에 갈리는 초록이다.
const HEAL_TEXT = '#5CFF7A'
const PLAYER_HIT_TEXT = '#FF6B5A'
// 출혈은 직접 맞힌 게 아니라 틱마다 새는 피해다. 체력 막대가 붉어서 핏빛 숫자는 묻히고 "도트 피해"라는 것도 구분되지
// 않아서, 출혈 줄(game.css .bleed-gauge)과 같은 보라로 바꿨다(2026-12-06 J). 글자도 직접 피해와 같은 크기로 키웠다 —
// 작은 글자는 보라와 만나 더 안 보였다. 크기가 같아도 색으로 갈린다.
const BLEED_TEXT = '#B15CFF'
// 직접 피해의 치명타는 빨강(2026-12-10 J, 전에는 금색). 내가 맞는 피해(PLAYER_HIT_TEXT)보다 진한 빨강이고,
// 숫자가 크고 별이 붙고 몬스터 위에 뜬다.
const CRIT_TEXT = '#FF3B30'

// 치명타 숫자 왼쪽에 붙는 터지는 별(13×12 아트 픽셀, J 결정 2026-12-03). 직접 피해는 빨강, 출혈은 보라 — 숫자 색과
// 짝을 맞춘다. 출혈 별 그림(CritBurstBleed.png)은 핏빛에서 보라로 다시 칠했다(2026-12-06 J). 숫자와 같은 canvas에 그려야 같이 떠오르고 같이 흐려지므로 <img>가 아니라 그림으로 불러 둔다.
const CRIT_ICON_FILES = { direct: 'CritBurst', bleed: 'CritBurstBleed' }
const critIcons = new Map()
let critIconsRequested = false

// 아이콘과 숫자 사이 틈(아트 픽셀).
const CRIT_ICON_GAP = 1

// 바닥 회복템의 새싹 시트. 처치 연기(poof)가 새싹을 덮어서 몸을 그리는 SpriteLayer가 아니라 연기 위인 이 층에서 그린다
// (J 결정, 2026-12-15). 다 받기 전에는 그리지 않는다.
let sproutSheet = null

function loadSproutSheet() {
  if (sproutSheet !== null) return
  const image = new Image()
  image.onload = () => { sproutSheet = image }
  sproutSheet = false
  image.src = '/art/sprites/Sprout.png'
}

function loadCritIcons() {
  if (critIconsRequested) return
  critIconsRequested = true
  for (const [key, file] of Object.entries(CRIT_ICON_FILES)) {
    const image = new Image()
    // 다 받기 전에는 그리는 쪽이 아이콘 없이 숫자만 그린다(SpriteLayer의 시트와 같은 방식).
    image.onload = () => critIcons.set(key, image)
    image.src = `/art/${file}.png`
  }
}

// 사건 하나 → 떠오르는 숫자나 번쩍임 0개 이상. 이들은 복도 좌표(x, y)와 시작 시각만 들고 있고, 화면 위치는
// 매 프레임 그때의 카메라로 계산한다(아래 draw). 그래야 이펙트가 도는 중에 카메라가 움직여도 이펙트가
// 원래 칸에 붙어 있다.
function numbersFor(event, start, positionOf) {
  if (event.type === 'damage') {
    const pos = positionOf(event.target)
    if (!pos) return []
    // 같은 틱에 여러 마리가 한 칸을 때리면 숫자가 정확히 겹쳐 하나로 보인다. 일련번호로 좌우를 조금씩
    // 비켜서 겹친 숫자도 따로 읽히게 한다. 무작위가 아니라 번호로 정해서 같은 사건은 늘 같은 자리다.
    const offset = (event.seq % 3) - 1
    if (event.target === 'player') {
      // 보호막이 다 받아 낸 타격은 0 대신 흡수라고 띄운다.
      const text = event.amount === 0 && event.absorbed > 0 ? t('Absorb') : String(event.amount)
      return [
        { kind: 'number', ...pos, start, duration: NUMBER_MS, offset, text, color: PLAYER_HIT_TEXT, steps: 2 },
      ]
    }
    // 치명타는 큰 글자에 터지는 별을 붙인다(평타 24px → 48px, 출혈 24px → 36px). 직접 피해는 빨강으로 바꾸고,
    // 출혈은 보라 그대로 둔다(J 결정) — 출혈까지 금색이면 출혈 치명타와 직접 치명타가 색으로 구분되지 않는다.
    const critStep = event.crit ? 2 : 0
    if (event.ability === 'bleed') {
      return [
        {
          kind: 'number', ...pos, start, duration: NUMBER_MS, offset, text: String(event.amount),
          color: BLEED_TEXT, steps: event.crit ? 3 : 2, icon: event.crit ? 'bleed' : null,
        },
      ]
    }
    return [
      {
        kind: 'number', ...pos, start, duration: NUMBER_MS, offset, text: String(event.amount),
        color: event.crit ? CRIT_TEXT : HIT_TEXT, steps: 2 + critStep, icon: event.crit ? 'direct' : null,
      },
    ]
  }

  // 보스의 흡수도 회복 숫자로 띄운다. 체력이 가득이라 0이면 띄우지 않는다.
  if (event.type === 'heal' || (event.type === 'drain' && event.amount > 0)) {
    const pos = positionOf(event.type === 'drain' ? event.source : event.target)
    if (!pos) return []
    return [
      { kind: 'number', ...pos, start, duration: NUMBER_MS, offset: 0, text: `+${event.amount}`, color: HEAL_TEXT, steps: 3 },
    ]
  }

  if (event.type === 'death' && event.target === 'player') {
    return [{ kind: 'flash', ...positionOf('player'), start, duration: PLAYER_DEATH_MS, color: PLAYER_FLASH }]
  }

  return []
}

// 같은 순간에 한 칸에서 뜨는 숫자가 여럿이면 한 줄에 세 개씩 격자로 벌린다. 몬스터가 겹칠 수 있게 된 뒤로
// 범위기 한 번에 숫자 여덟 개가 한 칸에 뜨는데, 일련번호로 비키는 것(글자 크기의 절반)은 두 자리 숫자의 폭(약 20px)보다
// 좁아서 하나도 읽히지 않았다(2026-11-30 화면 확인). 몸의 자리를 따라가지 않는 것도 같은 이유다 — 몸
// 간격은 5~10px이다. 숫자가 하나뿐인 칸은 건드리지 않는다.
function spreadNumbers(effects) {
  const byTile = new Map()
  for (const e of effects) {
    if (e.kind !== 'number') continue
    // 자리가 소수(미끄러지는 중)일 수 있어서 가까운 칸으로 묶는다.
    const key = `${Math.round(e.x)},${Math.round(e.y)}`
    byTile.set(key, [...(byTile.get(key) ?? []), e])
  }
  for (const numbers of byTile.values()) {
    if (numbers.length === 1) continue
    const columns = Math.min(numbers.length, 3)
    // 격자는 무리에서 가장 큰 글자를 기준으로 잡는다. 숫자마다 제 글자 크기로 벌리면, 48px 치명타 옆의 24px 숫자가
    // 절반 간격만 비켜서 치명타에 덮인다.
    const gridSteps = Math.max(...numbers.map((e) => e.steps))
    // offset 1이 글자 크기의 절반이라 4면 글자 크기의 2배 — 세 자리 숫자가 서로 닿지 않는 간격이다. 아이콘이 붙은
    // 숫자가 끼면 별 폭(글자 하나 남짓)만큼 더 벌려 6(3배)으로 한다.
    const spacing = numbers.some((e) => e.icon) ? 6 : 4
    numbers.forEach((e, i) => {
      e.offset = ((i % 3) - (columns - 1) / 2) * spacing
      e.row = Math.floor(i / 3)
      e.gridSteps = gridSteps
    })
  }
  return effects
}

function EffectLayer({ events, monsters, nameOf, player, pickups, channel, tick, raging, bursting, rift, motionsRef, slowFromRef, stopsRef, width, heroLeft, tile }) {
  const canvasRef = useRef(null)
  // 지금 도는 이펙트 목록. 그리기는 React 렌더가 아니라 requestAnimationFrame이 하므로, 바뀌어도
  // 화면을 다시 렌더할 필요가 없는 ref에 둔다.
  const effectsRef = useRef([])
  // 지금 도는 스킬 이펙트 목록. 하나는 { spec, fx, wait }이고 wait는 시작까지 남은 시간(초)이다.
  const skillsRef = useRef([])
  // 마지막으로 돌린 고리의 번호(spinCue). 같은 고리를 렌더마다 다시 돌리지 않는다.
  const lastSpinRef = useRef(null)
  // 지금 켜져 있는 분노 오라(skillsRef 안의 한 항목). 버프가 끝나면 이것을 멈춘다.
  const auraRef = useRef(null)
  // 지금 켜져 있는 파열 불꽃(skillsRef 안의 한 항목). 디버프가 끝나면 이것을 멈춘다.
  const burstAuraRef = useRef(null)
  // 지금 켜져 있는 균열의 { endTick, rune }(rune은 skillsRef 안의 룬 고리). endTick은 균열이 켜진 번호표 구실을 한다 —
  // 다른 번호가 오면 새 균열이다. 균열이 끝나면 고리를 멈춘다.
  const riftRef = useRef(null)
  // 마지막으로 이펙트를 만든 사건 번호. 키로 쓴 스킬의 사건은 다음 틱까지 state에 남아서, 그 사이
  // 다른 이유로 다시 렌더되면 같은 사건이 또 들어온다. 이 번호보다 큰 사건만 그려서 두 번 그리지 않는다.
  // "Try again"은 DungeonRun을 새로 만들어서 이 ref도 같이 -1로 돌아가고, 번호도 0부터 다시 센다.
  const lastSeqRef = useRef(-1)
  // 몬스터 id → 시트 이름. 죽은 몬스터는 죽는 사건이 온 상태에서 이미 목록에서 지워져 있어서, 살아 있을 때 적어 둔다
  // (파편 색을 시트로 고른다).
  const sheetsRef = useRef(new Map())
  // 지금 바닥에 있는 회복템과 틱. 그리기 루프는 렌더가 아니라 rAF라서 ref로 읽는다.
  const floorRef = useRef({ pickups, tick })

  const height = CORRIDOR_HEIGHT * tile
  const margin = (MARGIN * tile) / FRAME_SIZE

  useEffect(() => {
    floorRef.current = { pickups, tick }
  }, [pickups, tick])

  useEffect(() => {
    for (const monster of monsters) sheetsRef.current.set(monster.id, MONSTER_SHEETS[nameOf(monster)])
  }, [monsters, nameOf])

  // 새 사건 → 새 이펙트. ref를 고치는 일이라 렌더 중이 아니라 effect에서 한다(렌더는 몇 번이고 다시
  // 불릴 수 있어서, 렌더 중에 고치면 같은 일이 여러 번 일어날 수 있다).
  useEffect(() => {
    const now = visualNow(performance.now(), slowFromRef.current, stopsRef.current)
    // 규칙의 칸이 아니라 그려진 자리에 띄운다 — 걷는 중에 맞으면 칸은 몸보다 한 칸 앞일 수 있다. 움직임
    // 표에는 방금 죽어 상태에서 지워진 몬스터도 남아 있어서 터질 자리도 여기서 나온다.
    const positionOf = (id) => {
      const motion = motionsRef.current.get(id)
      if (!motion) return undefined
      const { x, y } = slideAt(motion.tile, now)
      return { x: x / tile, y: y / tile }
    }

    const fresh = events.filter((event) => event.seq > lastSeqRef.current)
    if (fresh.length > 0) lastSeqRef.current = fresh.at(-1).seq

    effectsRef.current.push(...spreadNumbers(fresh.flatMap((event) => numbersFor(event, now, positionOf))))
    // 파편은 바닥에 깔리는 것이라 맨 앞(unshift)에 넣어 먼저 그린다 — 뒤에 push되는 숫자가 파편에 가려지지 않는다.
    effectsRef.current.unshift(...fresh.flatMap((event) => debrisFor(event, now, positionOf, sheetsRef.current.get(event.target))))

    // 소리도 여기서 낸다. 같은 사건을 두 번 세지 않는 장부(lastSeqRef)와 고리의 번호(lastSpinRef)가 여기 있어서,
    // 다른 곳에서 내면 같은 장부를 하나 더 들어야 한다.
    for (const name of soundsFor(fresh)) playSound(name)

    const artPositionOf = (id) => {
      const pos = positionOf(id)
      return pos && { x: pos.x * FRAME_SIZE, y: pos.y * FRAME_SIZE }
    }
    const specs = effectsFor(fresh, player, artPositionOf)
    const cue = spinCue(channel, tick)
    if (cue !== null && cue !== lastSpinRef.current) {
      lastSpinRef.current = cue
      specs.push(spinEffect())
      playSound('spin')
    }
    // 오라는 사건이 아니라 상태(버프가 도는가)를 따른다. 켜질 때 한 번 만들고, 꺼지면 멈춰서 0.3초에 걸쳐 사라진다.
    if (raging && !auraRef.current) {
      const spec = rageAuraEffect()
      const options = { x: spec.x, y: spec.y, actor: HERO_BODY, ...spec.options }
      auraRef.current = { spec, fx: createFx(EFFECTS[spec.effect], options), wait: 0 }
      skillsRef.current.push(auraRef.current)
    } else if (!raging && auraRef.current) {
      auraRef.current.fx.stop()
      auraRef.current = null
    }
    // 불꽃은 사건이 아니라 상태(디버프가 걸려 있는가)를 따른다. 걸릴 때 한 번 만들고, 끝나면 멈춰서 잦아든다.
    if (bursting && !burstAuraRef.current) {
      const spec = burstAuraEffect()
      const options = { x: spec.x, y: spec.y, scale: EFFECT_SCALE, actor: HERO_BODY, ...spec.options }
      burstAuraRef.current = { spec, fx: createFx(EFFECTS[spec.effect], options), wait: 0 }
      skillsRef.current.push(burstAuraRef.current)
    } else if (!bursting && burstAuraRef.current) {
      burstAuraRef.current.fx.stop()
      burstAuraRef.current = null
    }

    // 균열도 사건이 아니라 상태(Tilling이 켜져 있는가)를 따른다. 켜진 순간 땅이 한 번 갈라지고 룬 고리가 돌기 시작하며,
    // 끝나면 고리를 멈춘다. 시전 사건에 묶지 않은 이유는 고리와 같은 자리(state.tilling)에서 두 이펙트가 나와야 해서다.
    const riftOn = rift !== null
    if (riftOn && riftRef.current?.endTick !== rift.endTick) {
      riftRef.current?.rune.fx.stop()
      const start = (spec) => {
        const options = { x: spec.x, y: spec.y, scale: EFFECT_SCALE, ...spec.options }
        const skill = { spec, fx: createFx(EFFECTS[spec.effect], options), wait: 0 }
        skillsRef.current.push(skill)
        return skill
      }
      start(riftQuakeEffect(rift))
      riftRef.current = { endTick: rift.endTick, rune: start(riftRuneEffect(rift)) }
    } else if (!riftOn && riftRef.current) {
      riftRef.current.rune.fx.stop()
      riftRef.current = null
    }

    for (const spec of specs) {
      const options = { x: spec.x, y: spec.y, scale: EFFECT_SCALE, actor: BLEED_BODY, ...spec.options }
      const fx = createFx(EFFECTS[spec.effect], options)
      if (spec.skip > 0) fx.update(spec.skip)
      skillsRef.current.push({ spec, fx, wait: spec.delay, sounded: false })
    }
  }, [events, player, channel, tick, raging, bursting, rift, motionsRef, slowFromRef, stopsRef, tile])

  // canvas 크기와 그리기 루프.
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    loadCritIcons()
    loadSproutSheet()

    // 화면 1px에 실제 화소가 2~3개인 디스플레이(레티나)에서는 canvas를 CSS 크기 그대로 만들면 늘려
    // 그려져 글자가 흐려진다. 속 크기를 배율만큼 키우고, 그릴 때는 CSS 픽셀 단위로 그리게 배율을 건다.
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    const scale = tile / FRAME_SIZE
    canvas.height = Math.round((height + margin * 2) * dpr)

    // pixelfx는 작은 그림 한 장(아트 픽셀 하나가 화소 하나)에 그리고, 그것을 배율만큼 키워 canvas에 얹는다.
    // 카메라가 픽셀 중간에 있을 때 가장자리가 비지 않게 가로로 한 화소 더 둔다.
    const frame = createFrame(Math.ceil(width / scale) + 1, CORRIDOR_HEIGHT * FRAME_SIZE + MARGIN * 2, 0, -MARGIN)
    const art = document.createElement('canvas')
    art.width = frame.w
    art.height = frame.h
    const artCtx = art.getContext('2d')
    const pixels = artCtx.createImageData(frame.w, frame.h)

    // 스킬 이펙트를 dt초 흘리고 그린다.
    function drawSkills(now, dt, camera) {
      for (const skill of skillsRef.current) {
        const { spec, fx } = skill
        const step = Math.max(0, dt - skill.wait)
        skill.wait = Math.max(0, skill.wait - dt)
        if (step > 0) fx.update(step * spec.speed)
        if (spec.stopAfter !== null && fx.t >= spec.stopAfter) fx.stop()
        // 그림에 맞춰 나는 소리(구슬이 닿는 순간). 이펙트의 시계를 따르므로 보스를 잡은 뒤 느려질 때도 그림과 맞는다.
        if (spec.sound && !skill.sounded && fx.t >= spec.soundAt) {
          skill.sounded = true
          playSound(spec.sound)
        }
        const motion = spec.body === null ? null : motionsRef.current.get(spec.body)
        if (motion) {
          const { x, y } = slideAt(motion.tile, now)
          fx.options.x = x / scale + spec.x
          fx.options.y = y / scale + spec.y
        }
      }
      skillsRef.current = skillsRef.current.filter(({ fx }) => !fx.done())
      if (skillsRef.current.length === 0) return

      clearFrame(frame)
      frame.ox = Math.floor(camera / scale)
      for (const { fx, wait } of skillsRef.current) if (wait === 0) fx.draw(frame)
      composite(frame, pixels.data, null)
      artCtx.putImageData(pixels, 0, 0)
      ctx.drawImage(art, frame.ox * scale - camera, -margin, frame.w * scale, frame.h * scale)
    }

    // 바닥 회복템. 이펙트(연기)를 그린 다음, 숫자 앞에 그려서 연기에 가리지 않고 숫자도 새싹에 묻히지 않게 한다.
    function drawPickups(now, camera) {
      if (!sproutSheet) return
      const { pickups: lying, tick: nowTick } = floorRef.current
      for (const pickup of lying) {
        if (!pickupShown(pickup, nowTick)) continue
        const left = snap(pickup.x * tile, dpr) - camera
        if (left < -tile || left > width) continue
        const { sx, sy } = pickupSource(now, pickup.id)
        ctx.drawImage(sproutSheet, sx, sy, FRAME_SIZE, FRAME_SIZE, left, snap(pickup.y * tile, dpr), tile, tile)
      }
    }

    let frameId
    // 시각은 모두 slowedNow를 거친다. 보스를 잡은 뒤 느려지는 동안 진행도와 dt가 같이 줄어 이펙트가 느리게 돈다.
    let last = visualNow(performance.now(), slowFromRef.current, stopsRef.current)
    function draw(realNow) {
      const now = visualNow(realNow, slowFromRef.current, stopsRef.current)
      // canvas 크기를 바꾸면 변환과 설정이 초기화되므로, 매 프레임 처음에 다시 건다.
      // 원점을 복도의 왼쪽 위로 옮겨서, 아래 계산은 늘린 길이를 몰라도 된다.
      ctx.setTransform(dpr, 0, 0, dpr, 0, margin * dpr)
      // 픽셀 아트를 배율만큼 키워 그릴 때 뭉개지지 않게 한다.
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, -margin, width, height + margin * 2)

      const camera = cameraLeft(motionsRef.current, heroLeft, now, dpr)
      // 숫자보다 먼저 그려서 숫자가 이펙트에 묻히지 않게 한다.
      drawSkills(now, Math.min(MAX_STEP, Math.max(0, (now - last) / 1000)), camera)
      last = now
      drawPickups(now, camera)
      effectsRef.current = effectsRef.current.filter((e) => now - e.start < e.duration)

      for (const e of effectsRef.current) {
        // 0 → 1로 가는 진행도. 시작 시각과 now는 둘 다 slowedNow를 거친 같은 시계다.
        const t = Math.max(0, (now - e.start) / e.duration)
        const left = e.x * tile - camera
        const top = e.y * tile

        if (e.kind === 'flash') {
          ctx.fillStyle = `rgba(${e.color}, ${(e.alpha ?? 0.8) * (1 - t)})`
          ctx.fillRect(left, top, tile, tile)
        } else if (e.kind === 'debris') {
          drawDebris(ctx, e, now - e.start, left, top, scale, dpr)
        } else if (e.kind === 'number') {
          const size = numberSize(e.steps, scale)
          ctx.font = `700 ${size}px ${NUMBER_FONT}`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.lineJoin = 'round'
          ctx.lineWidth = 4
          ctx.globalAlpha = 1 - t * t
          const grid = numberSize(e.gridSteps ?? e.steps, scale)
          const icon = e.icon ? critIcons.get(e.icon) : undefined
          // 별까지 합친 폭의 가운데가 칸 가운데에 오도록 숫자를 별 폭의 절반만큼 오른쪽으로 민다.
          const iconWidth = icon ? (CRIT_ICON_GAP + icon.width) * scale : 0
          const cx = left + tile / 2 + e.offset * grid * 0.5 + iconWidth / 2
          // 칸 가운데에서 시작해 한 칸의 0.6만큼 떠오른다.
          const cy = top + tile / 2 - tile * 0.6 * t - (e.row ?? 0) * grid
          if (icon) {
            // 별은 숫자 왼쪽 끝에서 한 아트 픽셀 띄우고, 세로는 cy보다 한 아트 픽셀 위에 둔다. middle 기준선의 cy는
            // 숫자 잉크의 가운데가 아니다 — Galmuri11 Bold 숫자는 cy 위로 0.56em, 아래로 0.36em이라 잉크 가운데가
            // 약 0.1em(48px에서 5px) 위에 있다(시안 스크립트에서 잰 값).
            const textWidth = ctx.measureText(e.text).width
            const x = Math.round(cx - textWidth / 2 - iconWidth)
            const y = Math.round(cy - (icon.height / 2 + 1) * scale)
            ctx.drawImage(icon, x, y, icon.width * scale, icon.height * scale)
          }
          // 어두운 테두리를 먼저 그린다. 밝은 칸·어두운 칸·흰 번쩍임 어디 위에서도 숫자가 읽히게 하려는 것이다.
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
          ctx.strokeText(e.text, cx, cy)
          ctx.fillStyle = e.color
          ctx.fillText(e.text, cx, cy)
          ctx.globalAlpha = 1
        }
      }

      // 이펙트가 없어도 루프는 계속 돈다. 빈 canvas를 지우는 일은 싸고, 이펙트가 생길 때마다 루프를
      // 켜고 끄는 장부를 따로 두지 않아도 된다.
      frameId = requestAnimationFrame(draw)
    }
    frameId = requestAnimationFrame(draw)

    // 화면을 떠나면 루프를 끈다. 안 끄면 사라진 canvas에 계속 그리고, StrictMode의 "등록 → 정리 →
    // 다시 등록"에서 루프가 두 개가 된다.
    return () => cancelAnimationFrame(frameId)
  }, [width, height, margin, heroLeft, tile, motionsRef, slowFromRef, stopsRef])

  return (
    <canvas
      ref={canvasRef}
      className="effect-layer"
      style={{ top: `${-margin}px`, width: `${width}px`, height: `${height + margin * 2}px` }}
    />
  )
}

export default EffectLayer
