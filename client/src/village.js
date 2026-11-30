// 홈 마을의 지도와 걷기 규칙. React도 화면도 모르는 순수 함수라 node에서 바로 시험할 수 있다.
//
// 던전의 combatReducer를 같이 쓰지 않는 이유: 그쪽의 걷기는 틱과 전투 상태에 묶여 있다. 마을에 필요한
// 것은 "한 칸 움직이기"뿐이다.

export const VILLAGE_WIDTH = 18
export const VILLAGE_HEIGHT = 10

// 충돌 지도. 한 줄이 격자 한 줄이고 '#'이 설 수 없는 칸이다. 배경은 PNG 한 장이라 그림만 보고는 어디가
// 벽인지 알 수 없다 — art/Village.png에서 건물을 옮기면 이 표도 같이 고쳐야 한다.
export const BLOCKED = [
  '##################',
  '######..##.#######',
  '######..##.#######',
  '##.###.....###.###',
  '#..............###',
  '#.............####',
  '#.#####....##.####',
  '#.#####......#####',
  '#.#.###....####.##',
  '#.................',
]

// 문 칸. 건물 그림 안에 있어서 길을 지나가다 밟을 일이 없다.
export const DOORS = [
  { id: 'greenhouse', label: 'Greenhouse', x: 2, y: 3 },
  { id: 'dungeon', label: 'Dungeon', x: 14, y: 3 },
  { id: 'smithy', label: 'Smithy', x: 3, y: 8 },
  { id: 'shelter', label: 'Shelter', x: 15, y: 8 },
]

// 순위를 보여 주는 기념비. Fellowship의 허브에도 같은 구실의 기념비(Monument of Legends)가 있다.
export const MONUMENT = { x: 8, y: 1, width: 2, height: 2 }

export const START = { x: 8, y: 5, facing: 'down' }

const STEPS = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
}

function canStand(x, y) {
  if (x < 0 || x >= VILLAGE_WIDTH || y < 0 || y >= VILLAGE_HEIGHT) return false
  return BLOCKED[y][x] !== '#'
}

// 한 걸음 간 새 player. 막혀 있으면 제자리에서 그쪽을 보기만 한다(던전과 같다).
export function stepInVillage(player, direction) {
  const { dx, dy } = STEPS[direction]
  const x = player.x + dx
  const y = player.y + dy
  if (!canStand(x, y)) return { ...player, facing: direction }
  return { x, y, facing: direction }
}

// 그 칸의 문. 없으면 null.
export function doorAt(x, y) {
  return DOORS.find((door) => door.x === x && door.y === y) ?? null
}

// 건물에서 나왔을 때 설 자리. 문 칸에 세우면 나오자마자 다시 들어가므로 한 칸 아래다. 들어간 적이 없으면 START.
export function spotOutside(id) {
  const door = DOORS.find((d) => d.id === id)
  if (!door) return START
  return { x: door.x, y: door.y + 1, facing: 'down' }
}

// 기념비에 손이 닿는 칸인가. 옆면에 맞닿은 칸만이고 대각선은 아니다 — 걷기도 네 방향이라 마주 볼 수 없다.
export function nearMonument(x, y) {
  const { x: left, y: top, width, height } = MONUMENT
  const besideX = x === left - 1 || x === left + width
  const besideY = y === top - 1 || y === top + height
  const insideX = x >= left && x < left + width
  const insideY = y >= top && y < top + height
  return (besideX && insideY) || (besideY && insideX)
}
