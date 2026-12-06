// 죽은 몬스터가 남기는 파편의 테스트. 구현을 일부러 망가뜨려(아래 "변이") 각 시험이 실패하는 것을 확인했다.

import { describe, expect, test, vi } from 'vitest'
import {
  DEBRIS_COLORS, DEBRIS_COUNT, DEBRIS_MS, DISTANCE_MIN, DISTANCE_RANGE, FADE_MS, FADE_START_MS,
  SIZE_LARGE, SIZE_SMALL, debrisFor, drawDebris, makeDebris, pieceAt, toneColor,
} from './debris.js'
import { MONSTER_SHEETS } from './sprites.js'

const NONE = { x: 0, y: 0 }
const positions = { 7: { x: 5, y: 2 }, player: { x: 3, y: 2 } }
const positionOf = (id) => positions[id]

describe('makeDebris', () => {
  // D1: 같은 사건은 다시 그려도 같은 모양이어야 한다(Math.random이면 깨진다).
  test('is deterministic for the same seed', () => {
    expect(makeDebris(42, 5, { x: 1, y: 0 })).toEqual(makeDebris(42, 5, { x: 1, y: 0 }))
  })

  // D2: 사건 번호가 다르면 모양도 달라야 한다(시드를 무시하면 모든 죽음이 같은 모양이다).
  test('differs between seeds', () => {
    expect(makeDebris(1, 5, NONE)).not.toEqual(makeDebris(2, 5, NONE))
  })

  test('makes the requested number of pieces', () => {
    expect(makeDebris(3, 4, NONE)).toHaveLength(4)
    expect(makeDebris(3, 6, NONE)).toHaveLength(6)
  })

  // D3: 영웅 반대쪽으로 튄다. 조각 전부가 오른쪽(+x)으로 떨어져야 한다(방향을 무시하면 왼쪽 조각이 나온다).
  test('lands every piece on the far side from the hero', () => {
    for (let seed = 0; seed < 50; seed++) {
      for (const piece of makeDebris(seed, DEBRIS_COUNT, { x: 1, y: 0 })) expect(piece.landX).toBeGreaterThan(0)
      for (const piece of makeDebris(seed, DEBRIS_COUNT, { x: -4, y: 0 })) expect(piece.landX).toBeLessThan(0)
    }
  })

  // D4: 방향이 없으면(같은 칸) 한쪽으로 치우치지 않고 사방으로 퍼진다.
  test('spreads in every direction without a direction hint', () => {
    const pieces = makeDebris(9, 6, NONE)
    expect(pieces.some((p) => p.landX > 0)).toBe(true)
    expect(pieces.some((p) => p.landX < 0)).toBe(true)
    expect(pieces.some((p) => p.landY > 0)).toBe(true)
    expect(pieces.some((p) => p.landY < 0)).toBe(true)
  })

  // D5: 조각 크기는 2~3 아트 픽셀, 거리는 정한 범위 안, 둘 다 섞여서 나온다.
  test('keeps size and distance in range', () => {
    const sizes = new Set()
    for (let seed = 0; seed < 40; seed++) {
      for (const piece of makeDebris(seed, DEBRIS_COUNT, NONE)) {
        sizes.add(piece.size)
        // 세로는 눌려 있어서 가로 성분의 거리가 가장 정확하다 — 바깥 한계만 본다.
        const reach = Math.hypot(piece.landX, piece.landY)
        expect(reach).toBeGreaterThanOrEqual(DISTANCE_MIN * 0.6 - 1e-9)
        expect(reach).toBeLessThanOrEqual(DISTANCE_MIN + DISTANCE_RANGE + 1e-9)
      }
    }
    expect([...sizes].sort()).toEqual([SIZE_SMALL, SIZE_LARGE])
  })
})

describe('pieceAt', () => {
  const piece = { landX: 10, landY: 4, hop: 8, flight: 300, size: 2, tone: 0 }

  // P1: 출발은 몸 높이에서, 도착은 바닥에서, 제자리다.
  test('starts at the body and lands on its target', () => {
    const start = pieceAt(piece, 0)
    expect(start.x).toBe(0)
    expect(start.y).toBeLessThan(0)
    const land = pieceAt(piece, 300)
    expect(land.x).toBeCloseTo(10)
    expect(land.y).toBeCloseTo(4)
  })

  // P2: 날아가는 중간에 도착 높이보다 위(세로 오프셋이 더 작음)로 솟는다. 직선이면 깨진다.
  test('rises above the straight line while flying', () => {
    const mid = pieceAt(piece, 150)
    expect(mid.y).toBeLessThan(piece.landY / 2 - piece.hop / 2)
  })

  // P3: 내려앉은 뒤에는 움직이지 않는다.
  test('stays put after landing', () => {
    expect(pieceAt(piece, 400)).toEqual(pieceAt(piece, 900))
  })

  // P4: 누워 있는 동안은 선명하고, 흐려지기 시작한 뒤 사라진다.
  test('stays opaque, then fades out quickly', () => {
    expect(pieceAt(piece, FADE_START_MS).alpha).toBe(1)
    expect(pieceAt(piece, FADE_START_MS + FADE_MS / 2).alpha).toBeCloseTo(0.5)
    expect(pieceAt(piece, DEBRIS_MS).alpha).toBe(0)
    expect(pieceAt(piece, DEBRIS_MS + 500).alpha).toBe(0)
  })

  // P5: 사건 직후(시작 시각보다 이른 프레임)에도 NaN 없이 출발 자리에 있다.
  test('clamps negative elapsed time', () => {
    expect(pieceAt(piece, -20)).toEqual(pieceAt(piece, 0))
  })
})

