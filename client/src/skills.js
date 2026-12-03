// 스킬마다 화면에 보여 줄 것(이름·아이콘)과 남은 초 계산. 던전 아래 띠(SkillBar·Dungeon)가 함께 쓰고, 툴팁도
// 여기서 읽게 된다. 규칙서(combat/rules.js)는 화면을 모르게 두려고 따로 뺐다(2026-12-03 J 결정).
import { TICKS_PER_SECOND } from './combat/rules.js'

export const SKILL_LABELS = {
  furiousThrust: 'Furious Thrust',
  brutalSwing: 'Brutal Swing',
  overheadSlam: 'Overhead Slam',
  whirlingSlash: 'Whirling Slash',
  marketPriceRage: 'Market Price Rage',
  tilling: 'Tilling',
}

// 스킬 id → 그림 팩(Ninja Adventure, CC0)의 아이콘 파일 이름. 확장자와 "Disabled"를 붙이지 않은
// 이름만 적는다 — 팩이 회색판을 "<이름>Disabled.png"로 같은 폴더에 두어서, 쓸 수 없을 때는 이름 뒤에
// 붙이기만 하면 된다. 파일은 client/public/art/에 원래 이름 그대로 복사해 두었고, Vite가 public/을
// 사이트 맨 위(/)에 그대로 내주므로 "/art/<이름>.png"로 부른다.
export const SKILL_ICONS = {
  furiousThrust: 'AttackUpgrade',
  brutalSwing: 'Harvest',
  overheadSlam: 'Mine',
  whirlingSlash: 'Shuriken',
  // 쿨기 둘(2026-11-27). 농사 게임이라 농사 쪽 그림에서 골랐다. Market Price Rage는 "작물값이 뛰어서
  // 화가 난다"는 이름이라 금덩이(Money), Tilling은 "땅을 갈아엎어 균열을 낸다"라 땅이 솟는 그림(RockSpike)이다.
  // RockSpike의 흙색은 복도의 균열 칸(.tile-rift) 색과도 이어진다.
  marketPriceRage: 'Money',
  tilling: 'RockSpike',
}

// 지금 틱에서 untilTick까지 남은 초. 스킬창의 쿨·지속 숫자에 쓴다. 올림이라 "0"은 나오지 않는다 —
// 0.1초가 남아도 1로 보이고, 다 끝나는 틱에 숫자가 사라진다(WoW 액션바 숫자와 같은 방식).
export function secondsLeft(tick, untilTick) {
  return Math.ceil((untilTick - tick) / TICKS_PER_SECOND)
}
