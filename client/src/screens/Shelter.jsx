import { useState } from 'react'
import { playSound } from '../audio.js'
import CraftPanel from '../components/CraftPanel.jsx'
import ItemIcon from '../components/ItemIcon.jsx'
import SignFace from '../components/SignFace.jsx'
import Tooltip from '../components/Tooltip.jsx'
import { crestGrade, gearGrade } from '../grades.js'
import { gearStats, sheetDiff, sheetStats } from '../stats.js'
import { gearTooltip, stackTooltip } from '../tooltips.js'
import { useHover } from '../useHover.js'
import { useScale } from '../useScale.js'
// 러그 위의 주인공은 홈 화면의 .avatar를 그대로 쓴다(그림자·숨쉬기 박자가 같아야 해서).
import './home.css'
import './shelter.css'
import { t } from '../i18n.js'

// 좌표는 전부 시안의 360×200 창을 기준으로 한 아트 px이다. 방 그림(art/shelter/Room.png)은 그보다 크고, margin은
// 창의 왼쪽·위로 나간 폭이다.
const PICTURE = { width: 544, height: 352, marginLeft: 92, marginTop: 76 }

// 배율을 정할 때 재는 영역. 중요한 것(간판부터 궤짝 바닥까지)이 x 16..343, y 13..187에 다 들어 있다.
const FIT_ART = { width: 344, height: 176 }
const FIT_LEFT = 8
const FIT_TOP = 12

// 옷장 칸(22×19)의 왼쪽 위. 무기·모자·신발이 거울 왼쪽, 상의·하의가 오른쪽이다.
const WARDROBE = {
  weapon: [27, 40],
  head: [27, 62],
  feet: [27, 84],
  chest: [99, 40],
  legs: [99, 62],
}

// 궤짝 속 가방 칸(18×18), 10×3.
const bagCell = (i) => [141 + 20 * (i % 10), 119 + 19 * Math.floor(i / 10)]

// 선반의 재료 칸(18×23), 7×2. 문장이 둘 늘면서 6×2에서 넓혔다(2026-12-16). 램프 탁자와 옆벽 사이에 넣느라 칸을 붙였다.
const materialCell = (i) => [220 + 18 * (i % 7), 39 + 25 * Math.floor(i / 7)]

// 선반에 놓는 순서. DB 순서(문장이 먼저)를 따르지 않고 시안대로 씨앗 → 문장 → 작물 → 정제 철뿌리로 놓는다.
const MATERIALS = [
  'Wheat Seed', 'Potato Seed', 'Chili Pepper Seed', 'Ironroot Seed', 'Seed Crest', 'Sprout Crest',
  'Harvest Crest', 'Heirloom Crest', 'Prize Crest', 'Wheat', 'Potato', 'Chili Pepper', 'Ironroot', 'Refined Ironroot',
]

