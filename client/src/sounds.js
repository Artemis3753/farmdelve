// 사건 목록을 "재생할 소리 이름"으로 바꾸는 계산. 브라우저의 소리 기능을 모르는 순수 함수라 node에서 바로
// 시험할 수 있다. 실제로 재생하는 것과 이름 → 파일 표는 audio.js에 있다.

// 헛쳐도 소리가 나야 하거나 피해가 없는 스킬은 cast에서 낸다. 단일 대상 스킬은 여기 없다 — 언제나 맞으므로
// 맞은 사건에서 내고, 둘 다에서 내면 한 번 눌러 두 번 난다. Whirling Slash는 회전마다 나야 해서 spinCue를
// 따르고(EffectLayer), 시작할 때는 내지 않는다.
const CAST_SOUNDS = {
  brutalSwing: 'swing',
  marketPriceRage: 'rage',
  tilling: 'till',
}

// 몬스터를 맞힌 소리. 여기 없는 것은 조용하다: 출혈은 몬스터마다 2초에 한 번이라 쉴 새 없이 울리고,
// whirlingSlash는 회전 소리가 이미 났다.
const HIT_SOUNDS = {
  autoAttack: 'auto',
  brutalSwing: 'auto',
  furiousThrust: 'thrust',
  overheadSlam: 'slam',
}

function soundFor(event) {
  if (event.type === 'cast') return CAST_SOUNDS[event.ability]
  if (event.type === 'heal') return 'heal'
  if (event.type === 'death') return event.target === 'player' ? 'lose' : 'die'
  if (event.type === 'damage') return event.target === 'player' ? 'hurt' : HIT_SOUNDS[event.ability]
  return undefined
}

// 같은 소리는 하나만 남긴다(J 결정, 2026-12-01). 같은 파형이 같은 순간에 여럿 겹치면 다른 소리가 되지 않고
// 음량만 커진다 — 다섯이 겹치면 다섯 배다. Set은 넣은 순서를 지킨다.
export function soundsFor(events) {
  return [...new Set(events.map(soundFor).filter(Boolean))]
}
