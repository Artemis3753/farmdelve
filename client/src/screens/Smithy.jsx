import { useState } from 'react'
import { playSound } from '../audio.js'
import CraftPanel from '../components/CraftPanel.jsx'
import ItemIcon from '../components/ItemIcon.jsx'
import LoopEffects from '../components/LoopEffects.jsx'
import SignFace from '../components/SignFace.jsx'
import Tooltip from '../components/Tooltip.jsx'
import SMITHY_EFFECTS from '../smithyEffects.json'
import { useScale } from '../useScale.js'
import { crestGrade, gearGrade } from '../grades.js'
import { upgradedStat } from '../stats.js'
import { gearTooltip, stackTooltip } from '../tooltips.js'
import { useHover } from '../useHover.js'
import './smithy.css'
import { t } from '../i18n.js'

const SLOTS = ['weapon', 'head', 'chest', 'legs', 'feet']

// 좌표는 전부 시안의 360×200 창을 기준으로 한 아트 px이다. 방 그림(art/smithy/Room.png)은 그보다 크고, margin은
// 창의 왼쪽·위로 나간 폭이다.
const PICTURE = { width: 544, height: 352, marginLeft: 92, marginTop: 76 }

// 배율을 정할 때 재는 영역. 시안 창 전체를 재면 가장자리의 빈 벽까지 세어서 1440×707에서 ×3으로 내려간다.
const FIT_ART = { width: 344, height: 172 }
const FIT_LEFT = 8
const FIT_TOP = 10

const FIRST_TAG = { left: 14, top: 36 }
const TAG_STEP = 67
const TRAY_TOPS = [106, 145]
const METER_WIDTH = 64

// 작업대에 놓인 장비(32×32)의 자리.
const NOW_LEFT = 124
const NEXT_LEFT = 203
const ITEM_TOP = 110

const NO_OUTCOME = { count: 0, upgraded: false }

// 이 장비가 주는 것만 적는다. 0인 능력치까지 적으면 모자가 "Attack power 0"이 된다. 기본 수치가 아니라 강화
// 단계를 반영한 값이다 — 던전이 실제로 쓰는 숫자와 같은 함수(stats.js)로 계산한다. 0인지는 기본 수치로 본다:
// 0은 몇 단계를 올려도 0이다.
//
// 치명타(Crit)는 적지 않는다(2026-12-03 J 결정). 1280×720(배율 3)에서 방어구 줄이 "Health 1000 / Armor 56 /
// Crit 20"이 되면 종이(324px)보다 82px 넓다 — 글자는 24px 고정이고 종이만 배율을 따라 커진다. 지금은 다섯 칸이
// 같은 10이라 비교할 거리도 없어서, "지금 → 다음" 표시를 미뤄 둔 종이 배치를 다시 짤 때 같이 넣는다.
function statsOf(template, level) {
  return [
    ['Attack power', template.baseAttackPower],
    ['Health', template.baseHealth],
    ['Armor', template.baseArmor],
  ]
    .filter(([, base]) => base > 0)
    .map(([name, base]) => [name, upgradedStat(base, level)])
}

