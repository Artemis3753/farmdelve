import { useState } from 'react'
import { playSound } from '../audio.js'
import Icon from '../components/Icon.jsx'
import './buildings.css'

const SLOTS = ['weapon', 'head', 'chest', 'legs', 'feet']

// 대장간. 왼쪽 다섯 칸에서 강화할 장비를 고르고, 오른쪽에 "지금 → 강화 후" 단계와 비용이 나온다. 강화 후의
// 공격력은 규칙이 정해지지 않아 그리지 않는다.
//
// 데이터는 받아서 쓰기만 한다. 서버에 다녀오는 일은 여기서 하지만, 그 결과로
// 바뀐 player를 어떻게 보관할지는 App이 정한다 — onPlayerChange로 올려보낸다.
function Smithy({ templates, player, onPlayerChange, onLeave }) {
  // 어느 칸의 장비를 강화 중인지. 손그림의 "위로 올려둔 아이템"에 해당한다.
  const [selectedSlot, setSelectedSlot] = useState('weapon')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  const instanceId = player.equipped[selectedSlot]
  const gear = player.gear.find((g) => g.gearInstanceId === instanceId)
  const gearTemplate = gear
    ? templates.gear.find((t) => t.gearTemplateId === gear.gearTemplateId)
    : null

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

  const short = needed.some((m) => heldOf(m.id) < m.need)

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
        setMessage(`Rejected: ${data.reason}`)
        return
      }

      onPlayerChange((prev) => ({
        ...prev,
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
      setMessage(
        data.upgraded ? 'Upgrade succeeded' : 'Upgrade failed — materials were spent',
      )
    } catch (err) {
      playSound('reject')
      setMessage(`Request failed: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="building building-smithy">
      <div className="building-header">
        <h1>Smithy</h1>
        {/* 강화에 골드 비용을 붙이기로 이미 정해 뒀다(백로그 2026-09-03). 그때
            이 자리가 "얼마 남았나"를 보는 곳이 된다. */}
        <span className="wood building-gold">🪙 {player.gold}</span>
        <button type="button" className="wood-button" onClick={onLeave}>Leave</button>
      </div>

      <div className="building-body">
        <section className="wood">
          {/* 장착한 다섯 칸. 누르면 오른쪽의 강화 대상이 바뀐다. */}
          <ul className="building-list smithy-list">
            {SLOTS.map((slot) => {
              const id = player.equipped[slot]
              const g = player.gear.find((x) => x.gearInstanceId === id)
              const t = g && templates.gear.find((x) => x.gearTemplateId === g.gearTemplateId)

              return (
                <li key={slot}>
                  <button
                    type="button"
                    className={`cell cell-row${slot === selectedSlot ? ' cell-on' : ''}`}
                    onClick={() => setSelectedSlot(slot)}
                  >
                    <Icon of={slot} className={`gear-icon size-56${g ? '' : ' dim'}`} />
                    <span>{t ? `${t.name}${g.upgradeLevel > 0 ? ` +${g.upgradeLevel}` : ''}` : '—'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="wood smithy-main">
          {gear && (
            <div className="smithy-row">
              <div className="smithy-stack">
                <div className="cell"><Icon of={selectedSlot} className="gear-icon size-100" /></div>
                <span>+{gear.upgradeLevel}</span>
              </div>
              {/* 최대 단계면 다음 단계가 없으므로 지금 것만 남는다. */}
              {cost && (
                <>
                  <span className="smithy-arrow">&gt;</span>
                  <div className="smithy-stack">
                    <div className="cell cell-on"><Icon of={selectedSlot} className="gear-icon size-100" /></div>
                    <span>+{nextLevel}</span>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="smithy-stack">
            <span>{gearTemplate ? gearTemplate.name : 'Empty'}</span>
            {gearTemplate && (
              <span className="building-sub">Attack power {gearTemplate.baseAttackPower}</span>
            )}
          </div>

          {gear && cost && (
            <>
              <div className="smithy-row">
                {needed.map((m) => {
                  const stack = stackOf(m.id)
                  const held = heldOf(m.id)
                  return (
                    <div key={m.id} className="smithy-cost">
                      <div className="cell"><Icon of={stack.name} className="size-46" /></div>
                      <div>
                        <div>{stack.name}</div>
                        {/* 필요 / 보유. 모자라면 붉다. */}
                        <div className={held < m.need ? 'building-short' : 'building-sub'}>{m.need} / {held}</div>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="smithy-chance">
                <div style={{ width: `${cost.successRate}%` }} />
                <span>{cost.successRate}%</span>
              </div>
            </>
          )}

          {gear && !cost && <span>Max</span>}

          {message && <span>{message}</span>}

          <button
            type="button"
            className="wood-button smithy-upgrade"
            onClick={handleUpgrade}
            disabled={busy || short || !cost || !gear}
          >
            Upgrade
          </button>
        </section>
      </div>
    </div>
  )
}

export default Smithy
