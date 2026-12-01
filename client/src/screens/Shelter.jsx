import { useState } from 'react'
import { playSound } from '../audio.js'
import Icon from '../components/Icon.jsx'
import './buildings.css'

const SLOTS = ['head', 'chest', 'legs', 'feet', 'weapon']

// 은신처. 손그림에서는 창고·인벤토리·장비창을 한 화면에 합쳐뒀다 —
// 좌우에 장비 슬롯과 스탯, 가운데 캐릭터, 아래에 가방.
//
// 장착은 왼쪽 클릭이다(J 결정 2026-12-01). 우클릭은 화면에 설명 문장이 있어야 알 수 있었다.
function Shelter({ templates, player, onPlayerChange, onLeave }) {
  const [message, setMessage] = useState(null)

  const templateOf = (gear) =>
    templates.gear.find((t) => t.gearTemplateId === gear.gearTemplateId)

  const label = (gear) => {
    const t = templateOf(gear)
    return `${t.name}${gear.upgradeLevel > 0 ? ` +${gear.upgradeLevel}` : ''}`
  }

  // 다섯 칸 어디에도 들어 있지 않은 장비가 곧 가방에 있는 것이다. 가방 테이블이
  // 따로 없는 설계가 화면에서는 이 한 줄로 나타난다.
  //
  // Set은 "있는지 없는지"만 빠르게 묻는 자료구조다. 배열로 두고 includes를
  // 써도 되지만, 장비가 늘어나면 매번 훑게 된다.
  const equippedIds = new Set(Object.values(player.equipped))
  const bagGear = player.gear.filter((g) => !equippedIds.has(g.gearInstanceId))

  async function handleEquip(gearInstanceId) {
    setMessage(null)

    try {
      const res = await fetch(`/api/gear/${gearInstanceId}/equip`, {
        method: 'PUT',
      })
      const data = await res.json()

      if (!res.ok) {
        playSound('reject')
        setMessage(`Rejected: ${data.reason}`)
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
      setMessage(`Request failed: ${err.message}`)
    }
  }

  return (
    <div className="building building-shelter">
      <div className="building-header">
        <h1>Shelter</h1>
        {/* 아래 Materials가 스택을 보여주지만 골드는 스택이 아니다. 같은 화면에
            있어도 다른 자리에 두는 이유가 그것이다. */}
        <span className="wood building-gold">🪙 {player.gold}</span>
        <button type="button" className="wood-button" onClick={onLeave}>Leave</button>
      </div>

      <div className="building-body">
        <section className="wood shelter-gear">
          {SLOTS.map((slot) => {
            const gear = player.gear.find(
              (g) => g.gearInstanceId === player.equipped[slot],
            )

            return (
              // 칸의 자리는 이름으로 정한다(buildings.css의 grid-template-areas).
              <div key={slot} className={`shelter-slot shelter-slot-${slot}`} style={{ gridArea: slot }}>
                <div className="cell">
                  <Icon of={slot} className={`gear-icon size-46${gear ? '' : ' dim'}`} />
                </div>
                <span className="shelter-name">{gear ? label(gear) : '—'}</span>
              </div>
            )
          })}
          <div className="shelter-hero" />
        </section>

        <div className="building-column">
          <section className="wood">
            <h2>Bag</h2>
            {/* 10×3 = 30칸. 앞쪽부터 가방 속 장비로 채우고 나머지는 빈 칸이다.
                재료는 여기 안 들어간다 — 아래 목록으로 따로 센다. */}
            <div className="bag">
              {Array.from({ length: 30 }, (_, i) => {
                const gear = bagGear[i]

                if (!gear) return <div key={i} className="cell" />

                return (
                  <button
                    key={i}
                    type="button"
                    className="cell"
                    onClick={() => handleEquip(gear.gearInstanceId)}
                    title={label(gear)}
                  >
                    <Icon of={templateOf(gear).slot} className="gear-icon size-46" />
                  </button>
                )
              })}
            </div>
            {message && <p>{message}</p>}
          </section>

          <section className="wood">
            <h2>Materials</h2>
            <ul className="shelter-materials">
              {templates.stacks.map((s) => {
                const held = player.stacks.find(
                  (x) => x.stackTemplateId === s.stackTemplateId,
                )
                return (
                  <li key={s.stackTemplateId} className="cell" title={s.name}>
                    <Icon of={s.name} className={`size-38${held ? '' : ' dim'}`} />
                    <span className="cell-count">{held?.amount ?? 0}</span>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}

export default Shelter
