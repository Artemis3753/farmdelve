// 강해진 보스의 오라. SpriteLayer가 몸 뒤(back)와 앞(front)을 나눠 그려야 해서, pixelfx의 작은 그림 두 장을
// 층별로 들고 있는다. 몸 위에 덮는 EffectLayer에서 그리면 불꽃이 보스와 옆의 주인공을 가린다.

import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js'
import * as furyAura from './pixelfx/fx/status/fury-aura.js'
import { FRAME_SIZE } from './sprites.js'

const [WIDTH, HEIGHT] = furyAura.meta.size
const [ORIGIN_X, ORIGIN_Y] = furyAura.meta.origin

// 맨 윗줄의 보스도 불꽃 끝이 잘리지 않게 복도 위로 더 둬야 하는 길이(아트 픽셀).
export const AURA_RISE = 52

function createLayer() {
  const frame = createFrame(WIDTH, HEIGHT)
  const art = document.createElement('canvas')
  art.width = WIDTH
  art.height = HEIGHT
  const artCtx = art.getContext('2d')
  return { frame, art, artCtx, pixels: artCtx.createImageData(WIDTH, HEIGHT) }
}

export function createBossAura() {
  const fx = createFx(furyAura, { x: ORIGIN_X, y: ORIGIN_Y })
  const layers = { back: createLayer(), front: createLayer() }

  return {
    // dt초 흘리고 두 층을 다시 그린다.
    update(intensity, dt) {
      fx.options.intensity = intensity
      fx.update(dt)
      for (const [name, { frame, artCtx, pixels }] of Object.entries(layers)) {
        clearFrame(frame)
        fx.draw(frame, name)
        composite(frame, pixels.data, null)
        artCtx.putImageData(pixels, 0, 0)
      }
    },
    // (left, top)은 보스 가운데 칸의 왼쪽 위(화면 px)다. 원점은 3×3칸의 아래 가운데, 두 발 사이다.
    draw(ctx, name, left, top, scale) {
      ctx.drawImage(
        layers[name].art,
        left + (FRAME_SIZE / 2 - ORIGIN_X) * scale, top + (FRAME_SIZE * 1.5 - ORIGIN_Y) * scale,
        WIDTH * scale, HEIGHT * scale,
      )
    },
  }
}
