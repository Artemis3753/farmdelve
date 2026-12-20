// 스킬마다 화면에 보여 줄 것(이름·아이콘·툴팁 줄)과 남은 초 계산, 그리고 아래 띠의 높이. 던전과 단수 방의
// 아래 띠(SkillBar·Dungeon·DungeonHall)가 함께 쓴다. 규칙서(combat/rules.js)는 화면을 모르게 두려고 따로
// 뺐다(2026-12-03 J 결정).
import { RAGE_PER_POINT, TICKS_PER_SECOND, skillNumbers } from './combat/rules.js'
import { t } from './i18n.js'

// 아래 띠(분노·체력·스킬·버프·대상)의 높이(px). 아이콘이 고정 크기라 배율과 상관없다. 시안 C의 120px이다 —
// 58px였을 때보다 배율이 한 단계 낮아지는 창 높이가 생긴다(J가 알고 고름, 2026-12-03). 단수 방도 같은 띠를
// 깔아서 스킬 칸이 두 화면에서 같은 자리에 오게 하려고 여기 둔다(Dungeon.jsx에서 내보내면 lint의
// react-refresh/only-export-components에 걸린다).
export const HUD_HEIGHT = 120

export const SKILL_LABELS = {
  furiousThrust: 'Furious Thrust',
  brutalSwing: 'Brutal Swing',
  overheadSlam: 'Overhead Slam',
  whirlingSlash: 'Whirling Slash',
  marketPriceRage: 'Market Price Rage',
  tilling: 'Tilling',
  packedLunch: 'Packed Lunch',
  corkIt: 'Cork It',
  // 스킬은 아니지만 특성이 바꾸는 것이라 특성 창이 이름을 찾는다(바닥에 떨어진 회복 새싹).
  pickup: 'Pickup',
  // 딜 미터의 줄 이름(2026-12-04). 스킬 칸에는 없지만 피해 사건의 ability로 남는 둘이다.
  autoAttack: 'Auto Attack',
  bleed: 'Bleed',
}

// 스킬 id → 그림 팩(Ninja Adventure, CC0)의 아이콘 파일 이름. 확장자와 "Disabled"를 붙이지 않은
// 이름만 적는다 — 팩이 회색판을 "<이름>Disabled.png"로 같은 폴더에 두어서, 쓸 수 없을 때는 이름 뒤에
// 붙이기만 하면 된다. 파일은 client/public/art/에 원래 이름 그대로 복사해 두었고, Vite가 public/을
// 사이트 맨 위(/)에 그대로 내주므로 "/art/<이름>.png"로 부른다.
export const SKILL_ICONS = {
  // 1번과 4번은 팩에 이름에 맞는 그림이 없어서 같은 색과 타일 모양으로 새로 그렸다(2026-12-10 J 선택).
  // 낫의 굽은 날은 찌르기로 안 읽혀서 1번만 쇠스랑이다.
  furiousThrust: 'PitchforkThrust',
  brutalSwing: 'Harvest',
  overheadSlam: 'Mine',
  whirlingSlash: 'SickleWhirl',
  // 쿨기 둘(2026-11-27). 농사 게임이라 농사 쪽 그림에서 골랐다. Market Price Rage는 "작물값이 뛰어서
  // 화가 난다"는 이름이라 금덩이(Money), Tilling은 "땅을 갈아엎어 균열을 낸다"라 땅이 솟는 그림(RockSpike)이다.
  // RockSpike의 흙색은 복도의 균열 칸(.tile-rift) 색과도 이어진다.
  marketPriceRage: 'Money',
  tilling: 'RockSpike',
  // 회복 스킬(2026-12-10). 팩의 하트 그림이라 "체력이 찬다"가 바로 읽힌다.
  packedLunch: 'Heal',
  // 차단(2026-12-16). 팩의 주먹 그림이라 "끊어 친다"로 읽힌다(WoW Pummel).
  corkIt: 'Punch',
  // 회복 새싹. 팩에 따로 맞는 아이콘이 없어서 도시락과 같은 하트를 쓴다.
  pickup: 'Heal',
  // 파열 어픽스의 디버프(2026-12-04). 스킬은 아니지만 같은 팩의 아이콘이라 여기서 이름을 찾는다. 몹이 터지는 규칙이라
  // 폭발 그림(Explosion)이다.
  bursting: 'Explosion',
}

// 지금 틱에서 untilTick까지 남은 초. 스킬창의 쿨·지속 숫자에 쓴다. 올림이라 "0"은 나오지 않는다 —
// 0.1초가 남아도 1로 보이고, 다 끝나는 틱에 숫자가 사라진다(WoW 액션바 숫자와 같은 방식).
export function secondsLeft(tick, untilTick) {
  return Math.ceil((untilTick - tick) / TICKS_PER_SECOND)
}

