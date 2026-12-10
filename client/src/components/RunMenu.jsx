import { t } from '../i18n.js'

// 전투 중 Esc나 포기 버튼으로 여는 창. 버튼만 그리고, 열고 닫는 것과 키 입력은 Dungeon.jsx가 맡는다.
// 창이 떠 있어도 전투는 멈추지 않는다(2026-12-10 J 결정) — 기록은 서버 시계로 재서, 화면만 멈추면 어긋난다.
function RunMenu({ onResume, onRestart, onTiers, onHome }) {
  return (
    <section className="run-result run-menu">
      <h2 className="run-result-title">{t('Menu')}</h2>
      {/* 열자마자 Enter로 닫을 수 있게 초점을 준다. 실수로 눌러도 런이 끝나지 않는 쪽이다. */}
      <button type="button" className="hud-button" onClick={onResume} autoFocus>{t('Resume')}</button>
      <button type="button" className="hud-button" onClick={onRestart}>{t('Try again')}</button>
      <button type="button" className="hud-button" onClick={onTiers}>{t('Tiers')}</button>
      <button type="button" className="hud-button" onClick={onHome}>{t('Leave')}</button>
    </section>
  )
}

export default RunMenu
