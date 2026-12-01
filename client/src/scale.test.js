// 배율 계산의 테스트. 케이스 S1~S7은 구현 전에 정하고, 실패하는 것을 본 뒤에 구현했다.

import { describe, expect, test } from 'vitest'
import { fitScale } from './scale.js'

// 던전 지도의 원래 크기: 17칸 × 9칸, 칸 16px.
const MAP = { width: 272, height: 144 }
const fit = (width, height) => fitScale({ width, height }, MAP)

describe('fitScale', () => {
  test('S1: an exact fit gets that scale', () => {
    expect(fit(1088, 576)).toBe(4)
  })

  test('S2: one pixel short gets the scale below', () => {
    expect(fit(1088, 575)).toBe(3)
    expect(fit(1087, 576)).toBe(3)
  })

  // 정수가 아닌 배율은 픽셀마다 폭이 달라져서 그림이 고르지 않다.
  test('S3: the scale is a whole number', () => {
    expect(fit(1300, 700)).toBe(4)
  })

  test('S4: in a wide, short space the height decides', () => {
    expect(fit(3000, 576)).toBe(4)
  })

  test('S5: in a narrow, tall space the width decides', () => {
    expect(fit(1088, 3000)).toBe(4)
  })

  // 0이나 음수가 나오면 화면이 사라진다. 아래에 쓰는 높이를 뺀 공간은 음수일 수 있다.
  test('S6: a space too small for anything still gets 3', () => {
    expect(fit(300, 200)).toBe(3)
    expect(fit(0, 0)).toBe(3)
    expect(fit(1088, -50)).toBe(3)
  })

  test('S7: a large monitor has no upper limit', () => {
    expect(fit(2560, 1226)).toBe(8)
  })
})