// 거처. 옷장(장착한 다섯 개)·선반(재료)·궤짝(가방)이 한 방에 있다. 장비 이름은 칸에 쓰지 않고, 가리키면 툴팁으로
// 나온다. 선반 밑 명판에는 거절 메시지와 버리기 확인만 나온다.
//
// 장착은 왼쪽 클릭이다(J 결정 2026-12-01). 우클릭은 화면에 설명 문장이 있어야 알 수 있었다.
function Shelter({ templates, player, onPlayerChange, onLeave }) {
  const [message, setMessage] = useState(null)
  const [cooking, setCooking] = useState(false)
  // 가리키고 있는 칸. 장비가 아니라 칸을 기억한다 — 장착하면 그 칸에 다른 장비가 밀려 들어오는데,
  // 툴팁은 지금 그 칸에 있는 것을 보여야 하기 때문이다. { slot: 'head' }, { bag: 3 } 또는 { stack: 'Wheat' }.
  const [hover, bind] = useHover()
  // Trash 모드. 켜 두면 가방 칸 클릭이 장착 대신 버리기 확인이 된다. 버리기는 되돌릴 수 없고 장비는 다시 못 얻어서,
  // 평소의 왼쪽 클릭(장착)이 실수로 버리기가 되지 않게 모드로 가른다.
  const [trashing, setTrashing] = useState(false)
  // 버리기 확인을 기다리는 장비. 같은 칸을 한 번 더 눌러야 실제로 버려진다.
  const [confirmingId, setConfirmingId] = useState(null)

  const templateOf = (gear) =>
    templates.gear.find((t) => t.gearTemplateId === gear.gearTemplateId)

  const label = (gear) => {
    const template = templateOf(gear)
    return `${t(template.name)}${gear.upgradeLevel > 0 ? ` +${gear.upgradeLevel}` : ''}`
  }

  const gearIn = (slot) => player.gear.find((g) => g.gearInstanceId === player.equipped[slot])

  // 다섯 칸 어디에도 들어 있지 않은 장비가 곧 가방에 있는 것이다. 가방 테이블이
  // 따로 없는 설계가 화면에서는 이 한 줄로 나타난다.
  //
  // Set은 "있는지 없는지"만 빠르게 묻는 자료구조다. 배열로 두고 includes를
  // 써도 되지만, 장비가 늘어나면 매번 훑게 된다.
  const equippedIds = new Set(Object.values(player.equipped))
  const bagGear = player.gear.filter((g) => !equippedIds.has(g.gearInstanceId))

  // 확인 대기 중인 장비가 아직 가방에 있을 때만 쓴다(장착되었거나 이미 버려졌으면 대기는 무의미하다).
  const confirmingGear = bagGear.find((g) => g.gearInstanceId === confirmingId)
  const plateText = message ?? (trashing && confirmingGear ? t('Discard {name}?', { name: label(confirmingGear) }) : null)

  const pointed = hover?.what
  const pointedGear = pointed?.slot ? gearIn(pointed.slot) : bagGear[pointed?.bag]
  // 가방 장비는 같은 칸에 끼운 것과 비교한다. 버리기 확인 중인 장비는 상자가 확인 문구를 가리므로 띄우지 않는다.
  let tip = null
  if (pointed?.stack) tip = stackTooltip(pointed.stack, player, templates)
  else if (pointedGear && !(trashing && pointedGear === confirmingGear)) {
    const compareTo = pointed.slot ? null : gearIn(templateOf(pointedGear).slot)
    tip = gearTooltip(pointedGear, compareTo, templates)
  }

  function toggleTrash() {
    setTrashing(!trashing)
    setConfirmingId(null)
    setMessage(null)
  }

  // 가방 칸 클릭. Trash 모드에서는 첫 클릭이 확인 대기, 같은 칸의 두 번째 클릭이 버리기다.
  function handleBagClick(gearInstanceId) {
    if (!trashing) return handleEquip(gearInstanceId)

    setMessage(null)
    if (confirmingId === gearInstanceId) return handleDiscard(gearInstanceId)
    setConfirmingId(gearInstanceId)
  }

  // 다른 칸을 가리키면 지난 거절 메시지는 치운다. 그 메시지는 이전 장비의 것이다.
  function point(where) {
    const handlers = bind(where)
    const show = (event) => {
      setMessage(null)
      handlers.onPointerEnter(event)
    }
    return { ...handlers, onPointerEnter: show, onFocus: show }
  }

  async function handleEquip(gearInstanceId) {
    setMessage(null)

    try {
      const res = await fetch(`/api/gear/${gearInstanceId}/equip`, {
        method: 'PUT',
      })
      const data = await res.json()

      if (!res.ok) {
        playSound('reject')
        setMessage(t('Rejected: {reason}', { reason: data.reason }))
        return
      }

      // 서버는 바뀐 칸 하나만 알려준다 — { slot, gearInstanceId }.
      //
      // equipped의 그 칸만 갈아끼운다. 어느 칸인지는 data.slot이 말해주는데,
      // 그 값을 키로 쓰려면 점 표기법이 아니라 대괄호가 필요하다.
      //
      // 원래 그 칸에 있던 장비는 지울 필요가 없다. 덮이는 순간 equippedIds에서
      // 빠지고, 위의 filter가 그것을 가방으로 옮겨 그린다.
      onPlayerChange((prev) => ({
        ...prev,
        equipped: { ...prev.equipped, [data.slot]: data.gearInstanceId },
      }))
      playSound('equip')
    } catch (err) {
      playSound('reject')
      setMessage(t('Request failed: {message}', { message: err.message }))
    }
  }

  async function handleDiscard(gearInstanceId) {
    setMessage(null)
    setConfirmingId(null)

    try {
      const res = await fetch(`/api/gear/${gearInstanceId}`, { method: 'DELETE' })
      const data = await res.json()

      if (!res.ok) {
        playSound('reject')
        setMessage(t('Rejected: {reason}', { reason: data.reason }))
        return
      }

      // 서버가 지운 번호만 알려 준다. 장착 칸은 건드리지 않는다 — 장착 중인 장비는 서버가 거절하므로
      // 버려진 것은 항상 가방에 있던 장비다.
      onPlayerChange((prev) => ({
        ...prev,
        gear: prev.gear.filter((g) => g.gearInstanceId !== data.gearInstanceId),
      }))
      playSound('discard')
    } catch (err) {
      playSound('reject')
      setMessage(t('Request failed: {message}', { message: err.message }))
    }
  }

  const sheet = sheetStats(gearStats(player, templates))
  const percent = (ratio) => `${(ratio * 100).toFixed(1)}%`
  // 가방 장비를 가리키는 동안에는 끼웠을 때 달라지는 만큼을 값 옆에 적는다.
  const diff = pointed?.bag !== undefined && pointedGear ? sheetDiff(player, templates, pointedGear) : {}
  const statRows = [
    ['Power', sheet.power, diff.power],
    ['Attack', sheet.attackPower, diff.attackPower],
    ['Crit', percent(sheet.critChance), diff.critChance, percent],
    ['HP', sheet.maxHp, diff.maxHp],
    ['Armor', `${sheet.armor} (${Math.round(sheet.reduction * 100)}%)`, diff.armor],
  ]

  const { scale, width, height } = useScale(FIT_ART)
  const stageWidth = Math.max(width, FIT_ART.width * scale)
  const stageHeight = Math.max(height, FIT_ART.height * scale)
  // 내림은 픽셀 그림이 반 픽셀에 걸리지 않게 하려는 것이다.
  const left = Math.floor((stageWidth - FIT_ART.width * scale) / 2) - FIT_LEFT * scale
  const top = Math.floor((stageHeight - FIT_ART.height * scale) / 2) - FIT_TOP * scale

  // 아트 px 사각형 → 화면 px.
  const place = (x, y, w, h) => ({
    left: x * scale,
    top: y * scale,
    width: w * scale,
    height: h * scale,
  })

  // 강화 단계 꼬리표. +10은 넓은 판(13px), +1..+9는 좁은 판(11px, 그림 안에서 이미 오른쪽에 붙어 있다).
  const levelTag = (key, level, x, y) =>
    level > 0 && (
      <span key={key} className={`shelter-tag${level > 9 ? ' shelter-tag-wide' : ''} ${gearGrade(level) ?? ''}`} style={place(x, y, 13, 7)}>
        +{level}
      </span>
    )

  return (
    <>
      <div className="shelter">
        <div
          className="shelter-stage"
          style={{
            '--scale': scale,
            width: stageWidth,
            height: stageHeight,
            // 12px의 배수에서만 글꼴의 픽셀이 또렷하다. 두 크기 모두 대장간과 같다.
            fontSize: 12 * Math.max(2, Math.floor(scale / 2)),
            '--small-font': `${12 * Math.max(1, Math.floor(scale / 2))}px`,
            backgroundSize: `${PICTURE.width * scale}px ${PICTURE.height * scale}px`,
            backgroundPosition: `${left - PICTURE.marginLeft * scale}px ${top - PICTURE.marginTop * scale}px`,
          }}
        >
          <div className="shelter-room" style={{ left, top }}>
            {/* 거울 속 주인공. 러그 위의 주인공과 같은 1.2초 박자로 숨쉰다. */}
            <div className="shelter-mirror" style={place(58, 54, 32, 40)} />

            {/* 옷장은 장착된 것을 보여 주기만 한다. 벗기는 기능이 아직 없어서 누를 것이 없다. */}
            {Object.entries(WARDROBE).map(([slot, [x, y]]) => {
              const g = gearIn(slot)
              return (
                <div
                  key={slot}
                  className="shelter-slot"
                  style={place(x, y, 22, 19)}
                  {...point({ slot })}
                >
                  <ItemIcon of={slot} className={g ? gearGrade(g.upgradeLevel) : 'shelter-dim'} style={place(3, 1, 16, 16)} />
                </div>
              )
            })}

            {Array.from({ length: 30 }, (_, i) => {
              const g = bagGear[i]
              const [x, y] = bagCell(i)

              if (!g) return <div key={i} className="shelter-cell" style={place(x, y, 18, 18)} />

              return (
                <button
                  key={i}
                  type="button"
                  className={`shelter-cell${confirmingId === g.gearInstanceId ? ' shelter-armed' : ''}`}
                  style={place(x, y, 18, 18)}
                  onClick={() => handleBagClick(g.gearInstanceId)}
                  {...point({ bag: i })}
                  aria-label={label(g)}
                >
                  <ItemIcon of={templateOf(g).slot} className={gearGrade(g.upgradeLevel)} style={place(1, 1, 16, 16)} />
                </button>
              )
            })}

            {MATERIALS.map((name, i) => {
              const stack = templates.stacks.find((s) => s.name === name)
              const amount = player.stacks.find((s) => s.stackTemplateId === stack?.stackTemplateId)?.amount ?? 0
              const [x, y] = materialCell(i)
              return (
                <div key={name} className="shelter-material" style={place(x, y, 18, 23)} {...point({ stack: name })}>
                  <ItemIcon of={name} className={amount > 0 ? crestGrade(name) : 'shelter-dim'} style={place(1, 0, 16, 16)} />
                  <span className={`shelter-count${amount > 0 ? '' : ' shelter-zero'}`} style={place(1, 15, 16, 7)}>
                    {amount}
                  </span>
                </div>
              )
            })}

            {/* 꼬리표는 칸과 테두리보다 뒤에 그린다. 아래 칸의 테두리를 2px 덮는 것이 맞는 모양이다. */}
            {Object.entries(WARDROBE).map(([slot, [x, y]]) => levelTag(slot, gearIn(slot)?.upgradeLevel, x + 8, y + 14))}
            {bagGear.slice(0, 30).map((g, i) => {
              const [x, y] = bagCell(i)
              return levelTag(g.gearInstanceId, g.upgradeLevel, x + 5, y + 13)
            })}

            <div className="avatar" data-facing="up" style={place(66, 110, 16, 20)} />

            {/* 러그 아래쪽과 Leave 버튼 사이의 빈 바닥. */}
            <dl className="shelter-stats" style={place(29, 133, 92, 38)}>
              {statRows.map(([label, value, change, format = String]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>
                    {value}
                    {change !== undefined && (
                      <span className={change > 0 ? 'tooltip-up' : 'tooltip-down'}>{change > 0 ? '+' : ''}{format(change)}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            {plateText && (
              <div className="shelter-plate" style={place(195, 91, 149, 17)}>
                <span className="shelter-plate-text" style={place(5, 4, 138, 10)} role="status">
                  {plateText}
                </span>
              </div>
            )}

            <button type="button" className="shelter-leave" style={place(67, 172, 40, 18)} onClick={onLeave}>
              {t('Leave')}
            </button>

            {/* Shelter 간판과 창 사이의 빈 벽. left는 간판의 가운데다. */}
            <button type="button" className="sign shelter-cook" style={{ left: 113 * scale, top: 12 * scale }} onClick={() => setCooking(true)}>
              <SignFace icon="pot">{t('Cook')}</SignFace>
            </button>

            <h1 className="shelter-sign" style={place(18, 13, 64, 15)}>{t('Shelter')}</h1>
            <span className="shelter-sign" style={place(315, 13, 26, 15)}>{player.gold}</span>
            <span className="shelter-label" style={place(219, 29, 39, 8)}>{t('Materials')}</span>
            <span className="shelter-label" style={place(174, 178, 40, 9)}>{t('Bag')}</span>
            <button
              type="button"
              className={`shelter-label shelter-trash${trashing ? ' shelter-trash-on' : ''}`}
              style={place(262, 178, 40, 9)}
              onClick={toggleTrash}
              aria-pressed={trashing}
            >
              {t('Trash')}
            </button>
          </div>
        </div>
      </div>

      {tip && <Tooltip {...tip} at={hover.rect} />}

      {/* .shelter 밖에 둔다. 안이면 .shelter button 초기화가 창의 버튼 모양까지 지운다. */}
      {cooking && (
        <div className="run-result-place craft-place">
          <CraftPanel
            title={t('Cook')}
            recipes={templates.recipes.filter((r) => templates.foods.some((f) => f.stackTemplateId === r.craftedStackTemplateId))}
            templates={templates}
            player={player}
            onPlayerChange={onPlayerChange}
            onClose={() => setCooking(false)}
          />
        </div>
      )}
    </>
  )
}

export default Shelter
