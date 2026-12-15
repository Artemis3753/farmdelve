import { foodBonusText } from '../stats.js'
import { t } from '../i18n.js'
import ItemIcon from './ItemIcon.jsx'

// 이번 런에 먹을 음식을 하나 고르는 줄. 던전 시작 창과 다시 도전하는 창이 같이 쓴다. 고른 값은 부모가 들고 있고
// (value = 음식의 stackTemplateId, 안 먹으면 null), 여기는 보여 주고 알리기만 한다.
//
// 하나도 없는 음식도 목록에 남긴다 — 무엇을 만들면 무엇이 오르는지 여기서 알게 하려는 것이다.
function FoodPicker({ templates, heldStacks, value, onChange }) {
  const nameOf = (id) => templates.stacks.find((s) => s.stackTemplateId === id).name
  const heldOf = (id) => heldStacks.find((s) => s.stackTemplateId === id)?.amount ?? 0

  return (
    <div className="food-picker">
      <button type="button" className="hud-button food-choice" aria-pressed={value === null} onClick={() => onChange(null)}>
        {t('No food')}
      </button>
      {templates.foods.map((food) => {
        const id = food.stackTemplateId
        return (
          <button
            key={id}
            type="button"
            className="hud-button food-choice"
            aria-pressed={value === id}
            disabled={heldOf(id) === 0}
            onClick={() => onChange(id)}
          >
            <ItemIcon of={nameOf(id)} className="craft-icon" />
            <span>{t(nameOf(id))}</span>
            {/* 능력치마다 자기 색. 조합 음식은 둘이다. */}
            {food.bonuses.map((bonus) => (
              <span key={bonus.stat} className={`food-${bonus.stat}`}>{foodBonusText(bonus)}</span>
            ))}
            <span>×{heldOf(id)}</span>
          </button>
        )
      })}
    </div>
  )
}

export default FoodPicker
