import { useState } from 'react'
import { isMuted, setMuted } from '../audio.js'
import { t } from '../i18n.js'

// 모든 화면의 같은 자리(왼쪽 아래)에 있다. 화면이 바뀌어도 그대로라 App이 아니라 main.jsx가 그린다.
function MuteButton() {
  // audio.js가 정본이고 이것은 아이콘을 다시 그리기 위한 사본이다. 바꾸는 곳이 이 버튼뿐이라 어긋나지 않는다.
  const [off, setOff] = useState(isMuted)

  function handleClick(event) {
    setMuted(!off)
    setOff(!off)
    // 포커스가 남으면 전투 중에 누른 스페이스나 엔터가 소리를 껐다 켠다.
    event.currentTarget.blur()
  }

  return (
    <button type="button" className="mute-button" aria-label={t('Sound')} aria-pressed={!off} onClick={handleClick}>
      <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
        <path d="M1 4h2v4H1zM3 3h1v6H3zM4 2h1v8H4zM5 1h1v10H5z" />
        {off
          ? <path d="M7 4h1v1H7zM8 5h1v2H8zM7 7h1v1H7zM9 4h1v1H9zM9 7h1v1H9z" />
          : <path d="M7 4h1v4H7zM9 2h1v1H9zM10 3h1v6h-1zM9 9h1v1H9z" />}
      </svg>
    </button>
  )
}

export default MuteButton
