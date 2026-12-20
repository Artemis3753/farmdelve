// 사건 목록을 "재생할 소리 이름"으로 바꾸는 계산. 브라우저의 소리 기능을 모르는 순수 함수라 node에서 바로
// 시험할 수 있다. 실제로 재생하는 것과 이름 → 파일 표는 audio.js에 있다.

// 헛쳐도 소리가 나야 하거나 피해가 없는 스킬은 cast에서 낸다. 단일 대상 스킬은 여기 없다 — 언제나 맞으므로
// 맞은 사건에서 내고, 둘 다에서 내면 한 번 눌러 두 번 난다. Whirling Slash는 회전마다 나야 해서 spinCue를
// 따르고(EffectLayer), 시작할 때는 내지 않는다.
const CAST_SOUNDS = {
  brutalSwing: 'swing',
  marketPriceRage: 'rage',
  tilling: 'till',
  packedLunch: 'heal',
  // 보스의 예고가 시작될 때. 붉은 칸에 더하는 신호이고 패턴마다 달라서, 화면을 안 보고도 무엇이 오는지 안다
  // (J 결정, 2026-12-07).
  charge: 'chargeWarn',
  roots: 'rootsWarn',
  // 씨앗 난사의 시전 시작. 보스 예고와 다른 소리라 무엇을 끊어야 하는지 귀로 안다.
  volley: 'volleyWarn',
  // 끊어야 하는 시전은 같은 소리다.
  drain: 'volleyWarn',
  // 끊을 수 없는 무리 호출. 다른 보스 예고와 겹치지 않게 분노 소리를 쓴다.
  summon: 'enrage',
}

// 몬스터를 맞힌 소리. 여기 없는 것은 조용하다: 출혈은 몬스터마다 2초에 한 번이라 쉴 새 없이 울리고,
// whirlingSlash는 회전 소리가 이미 났다.
const HIT_SOUNDS = {
  autoAttack: 'auto',
  brutalSwing: 'auto',
  furiousThrust: 'thrust',
  overheadSlam: 'slam',
}

// 파열 처치의 소리('burst')는 여기 없다. 구슬이 주인공에게 닿는 순간(죽고 0.8초 뒤)에 나야 해서 이펙트의 시계를
// 따른다(skillEffects의 sound·soundAt).
function soundFor(event) {
  if (event.type === 'cast') return CAST_SOUNDS[event.ability]
  // 흡수가 끝까지 가서 보스가 세진 것도 분노와 같은 소리다.
  if (event.type === 'enrage' || (event.type === 'empower' && event.first)) return 'enrage'
  // Cork It은 끊었을 때만 소리가 난다. 헛누른 것은 조용해서 성공이 귀로 갈린다.
  if (event.type === 'interrupt') return 'cork'
  // 도시락의 회복 사건은 cast에서 이미 소리가 났으므로 바닥 회복템만 낸다. 돋을 때와 주울 때 소리가 다르다(J 결정 2026-12-15).
  if (event.type === 'drop') return 'sproutDrop'
  if (event.type === 'heal' && event.ability === 'pickup') return 'pickup'
  if (event.type === 'death') return event.target === 'player' ? 'lose' : 'die'
  // 파열 틱은 맞는 소리 대신 제 소리 하나만 낸다 — 몬스터에게 맞은 것과 귀로 구분된다(J 결정, 2026-12-04).
  if (event.type === 'damage' && event.ability === 'bursting') return 'burstTick'
  // 씨앗 연사는 맞는 목소리 대신 총소리를 낸다. 0.3초마다 목소리가 나면 소음이 된다.
  if (event.type === 'damage' && event.ability === 'volley') return 'volleyShot'
  if (event.type === 'damage') return event.target === 'player' ? 'hurt' : hitSounds(event)
  return undefined
}

// 치명타는 맞는 소리를 바꾸지 않고 그 위에 하나를 얹는다 — 바꾸면 찌르기와 강타의 치명타가 똑같이 들린다.
// 맞는 소리가 있는 타격에만 얹으므로 출혈과 회전의 치명타는 조용하다(J 결정, 2026-12-07).
function hitSounds(event) {
  const hit = HIT_SOUNDS[event.ability]
  return hit && event.crit ? [hit, 'crit'] : hit
}

// 같은 소리는 하나만 남긴다(J 결정, 2026-12-01). 같은 파형이 같은 순간에 여럿 겹치면 다른 소리가 되지 않고
// 음량만 커진다 — 다섯이 겹치면 다섯 배다. Set은 넣은 순서를 지킨다.
export function soundsFor(events) {
  // 치명타는 한 사건에서 소리가 둘이라 flatMap으로 한 겹 편다.
  return [...new Set(events.flatMap(soundFor).filter(Boolean))]
}

// 거둘 때의 소리. 씨앗이 2개부터는 개수마다 다르다(J 결정, 2026-12-10). 하나만 낸다 — 수확음과 겹치면 뭉갠다.
export function harvestSound(seeds) {
  return seeds >= 2 ? `seed${Math.min(seeds, 4)}` : 'harvest'
}
