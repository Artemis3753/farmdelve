// 헛간 던전의 벽과 바닥. 열 칸 폭의 조각 그림을 이어 붙인다. 그림일 뿐이라 규칙은 이걸 모른다.

// 조각 하나의 폭(칸).
export const CHUNK_TILES = 10

// 조각 그림에서 벽이 차지하는 높이(아트 px). 나머지는 바닥 아홉 칸이다.
export const WALL_HEIGHT = 48

// 왼쪽부터 놓이는 조각 그림의 번호(0 창, 1 건초, 2 연장, 3 상자, 4 부서진 벽, 5 어두운 구석).
// 조각이 아홉 개뿐이라 계산해서 섞지 않고 눈으로 보고 정했다. 입구는 밝고 막다른 끝은 어둡다.
const CHUNK_ORDER = [0, 3, 1, 2, 0, 4, 3, 1, 5]

// 왼쪽에서 index번째 조각의 그림 번호. 복도 밖이면 undefined다.
export function chunkAt(index) {
  return CHUNK_ORDER[index]
}
