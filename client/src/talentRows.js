// 특성 창이 그릴 것들. 서버가 준 정의(templates.talents·talentPoints)와 플레이어 정보로 상태를 정한다. 화면
// (TalentPanel)은 이 결과를 그리기만 해서, 잠김·부족 판정을 컴포넌트 없이 시험할 수 있다. 판정은 서버
// (services/talent.ts)의 검사와 같은 순서라 화면이 막은 것과 서버가 거절하는 것이 어긋나지 않는다.

// effectKey → 화면 이름(영어 키, 한국어는 i18n.js). 이름은 규칙서가 아니라 화면의 것이라 여기 둔다.
export const TALENT_LABELS = {
  thrust_execute: 'Finishing Thrust',
  thrust_crit_rage: 'Vital Spot',
  slam_vs_bleed: 'Blood Scent',
  rage_cheap_slam: 'Peak Season',
  swing_extends_bleed: 'Open Wounds',
  tilling_bleed: 'Turned Soil',
  spin_momentum: 'Momentum',
  bleed_spread: 'Spreading Harvest',
  pickup_rage: 'Scavenge',
  lunch_shield: 'Hearty Lunch',
  channel_guard: 'Braced Spin',
  interrupt_lunch_reset: 'Quick Bite',
}

const BRANCHES = [
  ['single', 'Single'],
  ['area', 'Area'],
  ['survival', 'Survival'],
]

// 지금 켜 둔 특성이 쓰는 포인트.
export function spentPoints(talents, selected) {
  return talents.filter((talent) => selected.includes(talent.talentTemplateId)).reduce((sum, talent) => sum + talent.pointCost, 0)
}

// 갈래마다 한 열. 특성의 상태는 켜짐(selected) / 켤 수 있음(available) / 남은 포인트 부족(short)이다.
export function talentColumns(talents, profile) {
  const free = profile.talentPoints - spentPoints(talents, profile.talents)
  const stateOf = (talent) => {
    if (profile.talents.includes(talent.talentTemplateId)) return 'selected'
    return talent.pointCost <= free ? 'available' : 'short'
  }

  return BRANCHES.map(([branch, label]) => ({
    branch,
    label,
    talents: talents.filter((talent) => talent.branch === branch).map((talent) => ({ ...talent, state: stateOf(talent) })),
  }))
}

// 눌렀을 때 서버에 보낼 새 목록. 켜져 있으면 빼고 아니면 더한다.
export function toggled(selected, talentTemplateId) {
  return selected.includes(talentTemplateId) ? selected.filter((id) => id !== talentTemplateId) : [...selected, talentTemplateId]
}

// 다음 포인트. prices는 templates.talentPoints(1번부터), cropIds는 templates.talentPointCrops다. 다 샀으면
// state가 'maxed'이고, 아니면 잠김(단) → 부족(골드·작물) → 살 수 있음 순서로 본다.
export function nextPoint(prices, cropIds, profile) {
  const price = prices.find((row) => row.pointNumber === profile.talentPoints + 1)
  if (!price) return { state: 'maxed' }

  const held = (id) => profile.stacks.find((stack) => stack.stackTemplateId === id)?.amount ?? 0
  const crops = cropIds.map((id) => ({ stackTemplateId: id, amount: price.cropAmount, short: held(id) < price.cropAmount }))
  const goldShort = profile.gold < price.goldCost

  let state = 'buyable'
  if (profile.highestTierCleared < price.requiredTierCleared) state = 'locked'
  else if (goldShort || crops.some((crop) => crop.short)) state = 'short'

  return { ...price, state, goldShort, crops }
}
