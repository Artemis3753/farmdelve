// 밭 칸에 그릴 작물 단계(0~3)를 고르는 계산의 테스트(C1~C6). 그림을 붙이는 일은 Greenhouse.jsx가 한다.

import { describe, expect, test } from 'vitest'
import { cropStage } from './crops.js'

// 300초짜리 작물을 기준으로, "다 자라기까지 몇 초 남았나"만 바꿔 가며 본다.
const NOW = Date.parse('2026-12-02T12:00:00Z')
const readyIn = (seconds) => new Date(NOW + seconds * 1000).toISOString()

describe('cropStage', () => {
  test('C1: just planted is stage 0', () => {
    expect(cropStage(readyIn(300), 300, NOW)).toBe(0)
  })

  // 경계는 3등분한 지점이다. 그 순간부터 다음 단계로 본다.
  test('C2: a third of the way moves to stage 1', () => {
    expect(cropStage(readyIn(201), 300, NOW)).toBe(0)
    expect(cropStage(readyIn(200), 300, NOW)).toBe(1)
  })

  test('C3: two thirds of the way moves to stage 2', () => {
    expect(cropStage(readyIn(101), 300, NOW)).toBe(1)
    expect(cropStage(readyIn(100), 300, NOW)).toBe(2)
  })

  // 다 자란 판정은 서버의 거두기와 같아야 한다 — 남은 시간이 0 이하.
  test('C4: one second left is still growing, zero is ripe', () => {
    expect(cropStage(readyIn(1), 300, NOW)).toBe(2)
    expect(cropStage(readyIn(0), 300, NOW)).toBe(3)
  })

  test('C5: long past ready stays ripe', () => {
    expect(cropStage(readyIn(-9999), 300, NOW)).toBe(3)
  })

  // 서버 시계가 브라우저보다 앞서면 남은 시간이 자라는 시간보다 길게 보일 수 있다. 음수 단계를 내면 그림이 없다.
  test('C6: more time left than the whole growth is still stage 0', () => {
    expect(cropStage(readyIn(400), 300, NOW)).toBe(0)
  })
})
