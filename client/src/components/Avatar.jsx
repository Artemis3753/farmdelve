import { FRAME_SIZE, HERO_RISE } from '../sprites.js'
import { STEP_MS } from '../useWalk.js'

// 한 칸을 미끄러지는 시간. 걸음 간격과 똑같으면 프레임이 조금 늦을 때마다 다 와서 멈칫하므로 조금 길게
// 잡는다(던전의 SLIDE_MS와 같은 이유).
const GLIDE_MS = STEP_MS + 30

// 걸어 다니는 주인공(홈, 단수 방). 그림이 칸보다 커서 발을 칸 바닥에 맞추고 머리가 위로 나간다.
//
// name을 주면 머리 위에 이름표를 단다(마을). 이름표가 캐릭터 안에 있어서 같이 미끄러진다.
function Avatar({ player, walking, scale, name, nameSize }) {
  const tile = FRAME_SIZE * scale
  return (
    <div
      className={`avatar${walking ? ' avatar-walking' : ''}`}
      data-facing={player.facing}
      style={{
        left: player.x * tile,
        top: player.y * tile - HERO_RISE * scale,
        transitionDuration: `${GLIDE_MS}ms`,
        // 네 프레임이 두 걸음에 한 바퀴 돈다.
        animationDuration: `${STEP_MS * 2}ms`,
      }}
    >
      {name && (
        <span className="avatar-name" style={{ fontSize: nameSize }}>
          {name}
        </span>
      )}
    </div>
  )
}

export default Avatar