// 출혈 줄의 전체 길이 = 포인트를 다 쓴 5c 출혈의 지속시간(틱). 포인트마다 줄 길이를 따로 잡으면 1c 출혈도 꽉 찬 줄로
// 시작해서 "얼마나 오래 걸렸나"가 줄 길이로 비교되지 않는다. 한 기준으로 두면 1c는 짧은 줄, 5c는 긴 줄이다.
// 지속시간은 규칙서의 숫자에서 읽어 규칙이 바뀌어도 어긋나지 않는다(공격력은 지속시간과 상관없어 0을 넘긴다).
const BLEED_NUMBERS = skillNumbers(0).whirlingSlash
const BLEED_FULL_TICKS = BLEED_NUMBERS.bleedBaseTicks + BLEED_NUMBERS.bleedTicksPerPoint * BLEED_NUMBERS.maxPoints

// 출혈이 아직 남은 비율(0~1). 갱신(pandemic)으로 5c 지속시간을 넘겨 늘어나도 줄이 틀 밖으로 나가지 않게 1에서 자른다.
export function bleedRatio(tick, endTick) {
  return Math.min(1, Math.max(0, (endTick - tick) / BLEED_FULL_TICKS))
}

// 틱 → "0.7s", 분노 단위 → "0.5", 배율 → "20%". 규칙서는 단위를 그대로 두므로 글자로 바꾸는 일은 여기서 한다.
const seconds = (ticks) => t('{n}s', { n: ticks / TICKS_PER_SECOND })
const points = (rage) => `${rage / RAGE_PER_POINT}`
const percent = (multiplier) => `${Math.round((multiplier - 1) * 100)}%`

// 특성 창의 효과 칸(2026-12-18, 12개로 2026-12-20). 결과 숫자만으로는 어느 스킬이 바뀌는지 안 읽혀서 바뀌는
// 스킬·조건·바뀌는 것을 돌려준다. 숫자는 그 특성 하나만 넣고 규칙서에서 읽어서 규칙이 바뀌어도 어긋나지 않는다.
// 아는 특성이 아니면 null이라, 표에 먼저 들어온 특성도 버튼은 선다.
export function talentEffect(effectKey) {
  const n = skillNumbers(0, [effectKey])
  const rage = (from, to) => t('Rage {from} → {to}', { from: points(from), to: points(to) })
  const ratio = (value) => `${Math.round(value * 100)}%`
  const effect = (skill, condition, change) => ({ skill, condition, change })

  switch (effectKey) {
    case 'thrust_execute': {
      const { rageGain, executeRageGain, executeRatio } = n.furiousThrust
      return effect('furiousThrust', t('Target {n} HP or less', { n: ratio(executeRatio) }), rage(rageGain, executeRageGain))
    }
    case 'thrust_crit_rage': {
      const { rageGain, critRageBonus } = n.furiousThrust
      return effect('furiousThrust', t('On crit'), rage(rageGain, rageGain + critRageBonus))
    }
    case 'slam_vs_bleed':
      return effect('overheadSlam', t('Bleeding target'), t('Damage +{n}', { n: percent(n.overheadSlam.bleedMultiplier) }))
    case 'rage_cheap_slam':
      return effect(
        'overheadSlam',
        t('{name}, {n}+ Rage', { name: t(SKILL_LABELS.marketPriceRage), n: n.overheadSlam.discountMinPoints }),
        t('Rage cost -{n}', { n: points(n.overheadSlam.discount) }),
      )
    case 'swing_extends_bleed':
      return effect('brutalSwing', t('Bleeding target'), t('Bleed +{time}', { time: seconds(n.brutalSwing.bleedExtendTicks) }))
    case 'tilling_bleed':
      return effect('tilling', null, t('Bleed {time}', { time: seconds(n.tilling.bleedTicks) }))
    case 'spin_momentum': {
      const { rageGain, momentumRageGain } = n.brutalSwing
      const change = t('Rage / target {from} → {to}', { from: points(rageGain), to: points(momentumRageGain) })
      return effect('brutalSwing', t('After full spin'), change)
    }
    case 'bleed_spread':
      return effect('whirlingSlash', t('Bleeding enemy dies'), t('Bleed jumps {n} tile', { n: n.whirlingSlash.spreadRange }))
    case 'pickup_rage':
      return effect('pickup', null, t('Rage +{n}', { n: points(n.pickup.rageGain) }))
    case 'lunch_shield':
      return effect('packedLunch', null, t('Overheal → Shield'))
    case 'channel_guard':
      return effect('whirlingSlash', t('While spinning'), t('Damage taken -{n}', { n: ratio(n.whirlingSlash.guardRatio) }))
    case 'interrupt_lunch_reset':
      return effect('corkIt', t('On interrupt'), t('Resets {name}', { name: t(SKILL_LABELS.packedLunch) }))
    default:
      return null
  }
}

