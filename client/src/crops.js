// 밭 칸에 그릴 작물 단계. 화면(Greenhouse.jsx)과 떼어 둔 이유는 시간만 넣으면 답이 나오는 계산이라
// 화면 없이 테스트할 수 있기 때문이다(crops.test.js).

/**
 * 0 = 막 심음, 1 = 새싹, 2 = 반쯤, 3 = 다 자람. 자라는 시간을 3등분해서 0·1·2를 고른다.
 *
 * 심은 시각은 받지 않는다. 서버가 보내는 것은 readyAt뿐이고, 심은 시각은 readyAt - growthSeconds로
 * 되짚을 수 있어서 같은 사실을 두 번 실을 이유가 없다.
 *
 * @param {string} readyAt  다 자라는 시각(서버가 준 ISO 문자열).
 * @param {number} growthSeconds  이 작물이 자라는 데 걸리는 초(templates.crops).
 * @param {number} now  지금(ms). 인자로 받아야 테스트가 시계에 기대지 않는다.
 * @returns {0 | 1 | 2 | 3}
 */
export function cropStage(readyAt, growthSeconds, now) {
  const remaining = (Date.parse(readyAt) - now) / 1000

  // 거두기를 서버가 허락하는 순간과 같다 — 남은 시간이 0 이하.
  if (remaining <= 0) return 3

  const progress = 1 - remaining / growthSeconds

  // 서버 시계가 앞서면 progress가 음수가 될 수 있다. 그때도 단계 0으로 둔다.
  // 2로 막는 쪽은 방어다 — remaining > 0이면 progress < 1이라 실제로는 3이 안 나온다.
  return Math.min(2, Math.max(0, Math.floor(progress * 3)))
}
