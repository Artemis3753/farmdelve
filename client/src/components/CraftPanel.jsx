import { useEffect, useState } from 'react'
import { playSound } from '../audio.js'
import { mergeStack } from '../stacks.js'
import ItemIcon from './ItemIcon.jsx'

// 대장간의 제작 창. 레시피는 templates.recipes에 있는 만큼 줄이 생긴다 — 지금은 정제 한 줄이고, 물약 레시피를
// DB에 넣으면 여기는 그림(ItemIcon의 표)만 더하면 된다.
//
// 서버가 한 번의 요청에 1회분만 만들므로(services/craft.ts) 버튼 한 번이 한 개다.
function CraftPanel({ templates, player, onPlayerChange, onClose }) {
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
        setMessage(`Rejected: ${data.reason}`)
        return
      }

      // 강화처럼 map으로 갈아끼우면 안 된다. 결과물을 하나도 안 갖고 있었으면 가방에 그 줄이 없어서,
      // mergeStack이 새로 붙여야 한다.
      onPlayerChange((prev) => ({
        ...prev,
        stacks: data.stacks.reduce(mergeStack, prev.stacks),
      }))
      playSound('equip')
      setMessage('Crafted')
    } catch (err) {
      playSound('reject')
      setMessage(`Request failed: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="run-result">
      <h2 className="run-result-title">Craft</h2>
      <ul className="craft-recipes">
        {templates.recipes.map((recipe) => {
          const ingredient = nameOf(recipe.ingredientStackTemplateId)
          const crafted = nameOf(recipe.craftedStackTemplateId)
          const held = heldOf(recipe.ingredientStackTemplateId)
          const short = held < recipe.ingredientAmount

          return (
            <li key={recipe.recipeId} className="craft-recipe">
              <ItemIcon of={ingredient} className="craft-icon" />
              <span>{ingredient}</span>
              {/* 보유/필요. 대장간의 재료 칸과 같은 표기다. */}
              <span className={short ? 'craft-short' : undefined}>
                {held}/{recipe.ingredientAmount}
              </span>
              <span>→</span>
              <ItemIcon of={crafted} className="craft-icon" />
              <span>{crafted}</span>
              <span>{heldOf(recipe.craftedStackTemplateId)}</span>
              <button
                type="button"
                className="hud-button"
                onClick={() => handleCraft(recipe.recipeId)}
                disabled={busy || short}
              >
                Craft
              </button>
            </li>
          )
        })}
      </ul>
      <p className="craft-message" role="status">{message}</p>
      <button type="button" className="hud-button" onClick={onClose} autoFocus>Close</button>
    </section>
  )
}

export default CraftPanel
