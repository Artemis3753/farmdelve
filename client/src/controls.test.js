import { describe, expect, test } from 'vitest'
import { CONTROLS, hasSeenControls, markControlsSeen } from './controls.js'
import { KEY_DIRECTIONS } from './moveKeys.js'

describe('controls guide', () => {
  test('Z1: the guide is remembered after it is marked seen, even if storage is unavailable', () => {
    // 이 파일은 모듈을 새로 읽으므로 처음에는 본 적이 없다. 표시한 뒤에는 저장소가 막혀 있어도(테스트 환경) 본 것이다.
    expect(hasSeenControls()).toBe(false)
    markControlsSeen()
    expect(hasSeenControls()).toBe(true)
  })

  test('Z2: the Move row names both key sets that moveKeys.js actually accepts', () => {
    // 화면에 적은 키와 입력 표가 어긋나면 가이드가 거짓말이 된다. WASD 넷과 방향키 넷이 표에 다 있는지 본다.
    const codes = Object.keys(KEY_DIRECTIONS)
    expect(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].every((c) => codes.includes(c))).toBe(true)
    expect(CONTROLS.find(([action]) => action === 'Move')[1]).toBe('WASD / Arrows')
  })
})
