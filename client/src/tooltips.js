import { foodBonusText, upgradedStat } from './stats.js'
import { t } from './i18n.js'
import { crestGrade, gearGrade } from './grades.js'

// 호버 툴팁에 적을 내용(2026-12-16 J 결정). stats.js처럼 화면을 모르는 순수 함수이고, 그리는 일은
// components/Tooltip.jsx가 한다. 둘 다 { title, titleClass, meta, lines, sources }를 돌려준다. 서로 다른 종류의 정보를 칸으로
// 나눠서 화면이 다르게 그릴 수 있게 한다: meta는 부위·보유 수, lines([{ label, value?, diff?, className? }])는 능력치와
// 음식 효과, sources는 얻는 곳이다.

const SLOT_LABELS = { weapon: 'Weapon', head: 'Head', chest: 'Chest', legs: 'Legs', feet: 'Feet' }

const GEAR_STATS = [
  ['Attack', 'baseAttackPower'],
  ['HP', 'baseHealth'],
  ['Armor', 'baseArmor'],
  ['Crit', 'baseCrit'],
]

// compareTo는 같은 칸에 지금 장착한 장비다. 장착한 장비 자신을 가리킬 때는 null을 준다.
export function gearTooltip(gear, compareTo, templates) {
  const templateOf = (g) => templates.gear.find((row) => row.gearTemplateId === g.gearTemplateId)
  const template = templateOf(gear)
  const other = compareTo ? templateOf(compareTo) : null

  const lines = []
  for (const [label, key] of GEAR_STATS) {
    const value = upgradedStat(template[key], gear.upgradeLevel)
    const before = other ? upgradedStat(other[key], compareTo.upgradeLevel) : value
    // 없는 능력치는 줄을 만들지 않는다. 같은 칸의 장비는 능력치 종류가 같아서 잃는 줄이 생기지 않는다.
    if (value === 0) continue

    const line = { label: t(label), value }
    if (value !== before) line.diff = value - before
    lines.push(line)
  }

  const level = gear.upgradeLevel > 0 ? ` +${gear.upgradeLevel}` : ''
  return {
    title: `${t(template.name)}${level}`,
    titleClass: gearGrade(gear.upgradeLevel),
    meta: t(SLOT_LABELS[template.slot]),
    lines,
    sources: [],
  }
}

// name은 stack의 영어 이름이다. 얻는 곳은 templates에서 계산하므로 단이나 레시피가 늘어도 따로 고치지 않는다.
export function stackTooltip(name, player, templates) {
  const id = templates.stacks.find((s) => s.name === name)?.stackTemplateId
  const owned = player.stacks.find((s) => s.stackTemplateId === id)?.amount ?? 0
  const food = templates.foods.find((f) => f.stackTemplateId === id)

  const lines = (food?.bonuses ?? []).map((bonus) => ({ label: foodBonusText(bonus), className: `food-${bonus.stat}` }))
  const sources = []

  const tiers = templates.tiers.filter((row) => row.rewardCrestStackTemplateId === id).map((row) => row.tier)
  if (tiers.length > 0) {
    sources.push(t('Tier {min}–{max}', { min: Math.min(...tiers), max: Math.max(...tiers) }))
  }
  if (templates.crops.some((c) => c.seedStackTemplateId === id || c.cropStackTemplateId === id)) {
    sources.push(t('Greenhouse'))
  }
  // 음식은 거처에서 만들고 나머지 레시피는 대장간에서 만든다.
  if (templates.recipes.some((r) => r.craftedStackTemplateId === id)) {
    sources.push(t(food ? 'Shelter' : 'Smithy'))
  }

  return { title: t(name), titleClass: crestGrade(name), meta: t('Owned {count}', { count: owned }), lines, sources }
}
