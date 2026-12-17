// 등급 색(2026-12-16 J 결정). 여기는 class 이름만 정하고 색과 효과는 game.css에 있다.

// 강화 임계점. 높은 것부터 본다. 색 순서(초록 → 파랑 → 보라 → 주황)는 WoW의 아이템 등급색을 따랐다.
const GEAR_GRADES = [
  [20, 'grade-orange'],
  [15, 'grade-purple'],
  [10, 'grade-blue'],
  [5, 'grade-green'],
]

// 색은 문장 아이콘의 금속·보석 색이다.
const CREST_GRADES = {
  'Seed Crest': 'crest-seed',
  'Sprout Crest': 'crest-sprout',
  'Harvest Crest': 'crest-harvest',
  'Heirloom Crest': 'crest-heirloom',
  'Prize Crest': 'crest-prize',
}

export function gearGrade(level) {
  return GEAR_GRADES.find(([threshold]) => level >= threshold)?.[1]
}

export function crestGrade(name) {
  return CREST_GRADES[name]
}

// 2층 문패 숫자색. 그 단수에서 떨어지는 문장(crest)의 등급과 구간이 같다(11~15 Heirloom, 16~20 Prize). 1~10단은
// 기본색이라 undefined다.
export function tierGrade(tier) {
  if (tier >= 16) return 'crest-prize'
  if (tier >= 11) return 'crest-heirloom'
}
