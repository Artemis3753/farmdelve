// 호가 처음엔 순백이고 그다음부터 제 색인지 본다. 진짜 호 원본(sword-slash)을 진짜 프레임에 그려서 픽셀을 센다.

import { describe, expect, test, vi } from 'vitest'
import { clearFrame, createFrame, createFx } from './pixelfx/core/index.js'
import * as swordSlash from './pixelfx/fx/melee/sword-slash.js'
import { WHITE_SECONDS, whiteFirst } from './whiteFlash.js'

const RAGE = ['#3a0a14', '#7a1420', '#c9281f', '#ff7a2a', '#ffd27a', '#ffffff']

// 이펙트를 seconds초 흘린 뒤 한 프레임에 그리고, 칠해진 화소(불투명도와 상관없이 색만)를 돌려준다.
function paintedAfter(mod, seconds) {
  const frame = createFrame(120, 120, -60, -60)
  const fx = createFx(mod, { x: 0, y: 0, palette: RAGE, radius: 40 })
  // 앱처럼 짧은 걸음으로 흘린다.
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) fx.update(1 / 60)
  clearFrame(frame)
  fx.draw(frame)
  return [...frame.color].filter((c) => c !== 0).map((c) => c & 0xffffff)
}

const WHITE_RGB = 0xffffff

describe('whiteFirst', () => {
  test('the arc is pure white while the blade sweeps', () => {
    const painted = paintedAfter(whiteFirst(swordSlash), WHITE_SECONDS / 2)
    expect(painted.length).toBeGreaterThan(20)
    expect(painted.every((rgb) => rgb === WHITE_RGB)).toBe(true)
  })

  test('then it turns to its own colours', () => {
    const painted = paintedAfter(whiteFirst(swordSlash), WHITE_SECONDS + 0.06)
    expect(painted.length).toBeGreaterThan(20)
    // 불똥 같은 입자는 팔레트와 따로 색을 갖는다. 호 자체가 제 색으로 돌아왔는지는 팔레트의 붉은 칸(#c9281f)이 칠해졌는지로
    // 본다. 화소는 0xAABBGGRR 순서로 담겨서 rgb로는 0x1f28c9다.
    expect(painted).toContain(0x1f28c9)
  })

  // 감싸지 않은 원본은 첫 프레임부터 팔레트 여러 칸을 쓴다 — 감싸개가 하얗게 만든 것이라는 대조군이다.
  test('the plain effect is not white at the same moment', () => {
    const painted = paintedAfter(swordSlash, WHITE_SECONDS / 2)
    expect(painted.some((rgb) => rgb !== WHITE_RGB)).toBe(true)
  })

  // 갈아 끼우는 순간 모양이 튀면 흰 호가 사라지고 다른 모양이 나타난 것처럼 보인다. 칠한 자리가 같아야 한다.
  test('the white and coloured arcs cover the same pixels', () => {
    const cover = (mod, seconds) => {
      const frame = createFrame(120, 120, -60, -60)
      const fx = createFx(mod, { x: 0, y: 0, palette: RAGE, radius: 40 })
      for (let t = 0; t < seconds - 1e-9; t += 1 / 60) fx.update(1 / 60)
      fx.draw(frame)
      return [...frame.color].map((c) => c !== 0)
    }
    const at = WHITE_SECONDS - 1 / 30
    expect(cover(whiteFirst(swordSlash), at)).toEqual(cover(swordSlash, at))
  })

  // 움직임 줄이기: 흰 번쩍임 없이 처음부터 제 색이어야 한다. node에는 window가 없어 가짜를 끼워 넣는다.
  test('with reduced motion it skips the white flash', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      const painted = paintedAfter(whiteFirst(swordSlash), WHITE_SECONDS / 2)
      expect(painted).toContain(0x1f28c9)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('both versions advance together', () => {
    const update = vi.fn()
    const created = []
    const mod = {
      meta: { duration: 1 },
      create: (o) => {
        created.push(o)
        return { update, draw: vi.fn() }
      },
    }
    const fx = createFx(whiteFirst(mod), { palette: ['#123456', '#abcdef'] })
    fx.update(0.01)
    expect(created).toHaveLength(2)
    expect(update).toHaveBeenCalledTimes(2 * Math.max(1, Math.ceil(0.01 * 120 - 1e-9)))
    expect(created.map((o) => o.palette)).toContainEqual(['#ffffff', '#ffffff'])
  })
})
