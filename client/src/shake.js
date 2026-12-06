// 큰 타격에 복도 화면이 짧게 흔들리는 계산(2026-12-06). 순수 함수만 있다 — 시각을 받아 px를 돌려줄 뿐
// React도 DOM도 모른다. 이걸 실제 요소에 쓰는 곳은 useShake.js다.
//
// 흔들림은 그림만의 일이다. 규칙(combat/rules.js)과 순위 기록에는 닿지 않는다.

import { snap } from './motion.js'

// 흔들리는 시간(ms). 길면 정신 사납고, 이보다 짧으면 한두 프레임이라 놓친다.
export const SHAKE_MS = 200

// 방향을 새로 뽑는 간격(ms). 매 프레임 뽑으면 60fps에서 떨림이 아니라 지글거림이 된다. 200ms에 다섯 번 튄다.
const JOLT_MS = 40

// 세기(아트 픽셀). 화면 px은 여기에 칸 배율을 곱한다. 아트 1px = 화면 scale px이라, 이 숫자는 "그림이 몇
// 픽셀 밀리는가"다. 크리티컬은 알아챌 만큼, 보스는 가장 크게. 읽기 어려워지는 3px 위로는 올리지 않는다.
export const CRIT_POWER = 1
export const SLAM_POWER = 1.5
export const BOSS_POWER = 2

// 세 가지 타격만 흔든다. 평타·일반 타격·출혈·내가 맞는 피해는 흔들지 않는다 — 매 틱 흔들리면 흔들림이
// "큰 일"이라는 뜻을 잃고, 맞는 쪽까지 흔들리면 어디를 봐야 하는지 흐려진다.
//
// events 중 가장 센 것 하나의 { power, seed }를 돌려준다. seed는 그 사건의 seq라서 같은 사건은 언제나 같은
// 방향으로 흔들린다(테스트할 수 있고, 다시 그려도 모양이 안 바뀐다). 없으면 null. bossId는 보스의 id다.
export function pickShake(events, bossId) {
  let best = null
  for (const event of events) {
    const power = powerOf(event, bossId)
    if (power > 0 && (best === null || power > best.power)) best = { power, seed: event.seq }
  }
  return best
}

function powerOf(event, bossId) {
  // 보스는 칼에 죽든 출혈에 죽든 쓰러지는 순간이 큰 장면이라 원인을 따지지 않는다.
  if (event.type === 'death') return bossId !== null && event.target === bossId ? BOSS_POWER : 0
  // 출혈도 크리티컬이 나지만 저절로 새는 피해라 "방금 크게 맞혔다"가 아니다.
  if (event.type !== 'damage' || event.source !== 'player' || event.ability === 'bleed') return 0
  if (event.ability === 'overheadSlam') return SLAM_POWER
  return event.crit ? CRIT_POWER : 0
}

// 지금 남은 세기(아트 픽셀). 선형으로 줄어 끝에서 0이다. 먼저 크게 튀고 잦아드는 것이 "맞은 느낌"이다.
export function shakeAmplitude(elapsed, power) {
  if (elapsed >= SHAKE_MS) return 0
  return power * (1 - Math.max(0, elapsed) / SHAKE_MS)
}

// 정수 두 개에서 -1 ~ 1의 수를 만든다. Math.random을 쓰지 않는 이유는 같은 seed가 같은 값을 줘야 테스트가
// 되기 때문이다. Math.imul은 32비트 곱셈이라 곱이 커져도 정밀도를 잃지 않는다.
function unit(seed, jolt, salt) {
  let h = Math.imul(seed + 1, 73856093) ^ Math.imul(jolt + 1, 19349663) ^ Math.imul(salt, 83492791)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return ((h >>> 0) / 4294967295) * 2 - 1
}

// 시작 뒤 elapsed ms의 화면 밀림(px). scale은 칸 배율, dpr은 화면 배율이다.
// 소수 px는 실제 화소에 맞춘다 — 반 화소에 걸리면 픽셀 그림이 흐려진다(motion.js의 snap과 같은 이유).
// `+ 0`은 -0을 0으로 만든다. 반올림하면 -0이 나올 수 있고, 그대로 두면 "0인데 같지 않은" 값이 된다.
export function shakeOffset(elapsed, power, seed, scale, dpr) {
  const amplitude = shakeAmplitude(elapsed, power) * scale
  if (amplitude === 0) return { x: 0, y: 0 }
  const jolt = Math.floor(Math.max(0, elapsed) / JOLT_MS)
  return {
    x: snap(amplitude * unit(seed, jolt, 1), dpr) + 0,
    y: snap(amplitude * unit(seed, jolt, 2), dpr) + 0,
  }
}

// 새 흔들림이 돌고 있는 것을 갈아치우는가. 돌고 있는 것의 "남은" 세기와 견준다 — 처음 세기와 견주면 거의
// 끝난 큰 흔들림이 막 시작하려는 작은 흔들림을 막는다. 같거나 약하면 돌고 있는 것을 그대로 둔다.
export function replaces(running, elapsed, power) {
  return running === null || power > shakeAmplitude(elapsed, running.power)
}
