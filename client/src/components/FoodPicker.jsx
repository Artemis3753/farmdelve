import { useEffect } from 'react'
import { foodChoices, stepFoodChoice } from '../foodChoice.js'
import { foodBonusText } from '../stats.js'
import { stackTooltip } from '../tooltips.js'
import { useHover } from '../useHover.js'
import { t } from '../i18n.js'
import ItemIcon from './ItemIcon.jsx'
import Tooltip from './Tooltip.jsx'

// 이번 런에 먹을 음식을 하나 고르는 줄. 던전 시작 창과 다시 도전하는 창이 같이 쓴다. 고른 값은 부모가 들고 있고
// (value = 음식의 stackTemplateId, 안 먹으면 null), 여기는 보여 주고 알리기만 한다.
//
// 하나도 없는 음식도 목록에 남긴다 — 무엇을 만들면 무엇이 오르는지 여기서 알게 하려는 것이다.
//
// W/S(위/아래 방향키도)로 위아래를 옮긴다. 창이 떠 있는 동안만 듣고, 시작은 Start 버튼의 포커스(Enter)가 맡는다.
// 줄을 마우스로 눌러도 포커스가 옮겨 가지 않게 한다. Start 버튼이 autoFocus라 Enter로 시작하는데, 포커스가 눌린
// 음식 줄로 가 버리면 Enter가 그 줄을 다시 고르기만 한다. Tab으로 줄에 가는 것은 그대로다.
function keepFocus(event) {
  event.preventDefault()
}

function FoodPicker({ templates, heldStacks, value, onChange }) {
  const nameOf = (id) => templates.stacks.find((s) => s.stackTemplateId === id).name
  const heldOf = (id) => heldStacks.find((s) => s.stackTemplateId === id)?.amount ?? 0
  const [hover, bind] = useHover()

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const step = { KeyW: -1, ArrowUp: -1, KeyS: 1, ArrowDown: 1 }[event.code]
      if (!step) return

      // 캡처 단계에서 가로챈다. 던전의 Esc 창은 런이 열린 채라 W/S를 이동으로 읽는 리스너가 아직 붙어 있어서,
      // 여기서 막지 않으면 음식을 고르다 영웅이 걷는다. 이 리스너는 창이 닫히면 같이 떨어진다.
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return

      onChange(stepFoodChoice(foodChoices(templates.foods, heldStacks), value, step))
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [templates.foods, heldStacks, value, onChange])

  return (
    <div className="food-picker">
      <button type="button" className="hud-button food-choice" aria-pressed={value === null} onMouseDown={keepFocus} onClick={() => onChange(null)}>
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
            onMouseDown={keepFocus}
            onClick={() => onChange(id)}
            {...bind({ stack: nameOf(id) })}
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
      {hover && <Tooltip {...stackTooltip(hover.what.stack, { stacks: heldStacks }, templates)} at={hover.rect} />}
    </div>
  )
}

export default FoodPicker
