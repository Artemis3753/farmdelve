// 주인공의 등불이 닿는 범위. 그림일 뿐이라 규칙은 이걸 모른다.
//
// 바닥의 어둠(LightLayer)과 몬스터의 웅덩이·눈빛(SpriteLayer)이 같은 식을 쓴다. 따로 두면 등불 크기를 바꿀 때
// 밝은 바닥에 선 몬스터가 눈을 빛내는 어긋남이 생긴다.

// 등불이 닿는 반지름(아트 px). 3/4 시점의 바닥에 놓인 빛이라 세로로 납작하다.
const RADIUS = 120
const FLATTEN = 0.75

// 주인공에게서 (dx, dy) 아트 px 떨어진 곳의 어둠. 0은 등불 바로 밑, 1은 등불 밖이다.
export function darknessAt(dx, dy) {
  // 가까이는 천천히, 가장자리는 빨리 어두워진다.
  return Math.min(1, Math.hypot(dx, dy / FLATTEN) / RADIUS) ** 1.6
}
