// 던전 바닥의 장식(새싹·풀·돌). 그림일 뿐이라 규칙은 이걸 모르고, 걷는 데 막히지도 않는다.

// 장식 그림(SoilDetail.png)에 가로로 늘어선 칸 수.
export const DETAIL_COUNT = 11

// 장식이 놓이는 칸의 비율(%).
const DETAIL_PERCENT = 9

// 칸 좌표를 뒤섞은 32비트 정수. 칸마다 난수를 뽑아 저장하는 대신 좌표에서 계산하므로, 화면을 다시 그려도
// 같은 칸에는 언제나 같은 장식이 있다. 곱하고 더하기만 한 식은 아홉 칸마다 되풀이되는 무늬가 보여서,
// 비트를 밀어 겹치는 단계(xorshift)를 넣었다. Math.imul은 32비트 정수 곱이라 큰 수에서도 값이 정확하다.
function hashTile(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  // >>> 0은 음수가 될 수 있는 32비트 값을 0 이상으로 바꾼다. 아래의 %가 음수를 내지 않게 하려는 것이다.
  return (h ^ (h >>> 16)) >>> 0
}

// 이 칸의 장식이 그림의 몇 번째 칸인가. 장식이 없으면 null이다.
export function floorDetail(x, y) {
  const h = hashTile(x, y)
  if (h % 100 >= DETAIL_PERCENT) return null
  // "놓을지"에 쓴 나머지(h % 100)와 겹치지 않게, 100으로 나눈 몫에서 "무엇을"을 고른다.
  return Math.floor(h / 100) % DETAIL_COUNT
}
