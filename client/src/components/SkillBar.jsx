// 아래 띠 가운데의 스킬 칸 8개와 GCD 막대. Dungeon.jsx에서 떼어 낸 것은 호버 툴팁이 이 칸에 붙기
// 때문이다(2026-12-03 J 결정, HUD C). 단수 방도 같은 칸을 state 없이 그린다 — 싸우기 전에 툴팁을 보게 하려는
// 것이다(2026-12-03 J 결정).
import {
  COOLDOWN_SKILLS,
  LUNCH_COOLDOWN_TICKS,
  CORK_IT_COOLDOWN_TICKS,
  GCD_TICKS,
  QUEUE_WINDOW_TICKS,
  RAGE_PER_POINT,
} from '../combat/rules.js'
import { SKILL_ICONS, secondsLeft } from '../skills.js'
import SkillTooltip from './SkillTooltip.jsx'

const SKILL_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8]

// 칸 번호 → 그 칸에 놓인 스킬. 스펙의 스킬 번호를 그대로 쓴다.
const SLOT_SKILLS = {
  1: 'furiousThrust',
  2: 'brutalSwing',
  3: 'overheadSlam',
  4: 'whirlingSlash',
  5: 'marketPriceRage',
  6: 'tilling',
  7: 'corkIt',
  8: 'packedLunch',
}

// 칸 번호 → 칸 구석에 적는 키 글자. 쿨기 둘은 숫자 5·6 대신 Q·E다(2026-12-02 J 결정). WASD에 손을 둔 채
// 왼손이 닿는 자리라, 걸으면서 누르려고 손을 숫자 줄까지 뻗지 않아도 된다. Dungeon.jsx의 KEY_SKILLS와 같이 바꿔야 한다.
const SLOT_KEY_LABELS = {
  1: '1',
  2: '2',
  3: '3',
  4: '4',
  5: 'Q',
  6: 'E',
  7: 'F',
  8: 'C',
}

// 분노를 쓰는 스킬. 1c도 없으면 눌러도 나가지 않아서 슬롯을 어둡게 한다.
const SPENDER_SKILLS = ['overheadSlam', 'whirlingSlash', 'packedLunch']

