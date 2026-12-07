import { TICKS_PER_SECOND } from '../combat/rules.js'
import { SKILL_LABELS } from '../skills.js'
import { t } from '../i18n.js'

// 184 → "184", 34567 → "34.6k". 막대 줄이 좁아서 천 단위부터 줄인다(레퍼런스의 Details!와 같은 꼴).
function shortNumber(value) {
  return value < 1000 ? String(value) : `${(value / 1000).toFixed(1)}k`
}

// 딜 미터(2026-12-04). 아래 띠 왼쪽에 DPS·총 피해와 스킬별 막대를 띄운다. 숫자는 meter.js가 쌓고 여기서는
// 나누고 줄 세우기만 한다.
//
// DPS = 총 피해 ÷ 전투 시간(J 결정: 휴식 회복이 도는 시간은 빼고 센다). 전투 전에는 나눌 시간이 없어서 0이다.
// 막대 길이는 맨 위 스킬을 꽉 찬 것으로 잰다 — 총합 대비로 재면 스킬이 여럿일 때 모든 막대가 짧아져 차이가
// 안 보인다.
function DamageMeter({ meter }) {
  const seconds = meter.combatTicks / TICKS_PER_SECOND
  const dps = seconds > 0 ? Math.round(meter.total / seconds) : 0
  const rows = Object.entries(meter.bySkill).sort(([, a], [, b]) => b - a)
  const top = rows[0]?.[1] ?? 0

  return (
    <div className="damage-meter">
      <div className="damage-meter-head">
        <span>DPS {shortNumber(dps)}</span>
        <span>{t('Total')} {shortNumber(meter.total)}</span>
      </div>
      {rows.map(([skill, amount]) => (
        <div key={skill} className="damage-meter-row">
          <div className="damage-meter-fill" style={{ width: `${(amount / top) * 100}%` }} />
          <span>{t(SKILL_LABELS[skill] ?? skill)}</span>
          <span>{shortNumber(amount)}</span>
        </div>
      ))}
    </div>
  )
}

export default DamageMeter
