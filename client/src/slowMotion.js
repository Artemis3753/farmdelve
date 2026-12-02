// 보스를 잡은 순간 화면이 잠깐 느려지는 시계(2026-12-02 J 결정).
//
// 규칙과 타이머는 클리어 순간 이미 멈춘다(Dungeon의 틱 알람이 꺼진다). 그래서 느려지는 것은 그림뿐이고
// 순위 기록에는 닿지 않는다. 그림 레이어 넷(useMotions·SpriteLayer·EffectLayer·LightLayer)이 각자
// performance.now()를 쓰므로, 넷이 같은 식으로 시각을 바꿔야 서로 어긋나지 않는다.

export const SLOW_RATE = 0.3
// 실제 시간 기준. 결과창은 이만큼 기다렸다가 나타난다.
export const SLOW_MS = 1500

export function slowedNow(now, slowFrom) {
  if (slowFrom === null) return now
  // 그 전에는 그대로 둔다. 이미 시작된 이펙트의 시작 시각이 실제 시각으로 적혀 있어서, 앞쪽을 건드리면
  // 진행도가 튄다.
  const elapsed = now - slowFrom
  if (elapsed <= 0) return now
  if (elapsed <= SLOW_MS) return slowFrom + elapsed * SLOW_RATE
  // 구간이 끝난 자리에서 이어 붙여 1배로 흐른다.
  return slowFrom + SLOW_MS * SLOW_RATE + (elapsed - SLOW_MS)
}
