import { FRAME_SIZE } from '../sprites.js'

// 먼지 칸의 왼쪽 위가 떠난 칸의 왼쪽 위에서 얼마나 떨어져 있는지(아트 px). 칸(16px)보다 넓은 32px 그림이라
// 왼쪽으로 8px 나가 가운데가 맞고, 아래로 3px 내려가 발 높이에 인다. 그림을 만든 fx.mjs의 DUST와 같은 값이다.
const OFFSET = { x: -8, y: 3 }

// 걷는 주인공의 발먼지(홈, 단수 방). puffs는 useWalk가 걸음마다 쌓는 목록이고, 띠가 끝나면 onDone(id)으로
// 그 항목만 지운다. Avatar보다 먼저 그려서 몸과 그림자 아래에 깔린다.
function FootDust({ puffs, onDone, scale }) {
  const tile = FRAME_SIZE * scale
  return puffs.map(({ id, x, y, direction }) => (
    <div
      key={id}
      className="foot-dust"
      // 시트의 줄이 걸은 방향이다(CSS에서 고름).
      data-direction={direction}
      style={{ left: x * tile + OFFSET.x * scale, top: y * tile + OFFSET.y * scale }}
      onAnimationEnd={() => onDone(id)}
    />
  ))
}

export default FootDust