// 스킬 툴팁의 줄들(이름 줄은 빼고). 줄 하나는 칸 1~2개의 배열이고, 칸이 둘이면 왼쪽·오른쪽 끝에 붙는다(WoW
// 툴팁의 "자원 | 쿨" 줄 모양). 위 줄에 자원·쿨·지속을, 아래 줄에 효과 숫자를 둔다. 문장은 쓰지 않는다 —
// 규칙 설명은 docs/design-backlog.md에 있다. 숫자는 모두 규칙서의 skillNumbers에서 읽는다. 피해가 공격력 × 계수라
// 지금 장비의 공격력을 받는다 — 낫을 강화하면 툴팁 숫자도 같이 오른다.
export function tooltipLines(skill, attackPower, talents = []) {
  // 켜 둔 특성이 이 스킬을 바꾸면 맨 아래에 한 줄씩 붙는다(특성 창의 효과 칸과 같은 글자).
  const talentLines = talents
    .map(talentEffect)
    .filter((effect) => effect?.skill === skill)
    .map(({ condition, change }) => (condition ? [condition, change] : [change]))
  return [...skillLines(skill, attackPower), ...talentLines]
}

function skillLines(skill, attackPower) {
  const n = skillNumbers(attackPower)[skill]
  switch (skill) {
    case 'furiousThrust':
      return [[t('Rage +{n}', { n: points(n.rageGain) })], [t('Damage {n}', { n: n.damage })]]
    case 'brutalSwing':
      return [
        [t('Rage +{n} / target', { n: points(n.rageGain) })],
        [t('Damage {n} / target', { n: n.damage }), `${n.width}×${n.depth}`],
        [t('Max targets {n}', { n: n.maxTargets })],
      ]
    case 'overheadSlam':
      // 포인트별 한 줄(2026-12-03 J). 몇 점에서 얼마인지 계산 없이 읽힌다.
      return [
        [t('Rage {min}–{max}', { min: n.minPoints, max: n.maxPoints })],
        ...n.damageByPoints.map((damage, i) => [t('{points}  Damage {n}', { points: i + 1, n: damage })]),
      ]
    case 'whirlingSlash':
      return [
        [t('Rage {min}–{max}', { min: n.minPoints, max: n.maxPoints }), t('{time} / Rage', { time: seconds(n.tickTicks) })],
        [t('Range'), `${n.size}×${n.size}`],
        // 포인트 하나가 채널 한 바퀴다. 오른쪽은 1~5포인트를 다 썼을 때의 회전 피해 합(적 한 명당)이다. 출혈도
        // 범위 안 모든 적에게 걸리지만(2026-12-06 J) 합에 넣지 않고 아래 두 줄에 따로 둔다 — 틱 피해가 포인트에 따라
        // 달라져서 한 숫자로 못 줄이고, 지속시간도 따로 늘기 때문이다.
        [t('Damage {n} / spin', { n: n.tickDamage }), `${n.tickDamage * n.minPoints}–${n.tickDamage * n.maxPoints}`],
        [t('Bleed {n} +{per} / Rage', { n: n.bleedDamage, per: n.bleedDamagePerPoint }), t('{time} tick', { time: seconds(n.bleedIntervalTicks) })],
        [t('Duration {base} +{per} / Rage', { base: seconds(n.bleedBaseTicks), per: seconds(n.bleedTicksPerPoint) })],
      ]
    case 'corkIt':
      return [[t('Cooldown {time}', { time: seconds(n.cooldownTicks) })], [t('Interrupt')]]
    case 'packedLunch':
      // 회복량이 최대 체력의 비율이라 장비 숫자 없이 %로 적는다. 오른쪽은 1~5포인트를 다 썼을 때의 범위다.
      return [
        [t('Rage {min}–{max}', { min: n.minPoints, max: n.maxPoints }), t('Cooldown {time}', { time: seconds(n.cooldownTicks) })],
        [
          t('Heal {n} / Rage', { n: `${Math.round(n.healRatioPerPoint * 100)}%` }),
          `${Math.round(n.healRatioPerPoint * n.minPoints * 100)}–${Math.round(n.healRatioPerPoint * n.maxPoints * 100)}%`,
        ],
      ]
    case 'marketPriceRage':
      return [
        [t('Cooldown {time}', { time: seconds(n.cooldownTicks) }), t('Duration {time}', { time: seconds(n.durationTicks) })],
        [t('Damage +{n}', { n: percent(n.multiplier) })],
      ]
    case 'tilling':
      return [
        [t('Cooldown {time}', { time: seconds(n.cooldownTicks) }), t('Duration {time}', { time: seconds(n.durationTicks) })],
        [t('Damage taken +{n}', { n: percent(n.multiplier) }), `${n.size}×${n.size}`],
      ]
    default:
      return []
  }
}
