// 어둠과 주인공의 등불. 헛간 그림 위, 칸과 몸의 아래에 놓는다. 몸까지 어둡게 하면 싸움이 안 보인다.
//
// canvas의 속 크기는 화면이 아니라 아트 픽셀이다(화면 px / 배율). CSS가 키우므로 빛의 계단도 픽셀 그림과
// 같은 굵기가 되고, 칠할 넓이가 배율의 제곱만큼 준다.
//
// 주인공은 언제나 화면의 같은 가로 자리에 있어서, 빛은 세로로만 움직인다. 그래서 어둠은 창 크기가 바뀔 때 한 번만
// 칠하고, 걸을 때는 canvas를 위아래로 옮기기만 한다. 매 프레임 다시 칠하면 픽셀 수만 번의 계산이 되풀이돼서 느린
// 기계에서 프레임이 빠졌다(2026-12-05). 옮겨도 화면 위아래가 비지 않게, canvas를 빛이 움직이는 거리만큼 더 길게
// 만들어 두고 아랫줄에 선 자리를 기준으로 칠한 뒤 위로만 당긴다.

import { useEffect, useRef } from 'react'
import { CORRIDOR_HEIGHT } from '../combat/rules.js'
import { darknessAt } from '../light.js'
import { slideAt } from '../motion.js'
import { visualNow } from '../hitStop.js'
import { FRAME_SIZE } from '../sprites.js'

// 어둠의 색과 가장 짙은 곳의 불투명도.
const DARK = [14, 8, 26]
const DARK_ALPHA = 0.5

// 어둠이 걷히는 계단의 수.
const STEPS = 7

// 빛이 위아래로 움직이는 거리(아트 px). 맨 윗줄에서 맨 아랫줄까지다.
const LIGHT_TRAVEL = (CORRIDOR_HEIGHT - 1) * FRAME_SIZE

// 4×4 디더 행렬(Bayer). 계단과 계단 사이를 점으로 섞는다. 그냥 나누면 동심원 테두리가 보인다.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

// 주인공이 (cx, cy)에 있을 때의 어둠 한 장. 픽셀마다 계산하므로 창 크기가 바뀔 때만 부른다.
//
// 옮긴 거리가 4의 배수면 디더 무늬가 다시 칠한 것과 같다. 칸에 서 있을 때는 언제나 그렇다(칸 = 16 아트 px).
function paintDarkness(ctx, width, height, cx, cy) {
  const image = ctx.createImageData(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dark = darknessAt(x - cx, y - cy)
      const threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16
      const level = Math.min(STEPS, Math.floor(dark * STEPS + threshold)) / STEPS
      image.data.set([...DARK, Math.round(level * DARK_ALPHA * 255)], (y * width + x) * 4)
    }
  }
  ctx.putImageData(image, 0, 0)
}

function LightLayer({ motionsRef, slowFromRef, stopsRef, width, height, mapTop, heroLeft, scale }) {
  const canvasRef = useRef(null)
  const artWidth = Math.ceil(width / scale)
  const artHeight = Math.ceil(height / scale)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    canvas.width = artWidth
    canvas.height = artHeight + LIGHT_TRAVEL

    const centerX = Math.round(heroLeft / scale) + FRAME_SIZE / 2
    // 칠할 때의 빛의 세로 자리: 주인공이 아랫줄에 섰을 때.
    const paintedY = Math.round(mapTop / scale) + LIGHT_TRAVEL + FRAME_SIZE / 2
    paintDarkness(ctx, artWidth, canvas.height, centerX, paintedY)

    let shownY = null
    function place(realNow) {
      const now = visualNow(realNow, slowFromRef.current, stopsRef.current)
      const { y } = slideAt(motionsRef.current.get('player').tile, now)
      const centerY = Math.round((mapTop + y) / scale) + FRAME_SIZE / 2
      if (centerY === shownY) return
      // 아트 px 단위로만 옮긴다. 그 사이 값이면 어둠의 픽셀이 그림의 픽셀과 어긋난다.
      canvas.style.transform = `translateY(${(centerY - paintedY) * scale}px)`
      shownY = centerY
    }
    // 첫 자리는 루프를 기다리지 않고 바로 맞춘다. 기다리면 칠해 둔 자리(아랫줄)가 한 번 보일 수 있다.
    place(performance.now())

    let frameId = requestAnimationFrame(function loop(now) {
      place(now)
      frameId = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(frameId)
  }, [motionsRef, slowFromRef, stopsRef, artWidth, artHeight, mapTop, heroLeft, scale])

  return (
    <canvas
      ref={canvasRef}
      className="light-layer"
      style={{ width: artWidth * scale, height: (artHeight + LIGHT_TRAVEL) * scale }}
    />
  )
}

export default LightLayer
