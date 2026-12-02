// 던전의 단수 방. 문마다 단수 하나이고, 열린 문에 걸어 들어가면 시작을 확인한다. village.js처럼 React도 화면도
// 모르는 순수 함수다.

export const HALL_WIDTH = 21
export const HALL_HEIGHT = 5

// 지금 들어갈 수 있는 가장 높은 단수. 2~10단은 완료 기준 밖이라 닫아 둔다 — 전투가 아직 단수 배율을 모른다.
// 서버는 최고 클리어 + 2까지 받으므로, 올릴 때 두 값이 어긋나지 않는지 볼 것.
export const OPEN_TIERS = 1

// 문은 윗줄(y = 0)의 홀수 칸. 사이 칸은 벽이다.
export const TIER_DOORS = Array.from({ length: 10 }, (_, i) => ({ tier: i + 1, x: i * 2 + 1, y: 0 }))

// 홈으로 나가는 칸. 아랫줄에서 이 칸만 뚫려 있어서, 방을 걷다가 실수로 밟지 않는다.
export const HALL_EXIT = { x: 10, y: HALL_HEIGHT - 1 }

// 들어왔을 때 서는 자리. 나가는 칸에 세우면 들어오자마자 나간다.
export const HALL_START = { x: HALL_EXIT.x, y: HALL_EXIT.y - 1, facing: 'up' }

// 특성 창을 여는 책 받침대(2026-12-02 J 결정). 들어오는 자리 두 칸 오른쪽이라 방에 들어서자마자 보인다. 문 줄과
// 출구 줄에서 떨어져 있어서 어느 문으로 가는 길도 막지 않는다(DH1·DH5).
export const TALENT_STAND = { x: HALL_START.x + 2, y: HALL_START.y }

const STEPS = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
}

// 그 칸에 있는 문의 단수. 없으면 null.
export function tierDoorAt(x, y) {
  return TIER_DOORS.find((door) => door.x === x && door.y === y)?.tier ?? null
}

export function isHallExit(x, y) {
  return x === HALL_EXIT.x && y === HALL_EXIT.y
}

function canStand(x, y, openTiers) {
  if (x < 0 || x >= HALL_WIDTH || y < 0 || y >= HALL_HEIGHT) return false
  const tier = tierDoorAt(x, y)
  if (tier !== null) return tier <= openTiers
  if (x === TALENT_STAND.x && y === TALENT_STAND.y) return false
  if (y === 0) return false
  if (y === HALL_EXIT.y) return isHallExit(x, y)
  return true
}

// 한 걸음 간 새 player. 막혀 있으면 제자리에서 그쪽을 보기만 한다(홈과 같다).
export function stepInHall(player, direction, openTiers = OPEN_TIERS) {
  const { dx, dy } = STEPS[direction]
  const x = player.x + dx
  const y = player.y + dy
  if (!canStand(x, y, openTiers)) return { ...player, facing: direction }
  return { x, y, facing: direction }
}

// 받침대의 상하좌우 칸에 서 있는가. 여기서만 E로 특성 창이 열린다. 대각선을 빼는 것은 홈 기념비(nearMonument)와
// 같은 이유다 — 몸이 받침대를 향할 수 있는 자리여야 읽는 모습이 된다.
export function nearTalentStand(x, y) {
  return Math.abs(x - TALENT_STAND.x) + Math.abs(y - TALENT_STAND.y) === 1
}

// 그 단수의 문 바로 앞. 시작을 취소했을 때 여기로 물러난다 — 문 칸에 남으면 다시 걸어 들어갈 수 없다.
export function spotInFront(tier) {
  const door = TIER_DOORS.find((d) => d.tier === tier)
  return { x: door.x, y: door.y + 1, facing: 'down' }
}
