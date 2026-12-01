// 픽셀 그림을 몇 배로 그릴지 정하는 계산. 창도 React도 모르는 순수 함수라 node에서 바로 시험할 수 있다.
// 창 크기를 재고 다시 부르는 일은 useScale.js가 한다.

// 이보다 작게는 줄이지 않는다. 더 작은 창에서는 그림이 넘친다.
const MIN_SCALE = 3

// 공간(화면 px)에 그림(아트 px)이 다 들어가는 가장 큰 정수배. 두 축 중 먼저 막히는 쪽이 정하고, 내림이라
// 픽셀 하나가 언제나 같은 폭의 정사각형이다. 위로는 제한이 없다 — 제한하면 큰 모니터에서 남는 자리만큼
// 던전의 앞이 더 보인다.
export function fitScale(space, art) {
  const scale = Math.floor(Math.min(space.width / art.width, space.height / art.height))
  return Math.max(MIN_SCALE, scale)
}
