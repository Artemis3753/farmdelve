// 어둠과 주인공의 등불. 헛간 그림 위, 칸과 몸의 아래에 놓는다. 몸까지 어둡게 하면 싸움이 안 보인다.
//
// canvas의 속 크기는 화면이 아니라 아트 픽셀이다(화면 px / 배율). CSS가 키우므로 빛의 계단도 픽셀 그림과
// 같은 굵기가 되고, 칠할 넓이가 배율의 제곱만큼 준다.
//
// 주인공은 언제나 화면의 같은 가로 자리에 있어서, 빛은 세로로 걸을 때만 움직인다. 매 프레임 자리만 확인하고,
// 달라졌을 때만 다시 그린다.

import { useEffect, useRef } from 'react'
import { slideAt } from '../motion.js'
import { FRAME_SIZE } from '../sprites.js'

// 어둠의 색과 가장 짙은 곳의 불투명도.
const DARK = [14, 8, 26]
const DARK_ALPHA = 0.5

// 등불이 닿는 반지름(아트 px)과, 어둠이 걷히는 계단의 수. 3/4 시점의 바닥에 놓인 빛이라 세로로 납작하다.
const RADIUS = 120
const FLATTEN = 0.75
const STEPS = 7

// 4×4 디더 행렬(Bayer). 계단과 계단 사이를 점으로 섞는다. 그냥 나누면 동심원 테두리가 보인다.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

// 주인공이 (cx, cy)에 있을 때의 어둠 한 장. 픽셀마다 계산하므로 세로 자리가 바뀔 때만 부른다.
function paintDarkness(ctx, width, height, cx, cy) {
  const image = ctx.createImageData(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x - cx, (y - cy) / FLATTEN) / RADIUS
      // 가운데 0, 등불 밖 1. 가까이는 천천히, 가장자리는 빨리 어두워진다.
      const dark = Math.min(1, distance) ** 1.6
      const threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16
      const level = Math.min(STEPS, Math.floor(dark * STEPS + threshold)) / STEPS
      image.data.set([...DARK, Math.round(level * DARK_ALPHA * 255)], (y * width + x) * 4)
    }
  }
  ctx.putImageData(image, 0, 0)
}

function LightLayer({ motionsRef, width, height, mapTop, heroLeft, scale }) {
  const canvasRef = useRef(null)
  const artWidth = Math.ceil(width / scale)
  const artHeight = Math.ceil(height / scale)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    canvas.width = artWidth
    canvas.height = artHeight

    const centerX = Math.round(heroLeft / scale) + FRAME_SIZE / 2

    let paintedY = null
    let frameId
    function draw(now) {
      frameId = requestAnimationFrame(draw)
      const { y } = slideAt(motionsRef.current.get('player').tile, now)
      const centerY = Math.round((mapTop + y) / scale) + FRAME_SIZE / 2
      if (centerY === paintedY) return
      paintDarkness(ctx, artWidth, artHeight, centerX, centerY)
      paintedY = centerY
    }
    frameId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frameId)
  }, [motionsRef, artWidth, artHeight, mapTop, heroLeft, scale])

  return (
    <canvas
      ref={canvasRef}
      className="light-layer"
      style={{ width: artWidth * scale, height: artHeight * scale }}
    />
  )
}

export default LightLayer
