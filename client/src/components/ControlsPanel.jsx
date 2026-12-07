import { useEffect } from 'react'
import { CONTROLS } from '../controls.js'
import { t } from '../i18n.js'

// 조작 가이드 창. 특성 창(TalentPanel)과 같은 틀(.run-result)이고, 같은 이유로 Esc로도 닫힌다.
function ControlsPanel({ onClose }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.code === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <section className="run-result">
      <h2 className="run-result-title">{t('Controls')}</h2>
      <dl className="controls-list">
        {CONTROLS.map(([action, keys]) => (
          <div key={action} className="controls-row">
            <dt>{t(action)}</dt>
            <dd>{t(keys)}</dd>
          </div>
        ))}
      </dl>
      {/* 열자마자 Enter로도 닫을 수 있게 초점을 준다(특성 창의 Close와 같다). */}
      <button type="button" className="hud-button" onClick={onClose} autoFocus>{t('Close')}</button>
    </section>
  )
}

export default ControlsPanel
