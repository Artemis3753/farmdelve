import { SKILL_LABELS, tooltipLines } from '../skills.js'
import { t } from '../i18n.js'

// 스킬 칸 위에 뜨는 툴팁. 칸(.skill-key) 안에 늘 그려 두고, CSS :hover로만 보였다 숨긴다(2026-12-03 J 결정) —
// React state가 없어서 마우스가 칸을 오갈 때 다시 그리는 일이 없다. 줄은 skills.js의 tooltipLines가 정한다.
// attackPower는 피해 숫자를, talents는 특성이 바꾸는 범위 숫자를 계산하는 데 쓴다.
function SkillTooltip({ skill, attackPower, talents }) {
  return (
    <div className="skill-tooltip">
      <p className="skill-tooltip-title">{t(SKILL_LABELS[skill])}</p>
      {tooltipLines(skill, attackPower, talents).map((row) => (
        <p key={row[0]} className="skill-tooltip-row">
          {row.map((cell) => (
            <span key={cell}>{cell}</span>
          ))}
        </p>
      ))}
    </div>
  )
}

export default SkillTooltip
