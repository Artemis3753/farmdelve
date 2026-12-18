import { useEffect, useState } from 'react'
import { playSound } from '../audio.js'
import { t } from '../i18n.js'
import { SKILL_ICONS, SKILL_LABELS, talentEffect } from '../skills.js'
import { TALENT_LABELS, talentRows } from '../talentRows.js'

// 특성이 무엇을 바꾸는지 적는 칸. 위는 스킬 이름과 조건, 아래는 전 → 후다. 모르는 특성이면 빈 칸이라 열이 밀리지 않는다.
function TalentEffect({ effectKey }) {
  const effect = talentEffect(effectKey)
  if (!effect) return <span />

  return (
    <span className="talent-effect">
      <img src={`/art/${SKILL_ICONS[effect.skill]}.png`} alt="" />
      <span className="talent-effect-skill">
        {t(SKILL_LABELS[effect.skill])}
        {effect.condition && ` — ${effect.condition}`}
      </span>
      <span>{effect.change}</span>
    </span>
  )
}

// 특성 창. 단마다 특성 하나를 골드로 산다(한 번 사면 영구, 되돌리기 없음). 단마다 하나뿐이라 잘못 고를 일이 없어서
// 확인 창 없이 버튼 한 번으로 산다(2026-12-16 J 결정). 가격·단 조건은 서버가 다시 검사하므로 화면의 막힘은 안내일 뿐이다.
//
// profile은 서버가 준 플레이어(gold·highestTierCleared·talents), templates는 특성 정의를 담는다.
function TalentPanel({ templates, profile, onPlayerChange, onClose }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  // 홈 순위판과 같이 Esc로도 닫힌다.
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.code === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function handleBuy(talentTemplateId) {
    setBusy(true)
    setMessage(null)

    try {
      const res = await fetch(`/api/talents/${talentTemplateId}/buy`, { method: 'POST' })
      const data = await res.json()

      if (!res.ok) {
        playSound('reject')
        setMessage(t('Rejected: {reason}', { reason: data.reason }))
        return
      }

      // 서버가 "이제 얼마인가"(남은 골드, 보유 특성 전체)를 주므로 병합하지 않고 갈아끼운다.
      onPlayerChange((prev) => ({ ...prev, gold: data.gold, talents: data.talents }))
      playSound('equip')
      setMessage(t('Learned'))
    } catch (err) {
      playSound('reject')
      setMessage(t('Request failed: {message}', { message: err.message }))
    } finally {
      setBusy(false)
    }
  }

  const rows = talentRows(templates.talents, profile)

  return (
    <section className="run-result talent-panel">
      <h2 className="run-result-title">{t('Talents')}</h2>
      <p className="talent-gold">{t('Gold')} {profile.gold}</p>
      <ol className="talent-tiers">
        {rows.map((row) => (
          <li key={row.talentTemplateId} className="talent-tier">
            <span>{t('Tier {n}', { n: row.tier })}</span>
            <span className={row.state === 'owned' ? 'talent-owned' : undefined}>{t(TALENT_LABELS[row.effectKey] ?? row.effectKey)}</span>
            <TalentEffect effectKey={row.effectKey} />
            {/* 가격 칸: 샀으면 보유 표시, 단을 못 깼으면 조건, 아니면 가격(모자라면 빨강). */}
            {row.state === 'owned' && <span className="talent-owned">{t('Owned')}</span>}
            {row.state === 'locked' && <span className="talent-locked">{t('Clear tier {n}', { n: row.requiredTierCleared })}</span>}
            {(row.state === 'short' || row.state === 'buyable') && (
              <span className={row.state === 'short' ? 'craft-short' : undefined}>{row.goldCost}</span>
            )}
            {row.state === 'owned' ? (
              <span />
            ) : (
              <button
                type="button"
                className="hud-button"
                onClick={() => handleBuy(row.talentTemplateId)}
                disabled={busy || row.state !== 'buyable'}
              >
                {t('Buy')}
              </button>
            )}
          </li>
        ))}
      </ol>
      <p className="craft-message" role="status">{message}</p>
      {/* 열자마자 Enter로도 닫을 수 있게 초점을 준다(던전 시작 확인 창의 Start와 같다). */}
      <button type="button" className="hud-button" onClick={onClose} autoFocus>{t('Close')}</button>
    </section>
  )
}

export default TalentPanel
