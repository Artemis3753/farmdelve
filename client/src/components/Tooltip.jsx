import { createPortal } from 'react-dom'

const GAP = 6

// 가리킨 것 옆에 뜨는 상자. body에 바로 그린다(portal) — 제작 창 같은 스크롤 상자 안에 그리면 밖으로 나간 부분이
// 잘린다. 화면의 아래쪽 절반이면 위로, 오른쪽 절반이면 왼쪽으로 펼쳐서 상자 크기를 재지 않고도 창 안에 남는다.
function Tooltip({ title, titleClass, meta, lines, sources, at }) {
  // 소수점 px에 놓이면 픽셀 글꼴이 번진다.
  const place = {
    ...(at.top > window.innerHeight / 2
      ? { bottom: Math.round(window.innerHeight - at.top) + GAP }
      : { top: Math.round(at.bottom) + GAP }),
    ...(at.left > window.innerWidth / 2
      ? { right: Math.round(window.innerWidth - at.right) }
      : { left: Math.round(at.left) }),
  }

  return createPortal(
    <div className="hover-tooltip" style={place} role="tooltip">
      <p className={`hover-tooltip-title${titleClass ? ` ${titleClass}` : ''}`}>{title}</p>
      <p className="hover-tooltip-meta">{meta}</p>

      {lines.length > 0 && (
        <div className="hover-tooltip-section">
          {lines.map(({ label, value, diff, className }) => (
            <p key={label} className={`hover-tooltip-row${className ? ` ${className}` : ''}`}>
              <span>{label}</span>
              {value !== undefined && (
                <span>
                  {value}
                  {diff !== undefined && (
                    <span className={diff > 0 ? 'tooltip-up' : 'tooltip-down'}> ({diff > 0 ? `+${diff}` : diff})</span>
                  )}
                </span>
              )}
            </p>
          ))}
        </div>
      )}

      {sources.length > 0 && (
        <div className="hover-tooltip-section hover-tooltip-sources">
          {sources.map((source) => (
            <span key={source} className="hover-tooltip-source">{source}</span>
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}

export default Tooltip
