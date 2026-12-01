// 움직임 계산의 테스트. sprites.test.js처럼 구현 뒤에 붙였고, 구현을 망가뜨려 실패하는지 확인했다.

import { describe, expect, test } from 'vitest'
import { cameraLeft, followAll, retarget, slideAt, snap, SLIDE_MS } from './motion.js'

const STEP = 48
const player = { x: 4, y: 4 }
const rat = (id, x, y) => ({ id, x, y })
const start = (monsters = []) => followAll(new Map(), player, monsters, STEP, 0)

describe('slideAt', () => {
  const slide = { from: { x: 0, y: 10 }, to: { x: 100, y: 10 }, start: 1000, duration: 500 }

  test('halfway in time is halfway in space', () => {
    expect(slideAt(slide, 1250)).toEqual({ x: 50, y: 10 })
  })

  test('stays at the end after the duration', () => {
    expect(slideAt(slide, 9999)).toEqual({ x: 100, y: 10 })
  })

  // rAF의 now는 프레임 시작 시각이라 start보다 이를 수 있다.
  test('does not go backwards before the start', () => {
    expect(slideAt(slide, 990)).toEqual({ x: 0, y: 10 })
  })
})

describe('retarget', () => {
  const slide = { from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, start: 0, duration: 500 }

  test('the same destination keeps the slide going', () => {
    expect(retarget(slide, { x: 100, y: 0 }, 300, 500)).toBe(slide)
  })

  test('a new destination starts from where the body is drawn', () => {
    const next = retarget(slide, { x: 100, y: 50 }, 250, 500)
    expect(slideAt(next, 250)).toEqual({ x: 50, y: 0 })
    expect(slideAt(next, 750)).toEqual({ x: 100, y: 50 })
  })
})

describe('followAll', () => {
  test('a body seen for the first time is already in place', () => {
    const motions = start([rat(0, 10, 4)])
    expect(slideAt(motions.get(0).tile, 0)).toEqual({ x: 480, y: 192 })
    expect(slideAt(motions.get('player').tile, 0)).toEqual({ x: 192, y: 192 })
    expect(motions.get(0).movedAt).toBe(-Infinity)
  })

  test('a step slides over SLIDE_MS', () => {
    const motions = followAll(start(), { x: 5, y: 4 }, [], STEP, 1000)
    expect(slideAt(motions.get('player').tile, 1000).x).toBe(192)
    expect(slideAt(motions.get('player').tile, 1000 + SLIDE_MS / 2).x).toBe(216)
    expect(slideAt(motions.get('player').tile, 1000 + SLIDE_MS).x).toBe(240)
    expect(motions.get('player').movedAt).toBe(1000)
  })

  // 틱이 100ms마다 새 상태를 준다. 같은 칸인데 처음부터 다시 미끄러지면 도착하지 못한다.
  test('ticks without a step do not restart the slide', () => {
    let motions = followAll(start(), { x: 5, y: 4 }, [], STEP, 1000)
    motions = followAll(motions, { x: 5, y: 4 }, [], STEP, 1100)
    expect(slideAt(motions.get('player').tile, 1000 + SLIDE_MS).x).toBe(240)
    expect(motions.get('player').movedAt).toBe(1000)
  })

  test('a monster that left the state keeps its last place', () => {
    const motions = followAll(start([rat(0, 10, 4)]), player, [], STEP, 1000)
    expect(slideAt(motions.get(0).tile, 1000)).toEqual({ x: 480, y: 192 })
  })

  test('two monsters on one tile stand apart, and a late one slides aside', () => {
    const motions = start([rat(0, 10, 4), rat(1, 11, 4)])
    const joined = followAll(motions, player, [rat(0, 10, 4), rat(1, 10, 4)], STEP, 1000)
    expect(slideAt(joined.get(0).offset, 1000).x).toBe(0)
    expect(slideAt(joined.get(0).offset, 5000).x).toBeLessThan(0)
    expect(slideAt(joined.get(1).offset, 5000).x).toBeGreaterThan(0)
  })

  test('a monster on the player tile stands lower', () => {
    expect(slideAt(start([rat(0, 4, 4)]).get(0).offset, 0).y).toBeGreaterThan(0)
    expect(slideAt(start([rat(0, 4, 5)]).get(0).offset, 0).y).toBe(0)
  })
})

describe('cameraLeft', () => {
  test('the hero stays at the same place on screen, also between tiles', () => {
    const motions = followAll(start(), { x: 5, y: 4 }, [], STEP, 1000)
    for (const now of [1000, 1111, 1300, 2000]) {
      const hero = snap(slideAt(motions.get('player').tile, now).x, 2)
      expect(hero - cameraLeft(motions, 391, now, 2)).toBe(391)
    }
  })
})

test('snap rounds to whole device pixels', () => {
  expect(snap(10.3, 1)).toBe(10)
  expect(snap(10.3, 2)).toBe(10.5)
})
