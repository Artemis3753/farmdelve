// 연습장(허수아비 방)의 첫 상태. 서버도 런도 없이 던전의 전투 규칙(combat/rules.js)을 그대로 돌린다. village.js처럼
// React를 모른다.

import { createInitialState } from './combat/rules.js'

// 서버의 몬스터 템플릿에 없는 몸이라 같은 모양으로 여기서 만든다. 방어력 0이라 숫자가 스킬 툴팁과 같다. 공격
// 값은 쓰이지 않는다(허수아비는 때리지 않는다).
export const DUMMY_TEMPLATE = {
  monsterTemplateId: 0,
  name: 'Dummy',
  hp: 1000,
  armor: 0,
  autoAttack: 0,
  autoAttackSeconds: 2,
  dummy: true,
  isBoss: false,
}

// 하나(1번)와 뭉치 다섯(2번). 시작 칸(0, 4)에서 둘 다 보이고, 서로 범위 스킬이 같이 닿지 않게 떨어져 있다. 뭉치는
// (7, 4)에 서면 Brutal Swing(오른쪽)과 Whirling Slash가 다섯 모두에게 닿는 모양이다.
export const DUMMY_SPOTS = [
  { packNumber: 1, x: 3, y: 4 },
  { packNumber: 2, x: 7, y: 3 },
  { packNumber: 2, x: 7, y: 5 },
  { packNumber: 2, x: 8, y: 3 },
  { packNumber: 2, x: 8, y: 4 },
  { packNumber: 2, x: 8, y: 5 },
]

// stats·seed·talents는 createInitialState의 것과 같다. 단수는 1이라 어픽스가 없다. 산 특성도 허수아비에게
// 시험해 볼 수 있어야 해서 talents를 받는다.
export function createTrainingState(stats, seed, talents = []) {
  // createInitialState는 팩 번호로 자리를 정하고 한 팩에 네 자리뿐이라, 한 마리짜리 팩 여섯으로 세운 뒤 자리를
  // 덮어쓴다.
  const rows = DUMMY_SPOTS.map((_, i) => ({ packNumber: i + 1, monsterTemplateId: 0, amount: 1 }))
  const state = createInitialState([DUMMY_TEMPLATE], rows, true, 1, stats, seed, talents)
  return { ...state, monsters: state.monsters.map((m, i) => ({ ...m, ...DUMMY_SPOTS[i] })) }
}
