import { useState } from 'react'
import FoodPicker from './FoodPicker.jsx'
import Icon from './Icon.jsx'
import Tooltip from './Tooltip.jsx'
import { affixesFor } from '../combat/rules.js'
import { t } from '../i18n.js'
import { stackTooltip } from '../tooltips.js'
import { useHover } from '../useHover.js'

// 어픽스 id → 시작 창에 띄울 이름. 규칙(rules.js)은 id만 다루고 화면 글자는 여기 둔다 — SKILL_LABELS와 같은 나눔이다.
const AFFIX_LABELS = { raging: 'Raging', bursting: 'Bursting' }

// 초 → "5:00". 제한 시간은 분 단위로 떨어져서 던전 타이머의 올림·초과 처리가 필요 없다.
function formatLimit(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// 던전 시작 확인. tier는 /api/templates의 tiers 한 줄이다.
function StartPanel({ tier, templates, heldStacks, lastFoodId, onStart, onCancel }) {
  const { stacks } = templates
  // 지난 판의 음식이 남아 있으면 그대로 골라 둔다. 다 떨어졌으면 없음이다.
  const [foodId, setFoodId] = useState(
    () => (heldStacks.some((s) => s.stackTemplateId === lastFoodId && s.amount > 0) ? lastFoodId : null),
  )
  const crest = stacks.find((s) => s.stackTemplateId === tier.rewardCrestStackTemplateId)
  const [hover, bind] = useHover()
  return (
    <section className="run-result">
      <h2 className="run-result-title">{t('Tier {n}', { n: tier.tier })}</h2>
      <div className="run-result-row">
        <span>{formatLimit(tier.timeLimitSeconds)}</span>
        <span>
          <img src="/art/greenhouse/Coin.png" alt="" className="coin-icon" /> {tier.rewardGold}
        </span>
        <span {...bind({ stack: crest.name })}>
          <Icon of={crest.name} className="stack-icon" /> {tier.rewardCrestAmount}
        </span>
      </div>
      {/* 어픽스가 없는 1–4단에는 줄째로 없다. 규칙 설명은 넣지 않는다 — 이름만(CLAUDE.md UI text). */}
      {affixesFor(tier.tier).length > 0 && (
        <div className="run-result-row">
          {affixesFor(tier.tier).map((affix) => <span key={affix}>{t(AFFIX_LABELS[affix])}</span>)}
        </div>
      )}
      <FoodPicker templates={templates} heldStacks={heldStacks} value={foodId} onChange={setFoodId} />
      <div className="run-result-row">
        {/* 손이 걷는 키에 있으므로 Enter로 바로 시작할 수 있게 초점을 준다. */}
        <button type="button" className="hud-button" onClick={() => onStart(foodId)} autoFocus>{t('Start')}</button>
        <button type="button" className="hud-button" onClick={onCancel}>{t('Cancel')}</button>
      </div>
      {hover && <Tooltip {...stackTooltip(hover.what.stack, { stacks: heldStacks }, templates)} at={hover.rect} />}
    </section>
  )
}

export default StartPanel
