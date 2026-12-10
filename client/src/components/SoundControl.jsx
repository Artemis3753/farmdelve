import { useEffect, useState } from 'react'
import { getVolume, isMuted, setMuted, setVolume } from '../audio.js'
import { t } from '../i18n.js'

// [audio.js의 종류, 화면 라벨]
const SLIDERS = [
  ['music', 'Music'],
  ['sound', 'Effects'],
]

// 슬라이더가 쓰는 키. 이 키만 창 밖으로 내보내지 않는다.
const SLIDER_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']

function VolumeSlider({ kind, label }) {
  const [percent, setPercent] = useState(() => Math.round(getVolume(kind) * 100))

  function handleChange(event) {
    const next = Number(event.target.value)
    setVolume(kind, next / 100)
    setPercent(next)
  }

  // 마을과 던전은 window에서 방향키를 받아 기본 동작을 막고 캐릭터를 움직인다. 슬라이더에 포커스가 있을 때는
  // 거기까지 가지 않게 막아야 방향키로 음량이 바뀐다. WASD는 그대로 보낸다.
  function handleKeyDown(event) {
    if (SLIDER_KEYS.includes(event.code)) event.stopPropagation()
  }

  return (
    <label className="volume-row">
      <span>{t(label)}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={10}
        value={percent}
        style={{ '--fill': `${percent}%` }}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        // 마우스로 만진 뒤 포커스가 남으면 걸으려고 누른 방향키가 음량을 바꾼다.
        onPointerUp={(event) => event.currentTarget.blur()}
      />
      <span>{percent}%</span>
    </label>
  )
}

// 모든 화면의 같은 자리(왼쪽 아래)에 있다. 화면이 바뀌어도 그대로라 App이 아니라 main.jsx가 그린다.
// 창을 열어도 게임은 멈추지 않는다.
function SoundControl() {
  // audio.js가 정본이고 이것은 아이콘을 다시 그리기 위한 사본이다. 바꾸는 곳이 이 버튼뿐이라 어긋나지 않는다.
  const [off, setOff] = useState(isMuted)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    function handleKeyDown(event) {
      if (event.code === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open])

  // 두 버튼 다 누른 뒤 포커스를 버린다. 남으면 전투 중에 누른 스페이스나 엔터가 다시 누른 것이 된다.
  function handleMute(event) {
    setMuted(!off)
    setOff(!off)
    event.currentTarget.blur()
  }

  function handleSettings(event) {
    setOpen(!open)
    event.currentTarget.blur()
  }

  return (
    <div className="sound-control">
      <button type="button" className="mute-button" aria-label={t('Sound')} aria-pressed={!off} onClick={handleMute}>
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
          <path d="M1 4h2v4H1zM3 3h1v6H3zM4 2h1v8H4zM5 1h1v10H5z" />
          {off
            ? <path d="M7 4h1v1H7zM8 5h1v2H8zM7 7h1v1H7zM9 4h1v1H9zM9 7h1v1H9z" />
            : <path d="M7 4h1v4H7zM9 2h1v1H9zM10 3h1v6h-1zM9 9h1v1H9z" />}
        </svg>
      </button>

      <button
        type="button"
        className="settings-button"
        aria-label={t('Settings')}
        aria-expanded={open}
        onClick={handleSettings}
      >
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
          <path d="M5 0h2v1H5zM2 1h2v1H2zM5 1h2v1H5zM8 1h2v1H8zM2 2h8v1H2zM3 3h6v1H3zM1 4h4v1H1zM7 4h4v1H7zM0 5h4v2H0zM8 5h4v2H8zM1 7h4v1H1zM7 7h4v1H7zM3 8h6v1H3zM2 9h8v1H2zM2 10h2v1H2zM5 10h2v1H5zM8 10h2v1H8zM5 11h2v1H5z" />
        </svg>
      </button>

      {open && (
        <div className="volume-panel">
          {SLIDERS.map(([kind, label]) => (
            <VolumeSlider key={kind} kind={kind} label={label} />
          ))}
        </div>
      )}
    </div>
  )
}

export default SoundControl
