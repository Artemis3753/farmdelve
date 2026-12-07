import { useEffect } from 'react'
import { t } from '../i18n.js'

// 낫 특성 트리의 다섯 단과 단마다 고를 수 있는 특성 수(docs/spec-note.txt). 한 단에 하나씩, 단마다 2포인트라
// 열 포인트로 다섯 단이 다 찬다. 특성 13개의 이름은 아직 없어서(백로그 Open) 칸은 비워 둔다.
const TALENT_TIERS = [
  { name: 'Builders', count: 2 },
  { name: 'Bleed', count: 2 },
  { name: 'Spenders', count: 3 },
  { name: 'Cooldowns', count: 3 },
  { name: 'Finishers', count: 3 },
]

// 특성 트리 자리만 미리 보여 주는 창(2026-12-02 J 결정). 고를 수 있는 것은 아직 없다 — 트리는 DoD 밖이라
// 규칙도 저장도 없다. 특성 포인트도 쓸 데가 없어서 보여 주지 않는다.
function TalentPanel({ onClose }) {
  // 홈 순위판과 같이 Esc로도 닫힌다.
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.code === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <section className="run-result talent-panel">
      <h2 className="run-result-title">{t('Talents')}</h2>
      <ol className="talent-tiers">
        {TALENT_TIERS.map(({ name, count }) => (
          <li key={name} className="talent-tier">
            <span>{t(name)}</span>
            <span className="talent-cells">
              {Array.from({ length: count }, (_, i) => (
                <span key={i} className="talent-cell" />
              ))}
            </span>
          </li>
        ))}
      </ol>
      <p className="talent-soon">{t('Coming soon')}</p>
      {/* 열자마자 Enter로도 닫을 수 있게 초점을 준다(던전 시작 확인 창의 Start와 같다). */}
      <button type="button" className="hud-button" onClick={onClose} autoFocus>{t('Close')}</button>
    </section>
  )
}

export default TalentPanel
