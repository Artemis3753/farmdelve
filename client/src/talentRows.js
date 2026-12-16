// 특성 창의 줄들. 서버가 준 특성 정의(templates.talents)와 플레이어 정보로 줄마다 상태를 정한다. 화면(TalentPanel)은
// 이 결과를 그리기만 해서, 잠김·부족 판정을 컴포넌트 없이 시험할 수 있다.

// effectKey → 화면 이름(영어 키, 한국어는 i18n.js). 이름은 규칙서가 아니라 화면의 것이라 여기 둔다.
export const TALENT_LABELS = {
  brutal_swing_wide: 'Wide Swing',
  whirling_slash_wide: 'Wide Spin',
  overhead_slam_refund: 'Slam Refund',
  tilling_double_rage: 'Rift Fury',
  spender_always_crit: 'Sure Crit',
}

// 줄의 상태. 서버 buyTalent의 검사 순서(이미 가짐 → 단 미클리어 → 골드)와 같아서, 화면이 막은 것과 서버가
// 거절하는 것이 어긋나지 않는다. 잠김이 부족보다 먼저인 것도 같은 이유다(단을 깨야 가격이 의미가 있다).
function stateOf(talent, profile) {
  if (profile.talents.includes(talent.talentTemplateId)) return 'owned'
  if (profile.highestTierCleared < talent.requiredTierCleared) return 'locked'
  if (profile.gold < talent.goldCost) return 'short'
  return 'buyable'
}

export function talentRows(talents, profile) {
  return talents.map((talent) => ({ ...talent, state: stateOf(talent, profile) }))
}
