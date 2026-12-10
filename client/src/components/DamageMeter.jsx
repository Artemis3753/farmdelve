import { TICKS_PER_SECOND } from '../combat/rules.js'
import { SKILL_LABELS } from '../skills.js'
import { t } from '../i18n.js'

// 184 → "184", 34567 → "34.6k". 막대 줄이 좁아서 천 단위부터 줄인다(레퍼런스의 Details!와 같은 꼴).
function shortNumber(value) {
  return value < 1000 ? String(value) : `${(value / 1000).toFixed(1)}k`
}

// 피해를 주는 것 전부. 피해를 한 번이라도 낸 것만 줄이 생긴다(2026-12-10 J 결정). 피해를 주는 스킬이 늘면 여기에도 적는다.
const METER_SKILLS = ['autoAttack', 'furiousThrust', 'brutalSwing', 'overheadSlam', 'whirlingSlash', 'bleed']

// 노랑이 아닌 줄만 적는다.
const FILL_CLASSES = { bleed: 'damage-meter-fill-bleed', crit: 'damage-meter-fill-crit' }

// 딜 미터(2026-12-04). 아래 띠 오른쪽에 총 피해와 스킬별 막대를 띄운다. 숫자는 meter.js가 쌓고 여기서는
// 나누고 줄 세우기만 한다.
//
// 머리줄은 "총 피해 (DPS)", 줄은 "총 피해 (DPS, 비중)"이다(2026-12-10 J 결정, Details!의 꼴). 줄의 DPS도 머리줄과
// 같은 전투 시간으로 나눠서, 스킬 줄들의 DPS를 더하면 머리줄이 된다(반올림 오차는 있다).
//
// 막대 색은 피해 유형이다 — 물리는 노랑, 출혈은 보라(2026-12-10 J 결정). 지금 물리가 아닌 피해는 출혈뿐이다.
// 치명타 줄은 빨강이고, 스킬 하나처럼 같이 줄 세운다. 치명타 피해는 스킬 줄에도 들어 있어서 줄들의 비중을 다
// 더하면 100%를 넘는다(2026-12-10 J 결정).
//
// DPS = 총 피해 ÷ 전투 시간(J 결정: 휴식 회복이 도는 시간은 빼고 센다). 전투 전에는 나눌 시간이 없어서 0이다.
// 막대 길이는 맨 위 스킬을 꽉 찬 것으로 잰다 — 총합 대비로 재면 스킬이 여럿일 때 모든 막대가 짧아져 차이가
// 안 보인다.
function DamageMeter({ meter }) {
  const seconds = meter.combatTicks / TICKS_PER_SECOND
  const dps = (amount) => shortNumber(seconds > 0 ? Math.round(amount / seconds) : 0)
  // 값이 같으면 위에 적은 순서가 남는다.
  const rows = [
    ...METER_SKILLS.map((id) => ({ id, label: SKILL_LABELS[id], amount: meter.bySkill[id] ?? 0 })),
    { id: 'crit', label: 'Crit', amount: meter.critTotal },
  ]
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount)
  // 첫 타격 전에는 줄이 없다.
  const top = rows[0]?.amount ?? 0
  const ratio = (amount, whole) => (whole > 0 ? amount / whole : 0)

  return (
    <div className="damage-meter">
      <div className="damage-meter-head">
        <span>{t('Total')}</span>
        <span>{shortNumber(meter.total)} ({dps(meter.total)})</span>
      </div>
      {rows.map(({ id, label, amount }) => (
        <div key={id} className="damage-meter-row">
          <div
            className={`damage-meter-fill ${FILL_CLASSES[id] ?? ''}`}
            style={{ width: `${ratio(amount, top) * 100}%` }}
          />
          <span>{t(label)}</span>
          <span>{shortNumber(amount)} ({dps(amount)}, {Math.round(ratio(amount, meter.total) * 100)}%)</span>
        </div>
      ))}
    </div>
  )
}

export default DamageMeter
