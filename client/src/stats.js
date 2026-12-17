import { CRIT_MULTIPLIER, armorReduction, critChance } from './combat/rules.js'
import { t } from './i18n.js'

// 장착한 장비 → 전투 능력치(2026-12-03 J 결정). hall.js처럼 React도 화면도 모르는 순수 함수다. 대장간(표시)과
// 던전(전투)이 같은 함수를 부른다 — 두 곳이 따로 계산하면 화면에 적힌 숫자와 실제로 싸우는 숫자가 어긋날 수 있다.
//
// 전투 규칙서(combat/rules.js)는 장비를 모른다. 여기서 만든 숫자 묶음만 받는다. 그래서 전투 테스트는 장비 없이
// 숫자만으로 상태를 만든다.

// 강화 한 단계가 기본 수치에 더하는 비율(백로그 Gear upgrading): base × (1 + 0.1 × 단계). +20(상한)이면 세 배, +10이면 두 배다 —
// 처음에는 10단 몬스터 배율 1.08⁹ ≈ 2.0과 맞춘 숫자였다. 2차 밸런스(2026-12-06)에서 5단부터 12%로 꺾어 10단이 약
// 2.5배가 됐으므로, 지금은 다섯 칸을 다 +10으로 올려도 10단은 1단 +0보다 어렵다(끝단은 강화에 실력을 더해야 한다).
const UPGRADE_STEP = 0.1

// 장비 하나의 능력치 하나를 강화 단계만큼 올린 값. 반올림은 장비마다 한다 — 다섯 장비를 더한 뒤 한 번 반올림하면
// 대장간에 보이는 장비별 숫자의 합과 전투의 숫자가 1씩 어긋날 수 있다.
export function upgradedStat(base, level) {
  return Math.round(base * (1 + UPGRADE_STEP * level))
}

// 장착 칸 다섯 개의 합. 체력은 전부 장비에서 나온다(WoW가 WoD부터 체력을 체력 능력치에서만 얻는 것과 같은
// 방식, J 결정) — 기본 체력이 따로 없으므로 방어구가 +0이면 2000, 넷 다 +10이면 4000이다.
//
// 칸이 비어 있으면(null) 건너뛴다. 지금은 해제가 없어 칸이 비지 않지만, 시작 때 방어구 칸이 비는 설계(백로그
// Character progression)가 남아 있어서 막아 둔다.
export function gearStats(player, templates) {
  // crit은 치명타 수치(원래 숫자)다. 확률로 바꾸는 일은 방어력처럼 전투 규칙서가 한다(combat/rules.js critChance).
  const stats = { attackPower: 0, maxHp: 0, armor: 0, crit: 0 }

  for (const gearInstanceId of Object.values(player.equipped)) {
    if (gearInstanceId === null) continue
    const gear = player.gear.find((g) => g.gearInstanceId === gearInstanceId)
    const template = templates.gear.find((t) => t.gearTemplateId === gear.gearTemplateId)

    stats.attackPower += upgradedStat(template.baseAttackPower, gear.upgradeLevel)
    stats.maxHp += upgradedStat(template.baseHealth, gear.upgradeLevel)
    stats.armor += upgradedStat(template.baseArmor, gear.upgradeLevel)
    stats.crit += upgradedStat(template.baseCrit, gear.upgradeLevel)
  }

  return stats
}

// 보유 특성의 effectKey 목록. 서버는 보유 특성을 id로 주고(player.talents), 전투 규칙은 id가 아니라 이름으로 찾는다
// (seed.sql의 순서에 기대지 않으려고). 순서는 templates.talents의 순서(단, id)를 따라 항상 같다.
export function talentKeys(player, templates) {
  return templates.talents
    .filter((talent) => player.talents.includes(talent.talentTemplateId))
    .map((talent) => talent.effectKey)
}

// 거처 능력치 판에 적는 값(2026-12-10, 플레이어 피드백). 확률과 감소율은 전투 규칙서의 식을 그대로 불러 쓴다.
//
// power는 "종합 공격력" 한 숫자: 치명타까지 넣은 평균 한 방이다. 공격 쪽만 보고, 체력·방어력은 들어가지 않는다.
export function sheetStats({ attackPower, maxHp, armor, crit }) {
  const chance = critChance(crit)
  return {
    power: Math.round(attackPower * (1 + chance * (CRIT_MULTIPLIER - 1))),
    attackPower,
    critChance: chance,
    maxHp,
    armor,
    reduction: armorReduction(armor),
  }
}

// 가방 장비를 끼웠을 때 거처 능력치 판의 값이 얼마나 달라지는지. 달라지는 칸만 담는다.
export function sheetDiff(player, templates, gear) {
  const { slot } = templates.gear.find((t) => t.gearTemplateId === gear.gearTemplateId)
  const swapped = { ...player, equipped: { ...player.equipped, [slot]: gear.gearInstanceId } }
  const now = sheetStats(gearStats(player, templates))
  const next = sheetStats(gearStats(swapped, templates))

  return Object.fromEntries(
    Object.keys(now)
      .filter((key) => next[key] !== now[key])
      .map((key) => [key, next[key] - now[key]]),
  )
}

// 음식 하나를 능력치에 얹는다(2026-12-05). food는 /api/templates의 foods 한 줄이고, 안 먹었으면 undefined다.
// 조합 음식(2026-12-15)은 bonuses에 능력치를 둘 담아 오므로 하나씩 차례로 얹는다.
//
// 치명타만 갈래가 다르다. 장비의 crit은 확률이 아니라 수치라서(combat/rules.js critChance) 거기에 5를 더하면
// 5%p가 아니다. 확률에 그대로 더할 몫을 critBonus 칸에 따로 싣는다.
export function applyFood(stats, food) {
  if (!food) return stats

  let result = stats
  for (const { stat, bonusPercent } of food.bonuses) {
    const bonus = bonusPercent / 100
    if (stat === 'crit') {
      result = { ...result, critBonus: (result.critBonus ?? 0) + bonus }
    } else {
      // 원래 값(stats)에 곱한다. 한 음식의 능력치는 서로 다른 칸이라 순서가 결과를 바꾸지 않는다.
      result = { ...result, [stat]: Math.round(stats[stat] * (1 + bonus)) }
    }
  }
  return result
}

const STAT_LABELS = { maxHp: 'HP', attackPower: 'Attack', crit: 'Crit' }

// 화면에 적는 짧은 글. 'HP +10%'. 음식 하나가 아니라 bonuses의 한 줄({ stat, bonusPercent })을 받는다 — 능력치마다
// 색이 달라서(.food-maxHp 등) 화면이 줄마다 따로 그린다.
export function foodBonusText({ stat, bonusPercent }) {
  return `${t(STAT_LABELS[stat])} +${bonusPercent}%`
}
