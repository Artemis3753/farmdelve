// 던전의 단수 방. 문마다 단수 하나이고, 열린 문에 걸어 들어가면 시작을 확인한다. village.js처럼 React도 화면도
// 모르는 순수 함수다.
//
// 방은 두 층이다(2026-12-17 J). 1층은 1~10단, 2층은 11~20단 문이고, 두 층의 문은 같은 칸에 있다. 계단(E)으로 오르내리고,
// 홈 출구·특성 책받침대·연습장 사다리는 1층에만 있다.

export const HALL_WIDTH = 21
export const HALL_HEIGHT = 5

// 한 층의 문 수.
const FLOOR_TIERS = 10

// 문은 윗줄(y = 0)의 홀수 칸. 사이 칸은 벽이다. 같은 칸이라도 층에 따라 단수가 다르다.
export function doorsOnFloor(floor) {
  return Array.from({ length: FLOOR_TIERS }, (_, i) => ({
    tier: (floor - 1) * FLOOR_TIERS + i + 1,
    x: i * 2 + 1,
    y: 0,
  }))
}

// 그 단수의 문이 있는 층. 런을 마치고 돌아올 때 문 앞에 서려면 그 층이어야 한다.
export function floorOfTier(tier) {
  return Math.ceil(tier / FLOOR_TIERS)
}

// 전투 음악의 이름(audio.js의 MUSIC). 지하 저장고 그림을 쓰는 2층부터 곡이 다르다(J 결정, 2026-12-20).
export function dungeonMusic(tier) {
  return floorOfTier(tier) > 1 ? 'deepDungeon' : 'dungeon'
}

// 홈으로 나가는 칸. 아랫줄에서 이 칸만 뚫려 있어서, 방을 걷다가 실수로 밟지 않는다.
export const HALL_EXIT = { x: 10, y: HALL_HEIGHT - 1 }

// 들어왔을 때 서는 자리. 나가는 칸에 세우면 들어오자마자 나간다.
export const HALL_START = { x: HALL_EXIT.x, y: HALL_EXIT.y - 1, facing: 'up' }

// 특성 창을 여는 책 받침대(2026-12-02 J 결정). 들어오는 자리 두 칸 오른쪽이라 방에 들어서자마자 보인다. 문 줄과
// 출구 줄에서 떨어져 있어서 어느 문으로 가는 길도 막지 않는다(DH1·DH5).
export const TALENT_STAND = { x: HALL_START.x + 2, y: HALL_START.y }

// 연습장(허수아비 방)으로 내려가는 사다리(2026-12-05 J). 특성 받침대와 좌우 대칭인 자리다. 밟는 것만으로는 들어가지
// 않고 위에 서서 E를 눌러야 한다 — 시작 자리에서 낮은 단 문 쪽으로 걸을 때 지나가는 칸이라, 밟으면 들어가게 두면
// 가던 길에 빠진다.
export const TRAINING_LADDER = { x: HALL_START.x - 2, y: HALL_START.y }

// 연습장에서 올라오면 내려갔던 칸에 선다.
export const TRAINING_RETURN = { ...TRAINING_LADDER, facing: 'down' }

// 사다리는 1층에만 있다. 2층에서는 같은 칸이 빈 바닥이다.
export function onTrainingLadder(x, y, floor) {
  return floor === 1 && x === TRAINING_LADDER.x && y === TRAINING_LADDER.y
}

// 두 층을 잇는 사다리(2026-12-17 J). 두 층에서 같은 칸에 있고, 위에 서서 E를 눌러야 층이 바뀐다 — 연습장 사다리와 같은
// 이유로, 밟는 것만으로는 이동하지 않는다(문 쪽으로 걷다 지나가는 칸이다). 칸 하나짜리 바닥 그림이라 걸을 수 있다.
// 이름은 STAIRS로 남겼다(이름표 'Floor 1/2'가 가리키는 "층 이동 지점"). 책받침대·연습장 사다리와 이름표가 겹치지 않고
// 어느 문으로 가는 길도 막지 않는 (4, 3)이다.
export const STAIRS = { x: 4, y: 3 }

// 층을 옮기면 그 칸에 서서 아래를 본다(연습장에서 올라올 때와 같다).
export const STAIRS_ARRIVAL = { ...STAIRS, facing: 'down' }

export function onStairs(x, y) {
  return x === STAIRS.x && y === STAIRS.y
}

const STEPS = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
}

// 그 층의 그 칸에 있는 문의 단수. 없으면 null.
export function tierDoorAt(x, y, floor) {
  return doorsOnFloor(floor).find((door) => door.x === x && door.y === y)?.tier ?? null
}

export function isHallExit(x, y) {
  return x === HALL_EXIT.x && y === HALL_EXIT.y
}

function canStand(x, y, openTiers, floor) {
  if (x < 0 || x >= HALL_WIDTH || y < 0 || y >= HALL_HEIGHT) return false
  const tier = tierDoorAt(x, y, floor)
  if (tier !== null) return tier <= openTiers
  if (floor === 1 && x === TALENT_STAND.x && y === TALENT_STAND.y) return false
  if (y === 0) return false
  // 2층에는 홈 출구가 없어서 아랫줄 전체가 벽이다.
  if (y === HALL_EXIT.y) return floor === 1 && isHallExit(x, y)
  return true
}

// 한 걸음 간 새 player. 막혀 있으면 제자리에서 그쪽을 보기만 한다(홈과 같다).
//
// openTiers는 들어갈 수 있는 가장 높은 단수로, 서버가 /api/player에 실어 준다(2026-12-03). 기본값을 두지 않는다 —
// 예전 상수(1단만)가 기본값으로 남으면 값을 빠뜨린 호출이 조용히 1단 방이 된다. floor도 같은 이유로 기본값이 없다.
export function stepInHall(player, direction, openTiers, floor) {
  const { dx, dy } = STEPS[direction]
  const x = player.x + dx
  const y = player.y + dy
  if (!canStand(x, y, openTiers, floor)) return { ...player, facing: direction }
  return { x, y, facing: direction }
}

// 받침대의 상하좌우 칸에 서 있는가. 여기서만 E로 특성 창이 열린다. 대각선을 빼는 것은 홈 기념비(nearMonument)와
// 같은 이유다 — 몸이 받침대를 향할 수 있는 자리여야 읽는 모습이 된다.
// 책받침대는 1층에만 있다.
export function nearTalentStand(x, y, floor) {
  return floor === 1 && Math.abs(x - TALENT_STAND.x) + Math.abs(y - TALENT_STAND.y) === 1
}

// 그 단수의 문 바로 앞. 시작을 취소했을 때 여기로 물러난다 — 문 칸에 남으면 다시 걸어 들어갈 수 없다.
// 11단 문은 1단 문과 같은 칸이라 층을 넘겨받지 않는다(어느 층인지는 단수가 정한다).
export function spotInFront(tier) {
  const door = doorsOnFloor(floorOfTier(tier)).find((d) => d.tier === tier)
  return { x: door.x, y: door.y + 1, facing: 'down' }
}