// state는 규칙서(combat/rules.js)의 전투 상태 그대로다. 칸마다 쿨·GCD·분노를 직접 읽는다. 단수 방처럼 싸움이
// 없는 곳은 null을 넘기고, 그때는 아이콘·키 글자·툴팁만 그린다(쿨·GCD를 셀 상태가 없다).
// attackPower는 툴팁의 피해 숫자용이다. 싸우는 중이면 state에도 있지만, 단수 방은 state가 없어서 따로 받는다.
// talents는 특성이 바꾸는 툴팁 숫자(범위 등)용이고, attackPower와 같은 이유로 따로 받는다.
function SkillBar({ state, attackPower, talents }) {
  if (state === null) {
    return (
      <div className="hud-skills">
        <ul className="skill-row">
          {SKILL_SLOTS.map((n) => (
            <li key={n} className="skill-key">
              <img className="skill-icon" src={`/art/${SKILL_ICONS[SLOT_SKILLS[n]]}.png`} alt="" />
              <span className="skill-key-number">{SLOT_KEY_LABELS[n]}</span>
              <SkillTooltip skill={SLOT_SKILLS[n]} attackPower={attackPower} talents={talents} />
            </li>
          ))}
        </ul>
      </div>
    )
  }

  // GCD가 끝날 때까지 남은 틱. 채널(Whirling Slash)은 GCD를 더 길게 잡으므로 막대는 가득 찬 채로 멈춰 있다가 준다.
  const gcdLeft = Math.max(0, state.gcdReadyTick - state.tick)

  return (
    <div className="hud-skills">
      <ul className="skill-row">
        {SKILL_SLOTS.map((n) => {
          const skill = SLOT_SKILLS[n]
          // 쿨기(5·6번)면 그 스킬의 { endTick, readyTick }, 아니면 null.
          const cooldown = COOLDOWN_SKILLS[skill] ? state[skill] : null
          // 지속(15초)이 쿨(30·60초)보다 짧아서, 효과가 켜져 있는 동안은 언제나 쿨도 돌고 있다.
          const active = cooldown !== null && state.tick < cooldown.endTick
          // 여세 특성: 다음 휩쓸기가 두 배인 동안 칸이 빛난다(WoW의 발동 강조와 같은 읽기).
          const primed = skill === 'brutalSwing' && state.momentum
          const onCooldown = cooldown !== null && state.tick < cooldown.readyTick

          // 스펜더는 분노가 1c도 없으면 눌러도 나가지 않는다. 부채꼴(GCD)은 "곧 밝아진다"로 읽히지만, 팩의
          // 회색판은 "분노가 모자라 지금은 못 쓴다"는 다른 이유를 보여 준다.
          const noRage = SPENDER_SKILLS.includes(skill) && state.rage < RAGE_PER_POINT

          // 회복은 체력이 가득이면 눌러도 나가지 않는다.
          const noNeed = skill === 'packedLunch' && state.playerHp >= state.playerMaxHp

          // Packed Lunch와 Cork It은 쿨이 있지만 켜지는 효과가 없어서 쿨기 목록(COOLDOWN_SKILLS)에 없다. 쿨이 도는
          // 동안 자기 쿨을 그린다. 도시락은 끝나면 다른 스킬처럼 GCD를 그리고, Cork It은 GCD를 쓰지 않아 그리지 않는다.
          const ownTotal = { packedLunch: LUNCH_COOLDOWN_TICKS, corkIt: CORK_IT_COOLDOWN_TICKS }[skill]
          const cooling = ownTotal !== undefined && state.tick < state[skill].readyTick

          // 칸을 덮는 부채꼴이 걷힌 비율(0~1). null이면 덮지 않는다.
          //
          // GCD가 끝나기 QUEUE_WINDOW_TICKS 전부터는 눌러도 받아 주고(끝나는 틱에 나간다) 연타와 같은
          // 속도가 나오므로, 부채꼴은 그 시점에 다 걷힌다. GCD가 완전히 끝난 뒤에야 밝히면 밝아진 걸 보고
          // 누르는 사람은 반응 시간만큼 늦어서, 연타가 더 빠른 구조가 된다(2026-11-17 직접 눌러 확인).
          //
          // 쿨기는 GCD를 쓰지 않아 GCD 중에도 바로 나간다(규칙서 castCooldown). 같이 덮으면 "지금은 못
          // 쓴다"로 읽혀서 누를 수 있는 순간을 놓치므로, 자기 쿨만 그린다. 켜져 있는 동안은 빛나는 테두리가
          // 있어서 덮지 않는다.
          let swept = null
          if (cooldown) {
            if (onCooldown && !active) {
              const { cooldownTicks, durationTicks } = COOLDOWN_SKILLS[skill]
              swept = 1 - (cooldown.readyTick - state.tick) / (cooldownTicks - durationTicks)
            }
          } else if (cooling) {
            swept = 1 - (state[skill].readyTick - state.tick) / ownTotal
          } else if (skill !== 'corkIt' && gcdLeft > QUEUE_WINDOW_TICKS) {
            swept = Math.max(0, 1 - (gcdLeft - QUEUE_WINDOW_TICKS) / (GCD_TICKS - QUEUE_WINDOW_TICKS))
          }

          // 칸 가운데 숫자는 하나만 둔다. 켜져 있는 동안은 효과가 꺼질 때까지, 꺼진 뒤에는 다시 쓸 수
          // 있을 때까지의 초다. 어느 숫자인지는 칸이 알려 준다 — 빛나는 원래 색 칸이면 효과, 회색 칸이면 쿨이다.
          // 숫자 색으로 나누는 것도 해 봤지만 금색 숫자가 금덩이·흙색 아이콘 위에서 묻혀서 흰색 하나로
          // 두었다(2026-11-27 화면 확인).
          let timer = null
          if (active) timer = secondsLeft(state.tick, cooldown.endTick)
          else if (onCooldown) timer = secondsLeft(state.tick, cooldown.readyTick)
          else if (cooling) timer = secondsLeft(state.tick, state[skill].readyTick)
          // 회색판은 "지금 눌러도 안 나간다"는 뜻이다. 켜져 있는 동안도 쿨이라 못 누르지만, 그때 회색이면
          // 빛나는 테두리와 반대 뜻이 한 칸에 겹친다 — 켜진 동안은 원래 색을 두고, 꺼진 뒤 쿨만 남았을 때 회색으로 바꾼다.
          const greyIcon = noRage || noNeed || cooling || (onCooldown && !active)

          return (
            <li
              key={n}
              className={active || primed ? 'skill-key skill-key-active' : 'skill-key'}
            >
              {/* alt는 비운다. 이름은 툴팁이 알려 주고, 그림이 안 뜰 때 이름이 칸 안에 글자로 튀어나오면
                  칸이 깨진다. 예전의 title(브라우저 기본 툴팁)은 뺐다 — 남겨 두면 1초 뒤 같은 자리에 겹쳐 뜬다. */}
              <img
                className={noRage ? 'skill-icon skill-icon-dim' : 'skill-icon'}
                src={`/art/${SKILL_ICONS[skill]}${greyIcon ? 'Disabled' : ''}.png`}
                alt=""
              />
              {swept !== null && (
                <span className="skill-key-sweep" style={{ '--swept': `${swept * 100}%` }} />
              )}
              {timer !== null && <span className="skill-key-timer">{timer}</span>}
              {/* 누를 키. 아이콘이 칸을 다 차지해서 구석에 작게 얹는다. */}
              <span className="skill-key-number">{SLOT_KEY_LABELS[n]}</span>
              <SkillTooltip skill={skill} attackPower={attackPower} talents={talents} />
            </li>
          )
        })}
      </ul>
      <div className="gcd-bar">
        <div style={{ width: `${Math.min(1, gcdLeft / GCD_TICKS) * 100}%` }} />
      </div>
    </div>
  )
}

export default SkillBar
