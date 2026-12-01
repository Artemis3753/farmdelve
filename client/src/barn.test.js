import { describe, expect, test } from 'vitest'
import { CHUNK_TILES, chunkAt } from './barn.js'
import { CORRIDOR_LENGTH } from './combat/rules.js'

// public/art/barn의 chunk-0.png ~ chunk-5.png.
const ART_COUNT = 6

const chunkCount = CORRIDOR_LENGTH / CHUNK_TILES

function wholeBarn() {
  return Array.from({ length: chunkCount }, (_, index) => chunkAt(index))
}

describe('chunkAt', () => {
  test('every chunk of the corridor is one of the pictures', () => {
    for (const art of wholeBarn()) {
      expect(Number.isInteger(art)).toBe(true)
      expect(art).toBeGreaterThanOrEqual(0)
      expect(art).toBeLessThan(ART_COUNT)
    }
  })

  // 같은 그림이 붙으면 창이나 건초가 되풀이되는 것이 바로 눈에 띈다.
  test('neighbours never share a picture', () => {
    const barn = wholeBarn()
    for (let i = 1; i < barn.length; i++) expect(barn[i]).not.toBe(barn[i - 1])
  })

  // 복도 길이만 바꾸고 순서표를 안 고치면 여기서 걸린다.
  test('the chunks cover the corridor exactly', () => {
    expect(Number.isInteger(chunkCount)).toBe(true)
    expect(chunkAt(chunkCount - 1)).toBeDefined()
    expect(chunkAt(chunkCount)).toBeUndefined()
  })

  test('every picture appears', () => {
    expect(new Set(wholeBarn()).size).toBe(ART_COUNT)
  })
})
