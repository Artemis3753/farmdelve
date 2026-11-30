// 키 → 방향. 던전과 홈 마을이 같이 쓴다. 방향키와 WASD를 같이 받는다. event.key가 아니라
// event.code("KeyW")를 쓰는 것은, 한글 입력 상태에서는 W를 눌러도 event.key가 'ㅈ'이 되기 때문이다.
// code는 키보드의 물리 위치라 입력 언어와 상관없다. 키 재설정은 이 표를 바꾸는 방식으로 붙일 수 있다.
export const KEY_DIRECTIONS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
}
