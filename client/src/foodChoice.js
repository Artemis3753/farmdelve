// 음식 고르기를 W/S로 하는 규칙. 화면(FoodPicker)은 키를 읽어 이 함수에 묻고, 돌려받은 값을 부모에게 알린다.

// 고를 수 있는 목록. 맨 위가 "음식 없음"(null)이고, 하나 이상 가진 음식만 템플릿 순서로 이어진다. 하나도 없는
// 음식은 화면에 남아 있지만(무엇을 만들면 무엇이 오르는지 알리려고) 못 고르므로 키 이동에서는 건너뛴다.
export function foodChoices(foods, heldStacks) {
  const held = (id) => heldStacks.find((s) => s.stackTemplateId === id)?.amount ?? 0
  return [null, ...foods.map((f) => f.stackTemplateId).filter((id) => held(id) > 0)]
}

// step은 아래로 +1(S), 위로 -1(W). 양 끝에서는 돌아가지 않고 멈춘다 — 맨 위에서 W를 한 번 더 눌러 맨 아래의 비싼
// 음식이 골라지는 일이 없게 하려는 것이다. 목록에 없는 값(고른 음식이 떨어졌다)은 "음식 없음"에서 시작한다.
export function stepFoodChoice(choices, current, step) {
  const at = Math.max(0, choices.indexOf(current))
  return choices[Math.min(choices.length - 1, Math.max(0, at + step))]
}
