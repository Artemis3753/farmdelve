import { describe, expect, it } from 'vitest'
import { foodChoices, stepFoodChoice } from './foodChoice.js'

// 음식 고르기를 W/S로 하는 규칙. 화면(FoodPicker)은 이 함수가 돌려준 값을 부모에게 알리기만 한다.
// 목록 맨 위가 "음식 없음"(null)이고 그 아래로 먹을 수 있는 음식이 템플릿 순서로 이어진다.

const foods = [{ stackTemplateId: 10 }, { stackTemplateId: 11 }, { stackTemplateId: 12 }]
const held = (id, amount) => ({ stackTemplateId: id, amount })

describe('foodChoices', () => {
  it('lists "no food" first, then only the foods the player holds, in template order', () => {
    const choices = foodChoices(foods, [held(12, 1), held(10, 3), held(11, 0)])
    expect(choices).toEqual([null, 10, 12])
  })

  it('is just "no food" when nothing is held', () => {
    expect(foodChoices(foods, [])).toEqual([null])
  })
})

describe('stepFoodChoice', () => {
  const choices = [null, 10, 12]

  it('S moves down the list and W moves up', () => {
    expect(stepFoodChoice(choices, null, 1)).toBe(10)
    expect(stepFoodChoice(choices, 10, 1)).toBe(12)
    expect(stepFoodChoice(choices, 12, -1)).toBe(10)
    expect(stepFoodChoice(choices, 10, -1)).toBe(null)
  })

  it('stops at both ends instead of wrapping', () => {
    expect(stepFoodChoice(choices, null, -1)).toBe(null)
    expect(stepFoodChoice(choices, 12, 1)).toBe(12)
  })

  it('treats a value that is not in the list (food ran out) as "no food"', () => {
    expect(stepFoodChoice(choices, 11, 1)).toBe(10)
  })
})
