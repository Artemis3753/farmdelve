import { useEffect, useState } from 'react'
import { playSound } from '../audio.js'
import { t } from '../i18n.js'
import { SKILL_ICONS, SKILL_LABELS, talentEffect } from '../skills.js'
import { TALENT_LABELS, nextPoint, spentPoints, talentColumns, toggled } from '../talentRows.js'
import Icon from './Icon.jsx'

// 특성이 무엇을 바꾸는지 적는 칸. 위는 바뀌는 스킬과 조건, 아래는 바뀌는 것이다. 모르는 특성이면 비운다.
function TalentEffect({ effectKey }) {
  const effect = talentEffect(effectKey)
  if (!effect) return null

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

// 다음 포인트 한 줄: 번호, 골드, 작물 셋, 버튼. 모자란 값만 빨갛다.
function PointRow({ point, gold, stackName, busy, onBuy }) {
  if (point.state === 'maxed') return <p className="talent-point">{t('Max')}</p>

  return (
    <p className="talent-point">
      <span>{t('Point {n}', { n: point.pointNumber })}</span>
      <span className={point.goldShort ? 'craft-short' : 'talent-gold'}>
        {t('Gold')} {gold}/{point.goldCost}
      </span>
      {point.crops.map((crop) => (
        <span key={crop.stackTemplateId} className={crop.short ? 'talent-crop craft-short' : 'talent-crop'}>
          <Icon of={stackName(crop.stackTemplateId)} className="stack-icon" />
          {crop.amount}
        </span>
      ))}
      {point.state === 'locked' ? (
        <span className="talent-locked">{t('Clear tier {n}', { n: point.requiredTierCleared })}</span>
      ) : (
        <button type="button" className="hud-button" onClick={onBuy} disabled={busy || point.state !== 'buyable'}>
          {t('Buy')}
        </button>
      )}
    </p>
  )
}

// 특성 창(2026-12-20 리뉴얼). 포인트를 골드+작물로 사고, 산 포인트는 세 갈래에 자유롭게 켜고 끈다. 끄고 다시
// 켜는 데 값이 없어서 확인 창도 저장 버튼도 없다 — 누르면 바로 저장한다. 가격·조건·포인트 합은 서버가 다시
// 검사하므로 화면의 막힘은 안내일 뿐이다.
//
// profile은 서버가 준 플레이어(gold·highestTierCleared·talentPoints·talents·stacks), templates는 게임 정의다.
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

  // 두 요청(사기·바꾸기)이 실패를 다루는 방식이 같아서 한 곳에 둔다. apply는 성공한 응답을 플레이어에 반영한다.
  async function send(url, options, apply) {
    setBusy(true)
    setMessage(null)

    try {
      const res = await fetch(url, options)
      const data = await res.json()

      if (!res.ok) {
        playSound('reject')
        setMessage(t('Rejected: {reason}', { reason: data.reason }))
        return
      }

      apply(data)
      playSound('equip')
    } catch (err) {
      playSound('reject')
      setMessage(t('Request failed: {message}', { message: err.message }))
    } finally {
      setBusy(false)
    }
  }

  // 서버는 값을 뺀 작물의 "남은 양"만 주므로 그 줄들만 갈아끼운다.
  function buyPoint() {
    send('/api/talents/points/buy', { method: 'POST' }, (data) =>
      onPlayerChange((prev) => ({
        ...prev,
        gold: data.gold,
        talentPoints: data.talentPoints,
        stacks: prev.stacks.map((stack) => data.stacks.find((left) => left.stackTemplateId === stack.stackTemplateId) ?? stack),
      })),
    )
  }

  function toggle(talentTemplateId) {
    const body = JSON.stringify({ talentTemplateIds: toggled(profile.talents, talentTemplateId) })
    send('/api/talents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }, (data) =>
      onPlayerChange((prev) => ({ ...prev, talents: data.talents })),
    )
  }

  const stackName = (id) => templates.stacks.find((stack) => stack.stackTemplateId === id)?.name
  const point = nextPoint(templates.talentPoints, templates.talentPointCrops, profile)
  const used = spentPoints(templates.talents, profile.talents)

  return (
    <section className="run-result talent-panel">
      <div className="talent-head">
        <h2 className="run-result-title">{t('Talents')}</h2>
        <span>{t('Points {used}/{total}', { used, total: profile.talentPoints })}</span>
      </div>
      <PointRow point={point} gold={profile.gold} stackName={stackName} busy={busy} onBuy={buyPoint} />
      <div className="talent-columns">
        {talentColumns(templates.talents, profile).map((column) => (
          <div key={column.branch} className="talent-column">
            <h3>{t(column.label)}</h3>
            {column.talents.map((talent) => (
              <button
                key={talent.talentTemplateId}
                type="button"
                className={`talent-card ${talent.state}`}
                aria-pressed={talent.state === 'selected'}
                onClick={() => toggle(talent.talentTemplateId)}
                disabled={busy || talent.state === 'short'}
              >
                <span className="talent-card-name">
                  <span>{t(TALENT_LABELS[talent.effectKey] ?? talent.effectKey)}</span>
                  {/* 비용은 네모의 개수다. 픽셀 글꼴에 점 글자가 없어서 CSS로 그린다. */}
                  <span className="talent-cost" aria-label={`${talent.pointCost}`}>
                    {Array.from({ length: talent.pointCost }, (_, i) => <i key={i} />)}
                  </span>
                </span>
                <TalentEffect effectKey={talent.effectKey} />
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="craft-message" role="status">{message}</p>
      {/* 열자마자 Enter로도 닫을 수 있게 초점을 준다(던전 시작 확인 창의 Start와 같다). */}
      <button type="button" className="hud-button" onClick={onClose} autoFocus>{t('Close')}</button>
    </section>
  )
}

export default TalentPanel
