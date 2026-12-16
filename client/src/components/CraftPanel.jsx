import { useEffect, useState } from 'react'
import { playSound } from '../audio.js'
import { t } from '../i18n.js'
import { crestGrade } from '../grades.js'
import { mergeStack } from '../stacks.js'
import { foodBonusText } from '../stats.js'
import { stackTooltip } from '../tooltips.js'
import { useHover } from '../useHover.js'
import ItemIcon from './ItemIcon.jsx'
import Tooltip from './Tooltip.jsx'

// 제작 창. 대장간(정제)과 거처(요리)가 같이 쓰고, 어느 레시피를 보여 줄지는 부르는 쪽이 recipes로 정한다.
// 레시피를 DB에 더하면 여기는 그림(ItemIcon의 표)만 더하면 된다.
//
// 서버가 한 번의 요청에 1회분만 만들므로(services/craft.ts) 버튼 한 번이 한 개다.
function CraftPanel({ title, recipes, templates, player, onPlayerChange, onClose }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [hover, bind] = useHover()

  // 특성 창과 같이 Esc로도 닫힌다.
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.code === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const nameOf = (id) => templates.stacks.find((s) => s.stackTemplateId === id).name
  const heldOf = (id) => player.stacks.find((s) => s.stackTemplateId === id)?.amount ?? 0

  async function handleCraft(recipeId) {
    setBusy(true)
    setMessage(null)

    try {
      const res = await fetch(`/api/craft/${recipeId}`, { method: 'POST' })
      const data = await res.json()

      if (!res.ok) {
        playSound('reject')
        setMessage(t('Rejected: {reason}', { reason: data.reason }))
        return
      }

      // 강화처럼 map으로 갈아끼우면 안 된다. 결과물을 하나도 안 갖고 있었으면 가방에 그 줄이 없어서,
      // mergeStack이 새로 붙여야 한다.
      onPlayerChange((prev) => ({
        ...prev,
        stacks: data.stacks.reduce(mergeStack, prev.stacks),
      }))
      playSound('equip')
      setMessage(t('Crafted'))
    } catch (err) {
      playSound('reject')
      setMessage(t('Request failed: {message}', { message: err.message }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="run-result">
      <h2 className="run-result-title">{title}</h2>
      <ul className="craft-recipes">
        {recipes.map((recipe) => {
          const crafted = nameOf(recipe.craftedStackTemplateId)
          // 재료가 하나라도 모자라면 버튼을 막는다. 모자란 재료는 그 줄의 숫자만 빨갛게 한다.
          const short = recipe.ingredients.some((i) => heldOf(i.stackTemplateId) < i.amount)
          const food = templates.foods.find((f) => f.stackTemplateId === recipe.craftedStackTemplateId)

          return (
            <li key={recipe.recipeId} className="craft-recipe">
              {/* 재료는 한 칸 안에 세로로 쌓는다. 재료가 몇 개든 격자의 열 수가 같아서 레시피 줄끼리 열이 맞는다. */}
              <span className="craft-stack">
                {recipe.ingredients.map((ingredient) => {
                  const name = nameOf(ingredient.stackTemplateId)
                  const held = heldOf(ingredient.stackTemplateId)
                  return (
                    <span key={ingredient.stackTemplateId} className="craft-ingredient" {...bind({ stack: name })}>
                      <ItemIcon of={name} className="craft-icon" />
                      <span className={crestGrade(name)}>{t(name)}</span>
                      {/* 보유/필요. 대장간의 재료 칸과 같은 표기다. */}
                      <span className={held < ingredient.amount ? 'craft-short' : undefined}>
                        {held}/{ingredient.amount}
                      </span>
                    </span>
                  )
                })}
              </span>
              <span>→</span>
              <span className="craft-ingredient" {...bind({ stack: crafted })}>
                <ItemIcon of={crafted} className="craft-icon" />
                {/* 받는 양은 1개가 아닐 때만 적는다. */}
                <span className={crestGrade(crafted)}>
                  {t(crafted)}
                  {recipe.craftedAmount > 1 && ` ×${recipe.craftedAmount}`}
                </span>
              </span>
              {/* 능력치는 글자마다 자기 색을 입힌다(조합 음식은 둘을 올린다). 정제 줄에는 적을 효과가 없지만,
                  격자의 열을 지키려고 칸은 남긴다. */}
              <span className="craft-stack">
                {food?.bonuses.map((bonus) => (
                  <span key={bonus.stat} className={`food-${bonus.stat}`}>{foodBonusText(bonus)}</span>
                ))}
              </span>
              <span className="craft-owned">
                {t('Owned {count}', { count: heldOf(recipe.craftedStackTemplateId) })}
              </span>
              <button
                type="button"
                className="hud-button"
                onClick={() => handleCraft(recipe.recipeId)}
                disabled={busy || short}
              >
                {t('Craft')}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="craft-message" role="status">{message}</p>
      <button type="button" className="hud-button" onClick={onClose} autoFocus>{t('Close')}</button>
      {hover && <Tooltip {...stackTooltip(hover.what.stack, player, templates)} at={hover.rect} />}
    </section>
  )
}

export default CraftPanel
