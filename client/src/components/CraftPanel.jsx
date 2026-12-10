import { useEffect, useState } from 'react'
import { playSound } from '../audio.js'
import { t } from '../i18n.js'
import { mergeStack } from '../stacks.js'
import { foodBonusText } from '../stats.js'
import ItemIcon from './ItemIcon.jsx'

// 문장 전환 줄의 색(2026-12-06 J). 재료와 결과물 이름을 각자 문장 그림의 금속색으로 칠해서, 다른 정제 줄과 갈리고
// 어느 단계에서 어느 단계로 가는지 색으로도 읽힌다. 문장 그림이 금(Harvest)·은(Sprout)·동(Seed)이라 같은 색을 쓴다.
const CREST_COLORS = {
  'Harvest Crest': 'crest-harvest',
  'Sprout Crest': 'crest-sprout',
  'Seed Crest': 'crest-seed',
}

// 제작 창. 대장간(정제)과 거처(요리)가 같이 쓰고, 어느 레시피를 보여 줄지는 부르는 쪽이 recipes로 정한다.
// 레시피를 DB에 더하면 여기는 그림(ItemIcon의 표)만 더하면 된다.
//
// 서버가 한 번의 요청에 1회분만 만들므로(services/craft.ts) 버튼 한 번이 한 개다.
function CraftPanel({ title, recipes, templates, player, onPlayerChange, onClose }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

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
          const ingredient = nameOf(recipe.ingredientStackTemplateId)
          const crafted = nameOf(recipe.craftedStackTemplateId)
          const held = heldOf(recipe.ingredientStackTemplateId)
          const short = held < recipe.ingredientAmount
          const food = templates.foods.find((f) => f.stackTemplateId === recipe.craftedStackTemplateId)
          // 음식 줄은 올려 주는 능력치의 색을 입혀 줄끼리 구분되게 한다. 정제 줄은 색이 없다.
          const color = food && `food-${food.stat}`

          return (
            <li key={recipe.recipeId} className="craft-recipe">
              <ItemIcon of={ingredient} className="craft-icon" />
              <span className={CREST_COLORS[ingredient]}>{t(ingredient)}</span>
              {/* 보유/필요. 대장간의 재료 칸과 같은 표기다. */}
              <span className={short ? 'craft-short' : undefined}>
                {held}/{recipe.ingredientAmount}
              </span>
              <span>→</span>
              <ItemIcon of={crafted} className="craft-icon" />
              {/* 받는 양은 1개가 아닐 때만 적는다. */}
              <span className={color ?? CREST_COLORS[crafted]}>
                {t(crafted)}
                {recipe.craftedAmount > 1 && ` ×${recipe.craftedAmount}`}
              </span>
              {/* 정제 줄에는 적을 효과가 없지만, 격자의 열을 지키려고 칸은 남긴다. */}
              <span className={color}>{food && foodBonusText(food)}</span>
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
    </section>
  )
}

export default CraftPanel