// 대장간. 레일에 걸린 다섯 장비에서 강화할 것을 고르면 작업대에 "지금 → 강화 후" 단계와 비용이 나온다. 강화 후의
// 능력치는 그리지 않고 지금 값만 쓴다. 종이가 한 줄(108px)이고 방어구는 능력치가 둘이라, "지금 → 다음"까지
// 넣을지는 화면을 보고 정하기로 미뤘다(2026-12-03).
//
// 데이터는 받아서 쓰기만 한다. 서버에 다녀오는 일은 여기서 하지만, 그 결과로
// 바뀐 player를 어떻게 보관할지는 App이 정한다 — onPlayerChange로 올려보낸다.
function Smithy({ templates, player, onPlayerChange, onLeave }) {
  // 어느 칸의 장비를 강화 중인지. 작업대에 올라온 것이다.
  const [selectedSlot, setSelectedSlot] = useState('weapon')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  // 이 화면에서 받은 강화 결과. count는 이펙트의 key라서, 같은 결과가 잇달아 나와도 처음부터 다시 돈다. 0이면
  // 이펙트가 없다. 두 값은 늘 같이 바뀌므로 state 하나로 묶었다 — 따로 두면 한쪽만 바뀐 어긋난 순간이 생길 수 있다.
  // upgraded는 서버 응답의 data.upgraded와 같은 뜻이다.
  const [outcome, setOutcome] = useState(NO_OUTCOME)
  const [craftOpen, setCraftOpen] = useState(false)
  // { slot: 'head' } 또는 { stack: 'Seed Crest' }.
  const [hover, bind] = useHover()

  const gearIn = (slot) => player.gear.find((g) => g.gearInstanceId === player.equipped[slot])
  const templateOf = (g) => templates.gear.find((t) => t.gearTemplateId === g.gearTemplateId)

  const gear = gearIn(selectedSlot)
  const gearTemplate = gear ? templateOf(gear) : null

  const nextLevel = gear ? gear.upgradeLevel + 1 : null
  const cost = templates.upgrades.find((u) => u.upgradeLevel === nextLevel)

  const stackOf = (id) => templates.stacks.find((s) => s.stackTemplateId === id)
  const heldOf = (id) => player.stacks.find((s) => s.stackTemplateId === id)?.amount ?? 0

  const needed = cost
    ? [
        { id: cost.crestStackTemplateId, need: cost.crestAmount },
        { id: cost.materialStackTemplateId, need: cost.materialAmount },
      ]
    : []

  const shortGold = cost ? player.gold < cost.goldCost : false
  const short = shortGold || needed.some((m) => heldOf(m.id) < m.need)

  async function handleUpgrade() {
    setBusy(true)
    setMessage(null)

    try {
      const res = await fetch(`/api/gear/${gear.gearInstanceId}/upgrade`, {
        method: 'POST',
      })
      const data = await res.json()

      // 409나 404는 fetch 입장에서 실패가 아니다. 응답이 정상적으로 도착했으므로
      // catch로 가지 않는다 — 상태 코드는 res.ok로 직접 봐야 한다.
      if (!res.ok) {
        playSound('reject')
        setMessage(t('Rejected: {reason}', { reason: data.reason }))
        return
      }

      onPlayerChange((prev) => ({
        ...prev,
        // 골드도 서버가 계산한 잔액을 그대로 받는다.
        gold: data.gold,
        gear: prev.gear.map((g) =>
          g.gearInstanceId === data.gear.gearInstanceId
            ? { ...g, upgradeLevel: data.gear.upgradeLevel }
            : g,
        ),
        // 응답의 stacks에는 이번에 바뀐 재료만 들어 있다. 기존 목록을 훑으면서
        // 바뀐 것이 있으면 갈아끼우고, 없으면 원래 것을 그대로 둔다.
        stacks: prev.stacks.map((s) => {
          const changed = data.stacks.find(
            (c) => c.stackTemplateId === s.stackTemplateId,
          )
          return changed ?? s
        }),
      }))

      playSound(data.upgraded ? 'upOk' : 'upFail')
      setOutcome((prev) => ({ count: prev.count + 1, upgraded: data.upgraded }))
      setMessage(
        t(data.upgraded ? 'Upgrade succeeded' : 'Upgrade failed'),
      )
    } catch (err) {
      playSound('reject')
      setMessage(t('Request failed: {message}', { message: err.message }))
    } finally {
      setBusy(false)
    }
  }

  // 결과 글자는 능력치 자리에 나오므로 다른 장비를 고르면 치운다. 이펙트도 새 장비의 것이 아니므로 치운다.
  function handleSelect(slot) {
    setSelectedSlot(slot)
    setMessage(null)
    setOutcome(NO_OUTCOME)
  }

  const { scale, width, height } = useScale(FIT_ART)
  const stageWidth = Math.max(width, FIT_ART.width * scale)
  const stageHeight = Math.max(height, FIT_ART.height * scale)
  // 내림은 픽셀 그림이 반 픽셀에 걸리지 않게 하려는 것이다.
  const left = Math.floor((stageWidth - FIT_ART.width * scale) / 2) - FIT_LEFT * scale
  const top = Math.floor((stageHeight - FIT_ART.height * scale) / 2) - FIT_TOP * scale

  const nowLeft = cost ? NOW_LEFT : NEXT_LEFT

  const succeeded = outcome.count > 0 && outcome.upgraded
  const failed = outcome.count > 0 && !outcome.upgraded

  // 아트 px 사각형 → 화면 px.
  const place = (x, y, w, h) => ({
    left: x * scale,
    top: y * scale,
    width: w * scale,
    height: h * scale,
  })

  return (
    <>
      <div className="smithy">
        <div
          className="smithy-stage"
          style={{
            '--scale': scale,
            width: stageWidth,
            height: stageHeight,
            // 12px의 배수에서만 글꼴의 픽셀이 또렷하다.
            fontSize: 12 * Math.max(2, Math.floor(scale / 2)),
            // 아이콘 위의 작은 글자. ×3에서는 24px이면 아이콘을 덮는다.
            '--small-font': `${12 * Math.max(1, Math.floor(scale / 2))}px`,
            // ×3에서는 "Trousers"가 표찰보다 5px 넓다.
            '--tag-spacing': scale < 4 ? '-1px' : 0,
            backgroundSize: `${PICTURE.width * scale}px ${PICTURE.height * scale}px`,
            backgroundPosition: `${left - PICTURE.marginLeft * scale}px ${top - PICTURE.marginTop * scale}px`,
          }}
        >
          <div className="smithy-room" style={{ left, top }}>
            <div className="smithy-fire" />
            {/* 불씨는 불 위, 표찰보다 아래. 좌표가 창 기준이라 smithy-room의 (0,0)에 놓는다. */}
            <LoopEffects effects={SMITHY_EFFECTS} folder="smithy" left={0} top={0} scale={scale} />

            <h1 className="smithy-sign" style={place(14, 13, 64, 15)}>{t('Smithy')}</h1>
            {/* 동전 바로 옆은 판자가 밝아 글자가 묻히므로 269부터 쓴다. 강화 비용을 내기 전에 얼마 남았는지 보는 곳이다. */}
            <span className="smithy-sign smithy-gold" style={place(269, 13, 27, 15)}>{player.gold}</span>
            {/* left는 간판의 가운데다. 폭은 글자가 정한다. */}
            <button type="button" className="sign smithy-craft" style={{ left: 180 * scale, top: 13 * scale }} onClick={() => setCraftOpen(true)}>
              <SignFace icon="hammer">{t('Craft')}</SignFace>
            </button>
            <button type="button" className="smithy-leave" style={place(306, 13, 40, 18)} onClick={onLeave}>
              {t('Leave')}
            </button>

            {SLOTS.map((slot, i) => {
              const g = gearIn(slot)
              return (
                <button
                  key={slot}
                  type="button"
                  className={`smithy-tag${slot === selectedSlot ? ' smithy-tag-on' : ''}`}
                  style={place(FIRST_TAG.left + TAG_STEP * i, FIRST_TAG.top, 63, 24)}
                  aria-pressed={slot === selectedSlot}
                  onClick={() => handleSelect(slot)}
                  {...bind({ slot })}
                >
                  <ItemIcon of={slot} className={g ? `smithy-icon ${gearGrade(g.upgradeLevel) ?? ''}` : 'smithy-icon smithy-dim'} style={place(4, 4, 16, 16)} />
                  {g && g.upgradeLevel > 0 && (
                    <span className={`smithy-tag-level ${gearGrade(g.upgradeLevel) ?? ''}`} style={place(3, 12, 18, 9)}>+{g.upgradeLevel}</span>
                  )}
                  {/* 이름을 단어마다 한 줄로 쓰는 것은 표찰이 한 줄을 다 못 담아서다. */}
                  <span className="smithy-words" style={place(23, 3, 37, 17)}>{g ? t(templateOf(g).name) : '—'}</span>
                </button>
              )
            })}

            {/* 작업대. 왼쪽이 지금, 오른쪽이 강화 후다. 최대 단계면 다음이 없으므로 지금 것이 빛나는 자리에 놓인다. */}
            {gear && cost && (
              <>
                <div className="smithy-arrow" />
                <ItemIcon of={selectedSlot} big className={`smithy-icon ${gearGrade(nextLevel) ?? ''}`} style={place(NEXT_LEFT, ITEM_TOP, 32, 32)} />
                <span className="smithy-level smithy-level-next" style={place(NEXT_LEFT + 7, 141, 18, 10)}>
                  +{nextLevel}
                </span>
              </>
            )}
            {gear && (
              <div key={`now-${outcome.count}`} className={succeeded ? 'smithy-upgraded' : undefined}>
                <ItemIcon of={selectedSlot} big className={`smithy-icon ${gearGrade(gear.upgradeLevel) ?? ''}`} style={place(nowLeft, ITEM_TOP, 32, 32)} />
                {/* 실패 띠는 성공 빛기둥과 같은 상자에 놓는다. 장비는 흔들지 않는다 — 금이 고정된 자리에 그려져 있어 따로 논다. */}
                {succeeded && <div className="smithy-success" style={place(nowLeft - 8, 99, 48, 52)} />}
                {failed && <div className="smithy-fail" style={place(nowLeft - 8, 99, 48, 52)} />}
                <span
                  className={`smithy-level${cost ? '' : ' smithy-level-next'}`}
                  style={place(nowLeft + 7, 141, 18, 10)}
                >
                  +{gear.upgradeLevel}
                </span>
              </div>
            )}

            <span className="smithy-paper" style={place(118, 157, 124, 11)}>
              {t(gearTemplate ? gearTemplate.name : 'Empty')}
            </span>
            <span className="smithy-paper smithy-stats" style={place(126, 169, 108, 11)} role="status">
              {message ??
                (gearTemplate &&
                  statsOf(gearTemplate, gear.upgradeLevel).map(([name, value]) => <span key={name}>{t(name)} {value}</span>))}
            </span>

            {needed.map((m, i) => {
              const stack = stackOf(m.id)
              const held = heldOf(m.id)
              const y = TRAY_TOPS[i]
              return (
                <div key={m.id}>
                  <ItemIcon of={stack.name} className={`smithy-icon ${crestGrade(stack.name) ?? ''}`} style={place(21, y + 8, 16, 16)} />
                  <span className="smithy-words" style={place(43, y + 3, 52, 16)}>{t(stack.name)}</span>
                  {/* 보유/필요. 모자라면 붉다. */}
                  <span className={`smithy-paper${held < m.need ? ' smithy-short' : ''}`} style={place(43, y + 19, 52, 10)}>
                    {held}/{m.need}
                  </span>
                  {/* 아이콘·이름·수량이 따로 놓여 있어서, 줄 전체를 덮는 투명한 칸 하나가 호버를 받는다. */}
                  <span className="smithy-hit" style={place(21, y + 3, 74, 26)} {...bind({ stack: stack.name })} />
                </div>
              )
            })}

            {cost && (
              <div
                className="smithy-meter"
                style={place(272, 119, Math.round((METER_WIDTH * cost.successRate) / 100), 8)}
              />
            )}
            <span className="smithy-meter-text" style={place(272, 119, METER_WIDTH, 8)}>
              {cost ? `${cost.successRate}%` : gear && t('Max')}
            </span>

            {/* 이번 시도의 골드 비용. 나무 바닥 위라 성공률처럼 외곽선 글자를 쓰고, 모자라면 붉다. */}
            {cost && (
              <span className={`smithy-meter-text smithy-price${shortGold ? ' smithy-short' : ''}`} style={place(288, 136, 32, 10)}>
                <span className="smithy-coin" />{cost.goldCost}
              </span>
            )}

            <button
              type="button"
              className="smithy-upgrade"
              style={place(264, 148, 80, 27)}
              onClick={handleUpgrade}
              disabled={busy || short || !cost || !gear}
            >
              {t('Upgrade')}
            </button>
            {/* 결과가 오면 버튼이 회색에서 돌아오므로 그때 반짝인다. 성공·실패 모두. 버튼(80×24)보다 3px씩 넓다. */}
            {outcome.count > 0 && <div key={outcome.count} className="smithy-glint" style={place(261, 145, 86, 31)} />}
          </div>
        </div>
      </div>

      {/* .smithy 밖에 둔다. 안이면 .smithy button 초기화가 창의 버튼 모양까지 지운다. */}
      {craftOpen && (
        <div className="run-result-place craft-place">
          <CraftPanel
            title={t('Craft')}
            // 요리(결과물이 음식인 레시피)는 거처에서 한다.
            recipes={templates.recipes.filter((r) => !templates.foods.some((f) => f.stackTemplateId === r.craftedStackTemplateId))}
            templates={templates}
            player={player}
            onPlayerChange={onPlayerChange}
            onClose={() => setCraftOpen(false)}
          />
        </div>
      )}

      {hover?.what.stack && <Tooltip {...stackTooltip(hover.what.stack, player, templates)} at={hover.rect} />}
      {hover?.what.slot && gearIn(hover.what.slot) && (
        <Tooltip {...gearTooltip(gearIn(hover.what.slot), null, templates)} at={hover.rect} />
      )}
    </>
  )
}

export default Smithy