describe('debrisFor', () => {
  const death = { type: 'death', target: 7, seq: 11 }

  test('makes one debris effect at the dead monster with its colours', () => {
    const [effect, ...rest] = debrisFor(death, 1234, positionOf, 'Mouse')
    expect(rest).toEqual([])
    expect(effect).toMatchObject({ kind: 'debris', x: 5, y: 2, start: 1234, duration: DEBRIS_MS, colors: DEBRIS_COLORS.Mouse })
    expect(effect.pieces).toHaveLength(DEBRIS_COUNT)
  })

  // F1: 영웅(3칸)이 몬스터(5칸)의 왼쪽에 있으니 조각은 오른쪽으로 날아간다.
  test('throws the pieces away from the hero', () => {
    const [effect] = debrisFor(death, 0, positionOf, 'Larva')
    for (const piece of effect.pieces) expect(piece.landX).toBeGreaterThan(0)
  })

  // F2: 허수아비는 죽지 않으므로 사건이 와도 파편이 없다. 표에 넣으면 깨진다.
  test('makes nothing for the training dummy', () => {
    expect(debrisFor(death, 0, positionOf, MONSTER_SHEETS.Dummy)).toEqual([])
  })

  test('makes nothing for an unknown sheet (the boss) or an unseen body', () => {
    expect(debrisFor(death, 0, positionOf, undefined)).toEqual([])
    expect(debrisFor({ ...death, target: 99 }, 0, positionOf, 'Mouse')).toEqual([])
  })

  // F3: 플레이어의 죽음과 다른 사건은 파편이 아니다.
  test('ignores the player death and other events', () => {
    expect(debrisFor({ type: 'death', target: 'player', seq: 1 }, 0, positionOf, 'Mouse')).toEqual([])
    expect(debrisFor({ type: 'damage', target: 7, seq: 1 }, 0, positionOf, 'Mouse')).toEqual([])
  })

  // F4: 몬스터 시트마다 색이 있고(허수아비만 없다), 전부 #rrggbb 2~3색이다.
  test('has 2-3 hex colours for every dying monster sheet and none for the dummy', () => {
    for (const sheet of Object.values(MONSTER_SHEETS)) {
      if (sheet === 'Dummy') {
        expect(DEBRIS_COLORS[sheet]).toBeUndefined()
        continue
      }
      const colors = DEBRIS_COLORS[sheet]
      expect(colors.length).toBeGreaterThanOrEqual(2)
      expect(colors.length).toBeLessThanOrEqual(3)
      for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})

describe('toneColor', () => {
  test('maps 0..1 onto the colour list, including the top edge', () => {
    const colors = ['#000001', '#000002', '#000003']
    expect(toneColor(colors, 0)).toBe('#000001')
    expect(toneColor(colors, 0.5)).toBe('#000002')
    expect(toneColor(colors, 0.999)).toBe('#000003')
    expect(toneColor(colors, 1)).toBe('#000003')
  })
})

describe('drawDebris', () => {
  function fakeCtx() {
    return { fillRect: vi.fn(), globalAlpha: 1, fillStyle: '' }
  }
  const effect = {
    colors: ['#112233'],
    pieces: [{ landX: 10, landY: 4, hop: 8, flight: 300, size: 3, tone: 0 }],
  }

  // R1: 레티나(dpr 2)에서 모든 가장자리가 0.5px 격자에 있다 — 흐려지지 않는다.
  test('draws on whole device pixels', () => {
    const ctx = fakeCtx()
    drawDebris(ctx, effect, 437, 123.37, 41.91, 3.3, 2)
    expect(ctx.fillRect).toHaveBeenCalledTimes(1)
    for (const value of ctx.fillRect.mock.calls[0]) expect(Math.abs(value * 2 - Math.round(value * 2))).toBeLessThan(1e-9)
  })

  // R2: 다 흐려진 조각은 그리지 않고, 끝나면 투명도를 되돌려 놓는다(다음 그림이 반투명해지지 않게).
  test('skips fully faded pieces and restores alpha', () => {
    const ctx = fakeCtx()
    drawDebris(ctx, effect, DEBRIS_MS, 0, 0, 3, 1)
    expect(ctx.fillRect).not.toHaveBeenCalled()
    drawDebris(ctx, effect, FADE_START_MS + 50, 0, 0, 3, 1)
    expect(ctx.fillRect).toHaveBeenCalledTimes(1)
    expect(ctx.globalAlpha).toBe(1)
  })

  // R3: 조각 크기는 아트 픽셀 크기 × 배율이다(정수 배율에서).
  test('sizes the fragment from art pixels', () => {
    const ctx = fakeCtx()
    drawDebris(ctx, effect, 500, 0, 0, 3, 1)
    const [, , w, h] = ctx.fillRect.mock.calls[0]
    expect(w).toBe(9)
    expect(h).toBe(9)
  })
})
