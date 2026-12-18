// 헛간의 벽과 바닥. 조각 그림을 복도 길이만큼 이어 붙여 두고, useMotions가 통째로 민다. 칸·몸보다 아래다.
//
// canvas가 아니라 <img>인 이유: 바닥은 한 번 놓으면 바뀌지 않으므로, 브라우저가 밀기만 하면 되고 매 프레임
// 다시 그릴 것이 없다.

import { CHUNK_TILES, WALL_HEIGHT, chunkAt } from '../barn.js'
import { CORRIDOR_HEIGHT, CORRIDOR_LENGTH } from '../combat/rules.js'
import { floorOfTier } from '../hall.js'
import { FRAME_SIZE } from '../sprites.js'

const CHUNK_COUNT = CORRIDOR_LENGTH / CHUNK_TILES

// 조각 그림의 세로(아트 px). 아래 테두리는 따로 있는 그림이다.
const CHUNK_HEIGHT = WALL_HEIGHT + CORRIDOR_HEIGHT * FRAME_SIZE
const LIP_HEIGHT = 12

// top은 복도 윗변의 화면 자리(px)다. 벽이 그 위로 나가고, 창이 낮으면 벽의 위쪽이 화면 밖으로 잘린다.
function BarnLayer({ barnRef, scale, top, tier }) {
  // 2층 단(11~)은 지하 숙성 창고 그림이다. 연습장은 tier가 없어 1층 그림을 쓴다.
  const folder = floorOfTier(tier) > 1 ? 'barnDeep' : 'barn'
  const chunkWidth = CHUNK_TILES * FRAME_SIZE * scale
  const corridorWidth = CHUNK_COUNT * chunkWidth
  const height = CHUNK_HEIGHT * scale

  return (
    <div ref={barnRef} className="barn" style={{ top: top - WALL_HEIGHT * scale }}>
      {Array.from({ length: CHUNK_COUNT }, (_, index) => (
        <img
          key={index}
          src={`/art/${folder}/chunk-${chunkAt(index)}.png`}
          alt=""
          style={{ left: index * chunkWidth, width: chunkWidth, height }}
        />
      ))}
      {/* 양 끝은 폭을 적지 않는다. 높이만 정하면 그림의 비율대로 정해진다. */}
      <img src={`/art/${folder}/end-left.png`} alt="" style={{ right: 0, height }} />
      <img src={`/art/${folder}/end-right.png`} alt="" style={{ left: corridorWidth, height }} />
      <div
        className="barn-lip"
        style={{
          top: height,
          width: corridorWidth,
          height: LIP_HEIGHT * scale,
          backgroundSize: `${chunkWidth}px ${LIP_HEIGHT * scale}px`,
        }}
      />
    </div>
  )
}

export default BarnLayer
