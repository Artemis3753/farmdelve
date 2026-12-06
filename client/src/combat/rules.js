// 전투 규칙서. React를 모르는 순수 JS라서, 브라우저 없이 node로 바로 불러
// 시험해볼 수 있다 — 화면(Dungeon.jsx)과 떼어 둔 이유가 이것이다.
//
// 모든 변화는 combatReducer 한 곳에서만 일어난다. 키 입력은 "눌린 방향"을
// 적어두고, 걸음은 tick마다 이어진다(2026-09-30). 단 키를 누르는 그 순간에도
// 한 걸음을 먼저 간다(2026-11-17) — 톡 쳐도 움직이게 하려는 것이다. 어느 쪽이든
// 걸음 사이 간격(MOVE_TICKS)은 지켜서 연타로 속도를 넘지 못한다. 같은 입력
// 순서를 넣으면 언제나 같은 결과가 나온다.
//
// 시간은 초가 아니라 정수 틱으로 센다. 0.1을 계속 더하면 소수 오차가 쌓여
// "2초가 지났나"가 한 틱씩 어긋난다. 20틱은 언제나 20틱이다.

// 한 틱 = 0.1초. 설계의 모든 시간(GCD 1초, 공격 2초, 채널 0.7초/CP, 장판 6·12초,
// 일제사격 8초)이 0.1의 배수라 틱으로 딱 떨어진다.
export const TICKS_PER_SECOND = 10;

// 복도 크기. 세로 9칸은 백로그 Dungeon space. 가로는 마지막 팩(80칸)과 그 대형
// 뒤로 여유를 둔 값이라 근거가 약하다 — 보스 자리가 정해지면 다시 본다.
export const CORRIDOR_HEIGHT = 9;
export const CORRIDOR_LENGTH = 90;

// 닫힌 울타리 문이 막는 칸(x). 1번 팩(x = 10)의 어그로 반경 5칸보다 왼쪽이라, 문 앞에서 기다려도 팩이 붙지 않는다.
export const GATE_X = 3;

// 팩 간격 10칸(백로그 Dungeon space). n번 팩은 x = n × 10에 선다.
const PACK_SPACING = 10;

// 이동 속도 초당 2.5칸 = 4틱에 한 칸(백로그 Dungeon space, 잠정). 추격하는 몬스터도 이 값을 쓴다 —
// 플레이어만 빠르면 물러나기가 공짜가 된다.
export const MOVE_TICKS = 4;

// 어그로 반경 5칸(백로그 Dungeon space). 거리는 가로·세로 칸 차이 중 큰 쪽으로 잰다 —
// 사거리 표기(range N = 대각선 포함 정사각형)와 같은 자라서, 대각선으로 다가가도
// 가로로 다가가도 같은 5칸이다(2026-11-17).
const AGGRO_RADIUS = 5;

// 몬스터가 때릴 수 있는 거리. 근접 사거리 1칸(대각선 포함, 백로그 Grid movement).
// 추격하는 몬스터는 이 거리까지 다가오면 멈춘다.
export const MELEE_RANGE = 1;

// Tab으로 고를 수 있는 거리(칸). 화면이 17칸이고 플레이어가 가운데라, 화면 밖 몬스터가 골라지지 않게
// 반폭과 같은 8로 둔다.
const TAB_RANGE = 8;

// 플레이어 능력치를 넘기지 않았을 때 쓰는 값. 게임 화면은 언제나 장착 장비에서 계산한 값(stats.js의 gearStats)을
// 넘기므로, 이 값으로 싸우는 것은 테스트뿐이다. 장비를 전투에 잇기(2026-12-03) 전의 상수 그대로라 — 공격력 10,
// 체력 2000(2026-11-27 1000 → 2000, J), 방어력 0 — 그 전에 손으로 뽑은 테스트 정답이 그대로 맞는다. 시작 장비
// +0의 실제 값과는 방어력만 다르다(장비는 112). 치명타 수치 0도 같은 이유다 — 다만 기본 5%는 장비와 상관없이
// 붙으므로, 테스트 숫자를 지키는 것은 이 값이 아니라 시드를 넘기지 않는 것이다(createInitialState의 seed).
const DEFAULT_STATS = { attackPower: 10, maxHp: 2000, armor: 0, crit: 0 };

// 전투 밖 회복(2026-11-27, J): 어그로 붙은 몬스터가 하나도 살아 있지 않으면 초당 최대 체력의 5%가 찬다.
// 솔로라 힐러가 없고 포션도 아직 없어서, 회복 수단이 0이면 22마리 동안 받은 피해가 쌓이기만 했다.
// 규칙은 백로그(2026-09-30)에 초당 20%로 있었는데, 그 속도면 팩 사이 5초 걷기에 다 차서 쉴지 고민할 일이
// 없다. 그래서 5%로 낮췄다. 속도는 WoW Recuperate(전투 밖 30초에 150%)와 같다. 쉬는 동안에도 런 타이머는 흐르니 "쉴까, 그냥 갈까"가
// 기록과 안전의 맞교환이 된다. 기다리는 시간 없이 바로 차는 이유: 어그로는 죽을 때까지 풀리지 않아서
// 싸우는 도중에 회복을 끼워 넣을 틈이 원래 없다.
const REST_HEAL_PER_SECOND = 0.05;

// 플레이어 자동공격(2026-11-17, 숫자는 전부 잠정이고 나중에 조정한다). 백로그는 "무기 종류의
// 고정 속도, medium"이라고만 하고 값을 정하지 않았다.
//
// 한 번에 주는 피해 = 공격력 × 계수. 플레이어의 모든 피해가 이 모양이다(2026-12-03 J 결정 — WoW도 근접 스킬
// 피해를 공격력 계수로 계산한다). 그래서 낫을 강화하면 자동공격만이 아니라 모든 스킬이 같은 비율로 세진다.
// 시작 낫(공격력 10)이면 자동공격만으로 쥐 한 마리(hp 500, 2026-11-27 절반으로 내림)를 잡는 데 25초가 걸린다.
const AUTO_ATTACK_COEFFICIENT = 4;
const PLAYER_ATTACK_TICKS = 2 * TICKS_PER_SECOND;

// 방어력 → 피해 감소율은 armor / (armor + ARMOR_K)(백로그 Stats). 나눗셈이라 100%에
// 닿지 않는다.
const ARMOR_K = 1000;

// 치명타(2026-12-03 J 결정). 확률 = 기본 5% + crit / (crit + CRIT_K)로, 방어력과 같은 나눗셈 모양이다(백로그
// Stats: 퍼센트 능력치는 공식 하나). 기본 5%는 WoW(6.0.2부터 모든 직업)와 Fellowship 둘 다 같은 값이고, 장비
// 수치의 감소 곡선 밖에서 더한다 — Fellowship도 5%를 감소 효과에서 뺀다.
//
// K를 방어력과 같은 1000으로 둔 것은 선데이가 정한 잠정값이다. 장비마다 10이면 +0 한 벌이 50 → 약 4.8%(합계
// 약 9.8%), 다섯 칸을 +10으로 올리면 100 → 약 9.1%(합계 약 14.1%)다. 1단 기대 피해가 약 10% 오르는데,
// 방어구를 넣을 때 받는 피해를 10% 줄인 것과 같은 크기로 맞췄다.
//
// 치명타 피해는 2배다. WoW·Fellowship 위키 둘 다 "두 배"라고 적는다.
const CRIT_K = 1000;
const BASE_CRIT_CHANCE = 0.05;
const CRIT_MULTIPLIER = 2;

// 장비 치명타 수치 → 치명타 확률(0~1보다 클 수 있음). 수치를 아주 크게 주면 1을 넘어서 언제나 치명타가 된다 —
// 테스트가 "항상 치명타"를 만들 때 이걸 쓴다. 화면에 보일 일은 없다(장비 수치가 그만큼 크지 않다).
export function critChance(crit) {
  return BASE_CRIT_CHANCE + crit / (crit + CRIT_K);
}

// 시드가 있는 가짜 난수(PRNG, mulberry32). Math.random()을 부르면 같은 입력에 다른 결과가 나와서 이 파일의
// 원칙(맨 위 주석)과 테스트가 깨진다. 그래서 난수 상자의 "지금 위치"(rngState, 32비트 정수)를 state에 들고 다니고,
// 한 번 꺼낼 때마다 다음 위치를 같이 돌려준다. 같은 시드면 몇 번을 다시 해도 같은 수열이다.
//
// mulberry32를 고른 이유: 열 줄 안쪽이라 라이브러리가 필요 없고, 상태가 정수 하나라 state에 그대로 담긴다.
// 암호용으로는 못 쓰지만 치명타 주사위에는 넘친다. Math.imul은 32비트 곱셈이다 — 그냥 *는 소수(double)로
// 계산해서 큰 수에서 아래 자리가 날아간다.
function nextRandom(rngState) {
  const next = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, rngState: next };
}

// 이번 피해가 치명타인지 굴린다. 굴린 뒤의 state(난수 위치가 한 칸 간 것)도 같이 돌려준다. 시드가 없으면(null)
// 굴리지 않고 언제나 아니다 — 시드를 넘기지 않은 테스트의 피해 숫자가 그대로 맞게 하려는 것이다(J 결정).
function rollCrit(state) {
  if (state.rngState === null) return { crit: false, state };
  const { value, rngState } = nextRandom(state.rngState);
  // 음식의 치명타(playerCritBonus)는 수치가 아니라 확률이라 변환한 뒤에 더한다.
  const chance = critChance(state.playerCrit) + (state.playerCritBonus ?? 0);
  return { crit: value < chance, state: { ...state, rngState } };
}

// 분노(Rage)는 정수 단위로 센다: 1c = 10 단위, 최대 5c = 50 단위(spec-note). 0.5c를 만드는
// 스킬(Brutal Swing)이 나중에 와도 소수가 필요 없게 하려는 것이다.
const RAGE_MAX = 50;

// 전체 쿨다운(GCD) 1초 고정(백로그 Tier-1 numbers). 자동공격과 소모품은 GCD를 쓰지 않는다.
export const GCD_TICKS = TICKS_PER_SECOND;

// GCD가 끝나기 이 틱 수 안에 누른 스킬 키는 기억해 두었다가 끝나는 틱에 쓴다(2026-11-17).
// WoW의 스펠 큐 창(0~400ms, 커뮤니티 자료)과 같은 발상이다. 틱이 0.1초이고 브라우저 타이머도
// 조금 흔들려서, 아주 조금 일찍 누른 입력이 버려지면 1초 주기 로테이션의 조작감이 둔해진다.
// 화면도 이 값을 쓴다: 슬롯이 "눌러도 받아 주는 시점"에 밝아지게 하려는 것이다.
export const QUEUE_WINDOW_TICKS = 3;

// 스킬 표. coefficient는 공격력에 곱하는 계수이고(피해 = 공격력 × 계수, 방어력 적용 전), rageGain은 분노
// 단위다(10 = 1c). 숫자는 잠정이다. 찌르기는 2026-12-05에 80에서 50으로 낮췄다 — 피해의 무게를 스펜더로 옮기려는
// 것이다(아래 SPENDER_COEFFICIENT_PER_POINT). 그래서 찌르기만 누를 때의 DPS는 70(50 + 자동공격 20)이고, 모아서 쓰는
// 사이클이 예전과 비슷한 값을 낸다.
// 아래 주석의 피해 숫자들도 공격력 10 기준이다.
//
// 스펜더(spender)는 표에 계수를 적지 않는다. 가진 분노의 정수 포인트를 전부 쓰고, 피해는
// spenderDamage가 쓴 포인트 수로 계산한다.
//
// 광역 빌더(area)는 한 명당 계수와 분노(rageGain)를 적는다. 대상 수에 비례해 쌓이는 값이다.
const SKILLS = {
  furiousThrust: { coefficient: 5, rageGain: 10 },
  overheadSlam: { spender: true },
  brutalSwing: { area: true, coefficient: 2.5, rageGain: 5 },
  whirlingSlash: { channel: true },
};

// Brutal Swing의 범위(백로그 Skill shapes in tiles): 내가 선 줄과 바라보는 쪽 앞 1줄, 폭 3칸(좌우
// 1칸씩)의 여섯 칸. 앞 2줄이던 때는 두 칸 뒤를 쫓아오는 몬스터까지 닿아서, 물러나며 휘두르면 거의 안 맞고
// 매번 맞힐 수 있었다(2026-11-30). 몬스터가 한 칸에 겹치므로 여섯 칸에도 5명이 넘게 서고, 상한이 의미를 갖는다. 한 명당 피해 25는 Furious Thrust(50)의 절반이다:
// 백로그의 "AoE 효율 0.5"로, 2명을 맞히면 단일 빌더와 같아진다(분노 0.5c × 2 = 1c도 같은 지점).
const SWING_ROWS = 1;
const SWING_HALF_WIDTH = 1;
const SWING_MAX_TARGETS = 5;

// Whirling Slash(2026-11-17, 숫자는 잠정): 채널 스펜더. 포인트당 0.7초(스펙) 동안 돌고, 0.7초마다
// 한 번(포인트당 한 틱) 사거리 1칸 안의 모든 적에게 공격력 × SPIN_TICK_COEFFICIENT를 준다. 틱 간격이 지속 시간과
// 같은 단위라서 n포인트는 정확히 n틱이다. 끝날 때 한 틱이라도 맞혔으면 체력을 SPIN_COMPLETION_HEAL
// 만큼 회복한다(백로그 표의 20, 포션 600보다 훨씬 작다). 틱 피해는 처음엔 Brutal Swing과 같은 40이었는데,
// 채널이 GCD를 3.5초나 잡는 값에 비해 약해서 2026-11-27 첫 클리어 뒤 90으로 올렸다: 적 4마리 기준으로
// "다른 걸 눌렀을 때보다 GCD당 더 버는 양"이 Overhead Slam(약 445)과 같아지는 값이 약 88이다.
// 대상이 하나면 여전히 Slam이 낫다(채널 약 149). 계산은 백로그 Whirling Slash 절.
// 2026-12-05에 Brutal Swing을 40에서 25로 낮추면서 광역 사이클의 총량이 줄지 않게 100으로 올렸다.
// 틱 피해는 공격력 × SPIN_TICK_COEFFICIENT(공격력 10이면 100). 회복량은 공격력과 상관없는 고정값이다.
const SPIN_TICK_INTERVAL = secondsToTicks(0.7);
const SPIN_TICK_COEFFICIENT = 10;
const SPIN_COMPLETION_HEAL = 20;

// Whirling Slash의 출혈(2026-11-18, 숫자는 잠정): 채널을 누르는 순간 사거리 1칸 안의 모든 적에게 건다
// (2026-12-06 J — 처음에는 선택한 대상 한 명이었다). 지속시간은 4초 + 쓴 포인트당 2초라서 1c 6초, 5c 14초이고
// 틱 간격(2초)의 배수라 틱이 딱 떨어진다. 틱 피해는 방어력을 무시한다(백로그 Stats).
const BLEED_BASE_TICKS = secondsToTicks(4);
const BLEED_TICKS_PER_POINT = secondsToTicks(2);
const BLEED_TICK_INTERVAL = secondsToTicks(2);
// 틱 피해 = (기본 + 쓴 포인트 × 포인트당) × 공격력(2026-12-06 J 결정, 숫자는 선데이). 공격력 10이면 1c 14, 3c 22,
// 5c 30이고, 지속시간도 같이 늘어서 한 대상의 출혈 합은 1c 42 / 3c 110 / 5c 210이다(예전에는 포인트와 상관없이
// 틱 50이라 5c 350). 포인트당 계수는 처음 0.5였다가 같은 날 J가 "소폭 너프"를 청해 0.4가 됐다. 포인트를 받아 틱 피해를 계산하는 곳은 bleedTickDamage 하나다 — 툴팁(SKILL_NUMBERS)과
// 실제 틱이 같은 식을 쓴다.
const BLEED_BASE_COEFFICIENT = 1;
const BLEED_COEFFICIENT_PER_POINT = 0.4;

// 출혈 틱 하나의 피해(방어력·배율·치명타 전). 포인트는 거는 순간의 값이 상태(bleed.points)에 들어 있다.
function bleedTickDamage(points, attackPower) {
  return (BLEED_BASE_COEFFICIENT + BLEED_COEFFICIENT_PER_POINT * points) * attackPower;
}

// pandemic(WoW, 2026-11-18): 이미 걸린 출혈을 다시 걸면 남은 시간을 새 지속시간에 이어 붙이되, 이어 붙이는
// 양은 새 지속시간의 30%까지다. 그래서 막판에 갱신하면 손해가 없고 일찍 갱신하면 초과분만 버려진다.
const BLEED_CARRY_RATIO = 0.3;

export const RAGE_PER_POINT = 10;

// 쿨기 둘(spec-note 5·6번, 2026-11-27 구현). 지속시간과 쿨은 spec-note 값 그대로다.
// 둘 다 GCD를 쓰지 않는다: WoW가 Shadowlands에서 순간 화력 쿨기를 GCD에서 뺀 이유와 같다 — 다음 버튼을
// 강화하는 것 말고 아무것도 안 하는 버튼이 GCD를 먹으면 로테이션이 끊긴다. 그래서 채널 중에도 켜진다.
// 상태는 스킬 id와 같은 이름의 객체 { endTick, readyTick }(Tilling은 균열 위치 x, y도)에 든다.
export const COOLDOWN_SKILLS = {
  marketPriceRage: { durationTicks: secondsToTicks(15), cooldownTicks: secondsToTicks(60) },
  tilling: { durationTicks: secondsToTicks(15), cooldownTicks: secondsToTicks(30) },
};

// Market Price Rage는 spec-note에 "공격력 +20%"라고 적혀 있지만, 지금 공격력을 쓰는 건 자동공격뿐이고
// 스킬은 고정 피해다. 문구대로면 평타만 세지므로 "플레이어가 주는 모든 피해 +20%"로 읽었다.
const MARKET_PRICE_RAGE_MULTIPLIER = 1.2;

// Tilling의 균열: 쓴 자리 주변 1칸(9칸)에 고정되고, 그 안의 적은 받는 피해가 10% 는다. 쓴 자리에 고정하는
// 이유는 spec-note의 "땅에 균열을 낸다"와 특성 4b("균열 안에 서 있을 때")가 둘 다 위치를 전제해서다.
const TILLING_MULTIPLIER = 1.1;
const RIFT_RADIUS = 1;

// Overhead Slam의 피해(2026-12-05 J 결정): 140 × 쓴 포인트. 포인트마다 같은 만큼 늘어서 5c까지 모으는 것이 가장
// 세다. 이전의 오목 곡선(200 × n^0.6)은 "5c가 항상 정답이면 안 된다"를 맞추려던 것이었는데, 4번째 포인트가 더해
// 주는 피해(72)가 그 포인트를 만든 찌르기(80)보다 작아서 모으는 보람이 없었다. WoW의 Eviscerate와 Fellowship Mara의
// Queen's Fang도 포인트당 일정하게 늘어난다. 찌르기를 80에서 50으로 낮춰 지속 DPS는 그대로 두었다.
//
// 140은 공격력 10 기준이다. 계수로는 14다.
const SPENDER_COEFFICIENT_PER_POINT = 14;

function spenderDamage(points, attackPower) {
  return SPENDER_COEFFICIENT_PER_POINT * points * attackPower;
}

// 스킬 툴팁이 보여 줄 숫자 묶음(2026-12-03 J 결정). 숫자를 새로 적지 않고 위의 상수를 가리키기만 한다 —
// 툴팁용 값을 따로 적으면 수치를 바꿀 때 한쪽만 고쳐져서 툴팁이 거짓말을 하게 된다. 단위는 규칙서 그대로
// (시간 = 틱, 분노 = 단위, 배율 = 곱하는 수)이고 글자로 바꾸는 일은 화면 쪽(skills.js)이 한다: 규칙서는
// 화면을 모르게 둔다.
//
// 상수가 아니라 함수인 이유(2026-12-03): 피해가 공격력 × 계수라 공격력을 알아야 숫자가 나온다. 툴팁은 계수가
// 아니라 지금 장비로 실제로 나가는 피해를 보여 준다(WoW 툴팁도 계산된 숫자를 보여 준다).
const MAX_POINTS = RAGE_MAX / RAGE_PER_POINT;

export function skillNumbers(attackPower) {
  return {
    furiousThrust: {
      damage: SKILLS.furiousThrust.coefficient * attackPower,
      rageGain: SKILLS.furiousThrust.rageGain,
    },
    brutalSwing: {
      // 계수가 2.5라 공격력이 홀수면 .5가 남는다. 실제 피해(damageMonster)와 같이 반올림해 보여 준다.
      damage: Math.round(SKILLS.brutalSwing.coefficient * attackPower),
      rageGain: SKILLS.brutalSwing.rageGain,
      maxTargets: SWING_MAX_TARGETS,
      // 범위 = 폭 × 깊이(내 줄 + 앞 SWING_ROWS줄).
      width: SWING_HALF_WIDTH * 2 + 1,
      depth: SWING_ROWS + 1,
    },
    overheadSlam: {
      minPoints: 1,
      maxPoints: MAX_POINTS,
      // 포인트 수별 피해. [0]이 1포인트다. 툴팁이 다섯 줄로 보여 준다(2026-12-03 J).
      damageByPoints: Array.from({ length: MAX_POINTS }, (_, i) => spenderDamage(i + 1, attackPower)),
    },
    whirlingSlash: {
      minPoints: 1,
      maxPoints: MAX_POINTS,
      // 포인트 하나가 채널 한 틱이라, 틱 간격이 곧 포인트당 채널 시간이다.
      tickTicks: SPIN_TICK_INTERVAL,
      tickDamage: SPIN_TICK_COEFFICIENT * attackPower,
      heal: SPIN_COMPLETION_HEAL,
      // 출혈 틱 피해 = 기본 + 포인트당 × 쓴 포인트. 툴팁이 "Bleed 10 +4 / Rage"로 읽는다.
      bleedDamage: bleedTickDamage(0, attackPower),
      bleedDamagePerPoint: bleedTickDamage(1, attackPower) - bleedTickDamage(0, attackPower),
      bleedIntervalTicks: BLEED_TICK_INTERVAL,
      bleedBaseTicks: BLEED_BASE_TICKS,
      bleedTicksPerPoint: BLEED_TICKS_PER_POINT,
    },
    marketPriceRage: {
      ...COOLDOWN_SKILLS.marketPriceRage,
      multiplier: MARKET_PRICE_RAGE_MULTIPLIER,
    },
    tilling: {
      ...COOLDOWN_SKILLS.tilling,
      multiplier: TILLING_MULTIPLIER,
      // 균열 = 쓴 자리를 가운데로 한 정사각형.
      size: RIFT_RADIUS * 2 + 1,
    },
  };
}

// 보스(Rootmaw)의 반지름. 중심에서 1칸까지가 몸이라 3×3칸이고, 그림(약 4칸)과 비슷한 크기다.
const BOSS_REACH = 1;

// 보스의 돌진(2026-12-02, 숫자는 잠정): 2초 예고하고 그 방향으로 달려 폭 3칸을 때린다. 예고는 10초마다 시작하고
// 첫 예고만 등장 6초 뒤다 — 등장하자마자 피해야 하면 마지막 팩에서 줄어든 체력으로 볼 틈이 없다. 예고 2초는 옆으로
// 2칸(0.8초)을 걸어 나갈 시간의 두 배 남짓이다. 피해 300은 최대 체력의 15%라 한 번 맞아도 죽지 않는다.
const CHARGE_FIRST_TICKS = secondsToTicks(6);
const CHARGE_INTERVAL_TICKS = secondsToTicks(10);
export const CHARGE_WINDUP_TICKS = secondsToTicks(2);
const CHARGE_LENGTH = 8;
const CHARGE_DAMAGE = 300;

// 보스의 두 번째 패턴 "뿌리 폭발"(Roots, 2026-12-06 J 결정, 숫자는 선데이의 잠정값). 5단부터 켜진다(bossMechanicsFor).
// 땅에 3×3 원 셋을 2초 예고하고 터진다 — 하나는 시전 순간 플레이어가 서 있던 칸, 나머지 둘은 그 근처 아무 칸이다.
// 한 번 터질 때 겹쳐도 피해는 한 번이다. 피하려면 예고가 끝나기 전에 원 밖으로 나가야 한다.
//
// 타이밍은 돌진(6초, 그 뒤 10초마다)과 예고가 겹치지 않게 어긋난다: 11초에 처음, 그 뒤 12초마다라서 예고 구간이
// 돌진 6~8, 16~18, 26~28초 / 뿌리 11~13, 23~25, 35~37초다. 한 번에 두 곳을 피해야 하는 순간은 만들지 않는다.
// 예고 2초는 돌진과 같다 — WoW 포럼에도 예고 원이 너무 빨라서 높은 단에서 죽음이 속출한다는 불만이 있다.
// 2초면 한 칸 0.4초로 5칸을 걸어 나갈 수 있어서 원(반경 1) 밖으로 나가기에 넉넉하다.
//
// 피해 200은 최대 체력의 10%다(돌진 300은 15%). 원이 셋이고 12초마다라 돌진보다 자주 오므로 한 방은 가볍게 잡았다.
const ROOTS_FIRST_TICKS = secondsToTicks(11);
const ROOTS_INTERVAL_TICKS = secondsToTicks(12);
export const ROOTS_WINDUP_TICKS = secondsToTicks(2);
const ROOTS_COUNT = 3;
export const ROOTS_RADIUS = 1;
const ROOTS_DAMAGE = 200;
// 플레이어 칸에서 나머지 원 중심까지의 최대 거리(칸). 가로 ±4, 세로 ±3 — 복도가 9칸 높이라 세로는 더 좁다.
const ROOTS_SPREAD_X = 4;
const ROOTS_SPREAD_Y = 3;
// 시드가 없으면(테스트) 나머지 원은 플레이어 좌우 3칸에 선다. 원끼리 겹치지 않고 플레이어 칸의 원과 붙는 거리다.
const ROOTS_FALLBACK_OFFSETS = [{ dx: 3, dy: 0 }, { dx: -3, dy: 0 }];

// 방향은 문자열로 들고, 움직일 때만 이 표에서 칸 차이를 찾는다. 상태에 객체를
// 넣으면 { dx: 1, dy: 0 } === { dx: 1, dy: 0 }이 false라 "오른쪽을 보고 있나"를
// ===로 물을 수 없다. y는 아래로 갈수록 커진다 — 화면 좌표와 같은 방향이다.
const DIRECTIONS = {
  up:    { dx:  0, dy: -1 },
  down:  { dx:  0, dy:  1 },
  left:  { dx: -1, dy:  0 },
  right: { dx:  1, dy:  0 },
};

// 한 팩 안의 대형. 팩 기준점에서의 칸 차이이고, 행 순서대로 앞에서부터 채운다.
// 팩은 최대 4마리라 네 자리면 된다. templates가 몬스터 id 순서로 오므로 스웜이
// 앞자리, 엘리트·원거리가 뒷자리에 선다 — 광역에 먼저 녹을 것이 앞에 선다.
const FORMATION = [
  { dx: 0, dy:  0 },
  { dx: 1, dy: -1 },
  { dx: 1, dy:  1 },
  { dx: 2, dy:  0 },
];


// 서버가 주는 초 단위 값(autoAttackSeconds 등)을 틱으로 바꾼다.
export function secondsToTicks(seconds) {
  return Math.round(seconds * TICKS_PER_SECOND);
}

// 단수가 하나 오를 때마다 몬스터 체력·피해가 복리로 는다(백로그 Dungeon loop and rewards). 1~4단은 8%씩,
// 5단부터는 12%씩이다(2차 밸런스, 2026-12-06 J 결정).
//
// 왜 꺾는가: 처음 8%(2026-08-26)는 10단이 1.08^9 ≈ 2.0배가 되어 +10 강화(플레이어 스탯 2배)와 천장을 맞춘 값이었다.
// 그런데 그러면 +10이 아니라 +0으로도 6단 근처까지 실력만으로 갈 수 있다 — J가 원하는 "1~4단은 강화 없이 실력으로,
// 5단부터는 강화가 있어야 클리어"가 안 된다. 5단부터 12%로 올리면 +0의 위험 지수(체력배율 × 피해배율 ÷ 플레이어
// 공격·유효체력)가 5단 약 2.0, 10단 약 6.2가 되고, 5칸 모두 +10이어도 10단은 1단 +0의 약 1.8배라 끝단은 강화에
// 실력까지 보태야 한다. 1~4단은 그대로라 저단 기록과 기존 테스트가 안 바뀐다. 5단이 분노 어픽스 구간의 시작이라
// 경계가 같다. WoW 쐐기도 구간마다 비율이 다르다(Blizzard 시즌 2 공지: 2~10단 7%, 11단부터 10%).
//
// 서버는 1단 값을 모두에게 똑같이 보내고 곱하는 것은 전투를 돌리는 여기다(templates.ts, 2026-09-30). 방어력은
// 곱하지 않는다 — 피해 감소율로 들어가서 체력 배율과 겹치면 더 가파르게 세진다(2026-09-15).
const TIER_GROWTH = 0.08;
const HARD_TIER_START = 5;
const HARD_TIER_GROWTH = 0.12;

export function tierScale(tier) {
  // 5단 이전 구간만 8%이고, 넘는 단수만 12%로 더 곱한다. 두 구간이 5단에서 끊기지 않고 이어진다.
  const easySteps = Math.min(tier, HARD_TIER_START - 1) - 1;
  const hardSteps = Math.max(tier - (HARD_TIER_START - 1), 0);
  return Math.pow(1 + TIER_GROWTH, easySteps) * Math.pow(1 + HARD_TIER_GROWTH, hardSteps);
}

// 분노(Raging) 어픽스: 일반 몹이 체력 30% 이하가 되면 죽을 때까지 플레이어에게 주는 피해가 2배다(백로그 Affixes,
// 2026-12-03). WoW 쐐기의 같은 이름 어픽스에서 가져왔다 — 위키 정의는 "보스가 아닌 적, 30%에서 피해 +100%"이고,
// 보스를 빼는 것도 WoW와 같다(J 결정, 2026-12-04). 경계는 "30% 남았을 때"라서 이하(≤)로 잰다.
const RAGING_THRESHOLD = 0.3;
const RAGING_MULTIPLIER = 2;

// 파열(Bursting) 어픽스: 일반 몹이 죽을 때마다 플레이어에게 4초짜리 도트가 한 중첩씩 쌓인다(백로그 Affixes, 2026-12-03).
// WoW 쐐기의 같은 이름 어픽스다. 피해는 고정값이 아니라 최대 체력의 몫이다 — 장비가 좋아져도 위협이 그대로 남고, WoW
// 옛 버전(틱마다 3.5%)과 Fellowship의 비슷한 저주(2%)도 최대 체력 기준이다(J 결정, 2026-12-04). 2%·1초·4초는 선데이
// 추천이다: 한 중첩이 8%라, 팩(최대 4마리)을 한꺼번에 잡으면 4초 동안 체력 32%가 빠진다.
const BURSTING_TICK_RATIO = 0.02;
const BURSTING_TICK_INTERVAL = secondsToTicks(1);
// 화면이 디버프 아이콘의 부채꼴(남은 몫)을 그리려고 읽는다. 쌓일 때마다 만료가 지금 + 이 길이로 다시 잡히므로 전체 길이는
// 언제나 이것이다.
export const BURSTING_DURATION = secondsToTicks(4);

// 단수에 붙는 어픽스 목록. 주마다 돌리지 않고 단수 구간에 고정한다 — 돌리면 같은 단수의 기록끼리 순위를 비교할 수
// 없다(J 결정, 2026-12-03). 시작 창도 이 함수로 이름을 띄운다.
export function affixesFor(tier) {
  if (tier >= 9) return ['raging', 'bursting'];
  return tier >= 5 ? ['raging'] : [];
}

// 이 단수의 보스가 쓰는 패턴. 어픽스처럼 구간에 고정이다 — 돌진은 언제나, 뿌리 폭발은 5단부터(분노 어픽스와 같은
// 경계라 "중단부터 한 겹 더"가 한 번에 느껴진다, J 결정 2026-12-06).
export function bossMechanicsFor(tier) {
  return tier >= 5 ? ['charge', 'roots'] : ['charge'];
}

// 체력이 hp로 바뀐 뒤 이 몬스터가 분노 상태인가. 한 번 분노하면 그대로다(몬스터는 회복하지 않지만, 깃발로 들고
// 있으니 "죽을 때까지"가 체력과 상관없이 지켜진다). 보스는 팩이 없는 유일한 몸이라 packNumber로 뺀다.
// 체력을 깎는 곳이 damageMonster와 bleedStep 둘이라 여기 모아 둔다.
function enragedAfter(state, monster, hp) {
  if (monster.enraged) return true;
  if (!state.affixes.includes('raging') || monster.packNumber === null) return false;
  return hp <= monster.maxHp * RAGING_THRESHOLD;
}


// 템플릿으로 몬스터 한 마리의 처음 값을 만든다. 자리와 id는 세우는 쪽이 붙인다.
//
// scale은 tierScale(tier)이다. 곱한 값은 반올림한다 — 체력과 피해는 정수로 다룬다. 기본값이 10 이상이면 반올림해도
// 이웃한 두 단수가 같은 값이 되지 않는다(백로그 Tier-1 numbers).
function createBody(template, scale) {
  const hp = Math.round(template.hp * scale);
  return {
    monsterTemplateId: template.monsterTemplateId,
    hp,
    // 처음 체력. 체력 막대가 템플릿의 hp를 최대로 쓰면 2단부터 막대가 100%를 넘는다.
    maxHp: hp,
    armor: template.armor,
    // 어그로가 붙었는가. 한 번 붙으면 풀리지 않는다(leash 없음, 2026-11-17).
    aggro: false,
    // 템플릿의 자동공격 값을 개체에 복사해 둔다(hp와 같은 방식). 간격은 초를 틱으로
    // 바꿔 든다. nextAttackTick 0은 "처음부터 칠 수 있다"는 뜻이라 사거리에 닿는
    // 즉시 첫 공격이 나간다(2026-11-17).
    attackDamage: Math.round(template.autoAttack * scale),
    attackTicks: secondsToTicks(template.autoAttackSeconds),
    nextAttackTick: 0,
    // 걸려 있는 출혈. 없으면 null, 있으면 { endTick, nextTickTick }: 만료 시각과 다음 틱 시각.
    bleed: null,
    // 분노 어픽스로 피해가 2배가 됐는가(enragedAfter). 화면은 이걸 보고 몸을 붉게 칠한다.
    enraged: false,
    // 연습장 허수아비(src/training.js)인가. 움직이지도 때리지도 않고 체력이 줄지 않는다. 허수아비에게만 붙이는
    // 칸이라 던전 몬스터의 모양은 그대로다.
    ...(template.dummy ? { dummy: true } : {}),
  };
}


// templates의 monsters·packs로 복도에 22마리를 세운 첫 상태를 만든다.
// useReducer의 세 번째 인자(init)로 넘긴다.
//
// tier는 이 런의 단수다. 체력과 피해는 세울 때 한 번 tierScale을 곱해 둔다 — 싸우는 도중에는 단수가 바뀌지 않는다.
// 기본값 1은 배율 1.0이라, 단수를 모르는 테스트는 템플릿 값 그대로 싸운다.
// gateOpen이 false면 입구 세 칸에서 기다리는 상태로 시작한다. 기본값이 열림인 것은, Try again은 기다림 없이
// 바로 시작하기 때문이다(J 결정, 2026-12-01).
// stats는 플레이어 능력치 { attackPower, maxHp, armor, crit }다(stats.js의 gearStats가 만든다). 런 동안 장비를 바꿀
// 수 없으므로 단수처럼 세울 때 한 번 받아 둔다. 넘기지 않으면 DEFAULT_STATS — 테스트용이다.
// seed는 치명타 난수의 시작점(32비트 정수)이다. 게임 화면은 런마다 새로 뽑아 넘긴다. 넘기지 않으면 null이고
// 치명타를 굴리지 않는다(rollCrit) — DEFAULT_STATS처럼 테스트용 기본값이다.
export function createInitialState(monsters, packs, gateOpen = true, tier = 1, stats = DEFAULT_STATS, seed = null) {
  const scale = tierScale(tier);
  const placed = [];

  // 팩마다 몇 번째 자리까지 찼는지. 같은 팩의 행이 둘 이상(스웜 행 + 엘리트 행)
  // 이어도 대형의 다음 자리부터 이어서 채우려는 것이다.
  const filled = {};

  for (const row of packs) {
    const template = monsters.find((m) => m.monsterTemplateId === row.monsterTemplateId);

    // 행 하나는 "이 몬스터가 몇 마리"라서 amount만큼 개체로 편다.
    for (let i = 0; i < row.amount; i++) {
      const slot = filled[row.packNumber] ?? 0;
      filled[row.packNumber] = slot + 1;

      placed.push({
        ...createBody(template, scale),
        // 개체 id. 같은 Field Rat 두 마리를 구분하는 번호라 배열 순서를 쓴다.
        id: placed.length,
        packNumber: row.packNumber,
        x: row.packNumber * PACK_SPACING + FORMATION[slot].dx,
        y: Math.floor(CORRIDOR_HEIGHT / 2) + FORMATION[slot].dy,
      });
    }
  }

  // 보스는 팩에 없다. 정의만 있고, 마지막 몬스터가 죽을 때 그 자리에 선다(settleKills).
  const bossTemplate = monsters.find((m) => m.isBoss);
  const boss = bossTemplate
    ? {
        ...createBody(bossTemplate, scale),
        id: placed.length,
        packNumber: null,
        reach: BOSS_REACH,
        // 돌진 피해는 템플릿에 없는 상수라 몸에 단수를 곱한 값을 따로 들려 둔다. 자동공격과 같은 몬스터 피해다.
        chargeDamage: Math.round(CHARGE_DAMAGE * scale),
        // 뿌리 폭발도 같은 이유로 단수를 곱한 값을 들고 있다. hasRoots는 이 단수에서 켜졌는가 — 등장할 때(spawnBoss)
        // 첫 시전 틱을 잡을지 정한다.
        rootsDamage: Math.round(ROOTS_DAMAGE * scale),
        hasRoots: bossMechanicsFor(tier).includes('roots'),
      }
    : null;

  return {
    tick: 0,
    // 아직 나오지 않은 보스의 몸(자리만 없다). 나온 뒤나 보스가 없는 던전이면 null이다.
    boss,
    gateOpen,
    // 플레이어 체력·공격력·방어력. player 객체는 위치 전용으로 두었다. 체력은 가득 찬 채로 시작한다.
    playerHp: stats.maxHp,
    playerMaxHp: stats.maxHp,
    playerAttackPower: stats.attackPower,
    playerArmor: stats.armor,
    // 치명타 수치(장비에서 온 원래 숫자). 방어력처럼 확률로 바꾸는 일은 쓸 때 한다(critChance).
    playerCrit: stats.crit,
    // 음식이 치명타 확률에 바로 더하는 몫(0~1). 안 먹었거나 다른 음식이면 0이다.
    playerCritBonus: stats.critBonus ?? 0,
    // 치명타 난수의 지금 위치. null이면 치명타를 굴리지 않는다(rollCrit).
    rngState: seed,
    // 이 런의 어픽스(affixesFor). 단수 자체는 들고 있지 않아서, 싸우는 도중 규칙이 볼 것은 이것뿐이다.
    affixes: affixesFor(tier),
    // 플레이어에게 걸린 파열. 없으면 null, 있으면 { stacks, endTick, nextTickTick }: 중첩 수, 만료 시각, 다음 틱 시각.
    // 출혈(bleed)과 같은 모양이다. 중첩마다 따로 들지 않고 하나로 묶는다 — 죽을 때마다 +1 하고 만료만 새로 잡는다(J 결정).
    bursting: null,
    // 체력이 0이 되면 true. 그 뒤로는 전투가 멈춘다(백로그: 죽으면 "try again"만).
    defeated: false,
    // 마지막 몬스터(보스가 있으면 보스)가 죽으면 true. defeated와 같이 그 뒤로는 전투가 멈추고, 화면은 이걸 보고 서버에
    // 클리어를 알린다. 몬스터가 0마리인 빈 복도로 시작해도 false다 — 이동 테스트가 빈 복도를 쓴다.
    cleared: false,
    // 자동공격 대상(몬스터 id). 없으면 null. 플레이어가 클릭으로 고르고, 대상이 죽으면 규칙이
    // 다음 대상을 고른다.
    targetId: null,
    // 플레이어의 다음 공격 시각. 0은 "처음부터 칠 수 있다"는 뜻이다.
    nextPlayerAttackTick: 0,
    // 분노(정수 단위, 0~50), GCD가 끝나는 틱(0 = 돌고 있지 않음), GCD 중에 기억해 둔 스킬(없으면 null).
    rage: 0,
    gcdReadyTick: 0,
    queuedSkill: null,
    // 돌고 있는 채널(Whirling Slash). 없으면 null, 있으면 { ticksLeft, nextTickTick, connected }:
    // 남은 틱 수, 다음 틱이 나가는 시각, 지금까지 한 틱이라도 맞혔는가(끝날 때의 회복 조건).
    channel: null,
    // 쿨기 둘. endTick = 효과가 끝나는 틱(지금 틱이 이보다 작으면 켜져 있다), readyTick = 다시 쓸 수 있는 틱
    // (0이라 처음부터 쓸 수 있다). GCD의 gcdReadyTick과 같은 방식이다. 균열 위치는 쓴 순간의 플레이어 칸이다.
    marketPriceRage: { endTick: 0, readyTick: 0 },
    tilling: { endTick: 0, readyTick: 0, x: 0, y: 0 },
    // 복도 왼쪽 끝, 세로 가운데에서 출발한다. 1번 팩(x = 10)까지 어그로 반경
    // 5칸을 빼면 다섯 칸을 걸어야 첫 싸움이 붙는다.
    player: { x: 0, y: Math.floor(CORRIDOR_HEIGHT / 2), facing: 'right' },
    monsters: placed,
    // 누르고 있는 방향들, 나중에 누른 것이 뒤. 맨 뒤로 걷고, 떼면 그 앞의 것으로 돌아간다.
    heldDirections: [],
    nextMoveTick: 0,
    // 이번 틱에 일어난 전투 사건(누가 누구를 무엇으로 맞혔나·죽었나). state는 "지금 모습"만 담아서
    // 화면이 이펙트를 고를 수 없기 때문에 따로 적는다(WoW 전투 로그와 같은 생각). 틱이 시작될 때만
    // 비운다 — 키 입력으로 나간 스킬 사건이 화면이 그리기 전에 지워지지 않게 하려는 것이다.
    events: [],
    // 다음 사건에 붙일 일련번호. 비워도 0으로 돌아가지 않아서, 화면은 "마지막으로 그린 번호"보다
    // 큰 사건만 그리면 같은 사건을 두 번 그리지 않는다.
    nextEventSeq: 0,
  };
}


// 사건 하나를 이번 틱 목록 끝에 붙이고 번호를 하나 올린다. 받은 배열을 고치지 않고 새로 만든다.
function record(state, event) {
  return {
    ...state,
    events: [...state.events, { seq: state.nextEventSeq, ...event }],
    nextEventSeq: state.nextEventSeq + 1,
  };
}


// 플레이어가 설 수 있는 칸인가. 막는 것은 복도의 끝과 닫힌 문뿐이다 — 몬스터는 막지 않는다(2026-11-30).
function canStand(state, x, y) {
  return isInsideCorridor(x, y) && (state.gateOpen || x < GATE_X);
}


// 복도 안의 칸인가.
function isInsideCorridor(x, y) {
  return x >= 0 && x < CORRIDOR_LENGTH && y >= 0 && y < CORRIDOR_HEIGHT;
}


// 눌린 방향이 있고 걸음 간격이 지났으면 한 걸음 간다. tick과 moveStart가 같이 쓴다.
// 현재 시각은 state.tick이다.
function stepIfReady(state) {
  const direction = state.heldDirections.at(-1)
  // 눌린 방향이 없거나, 지난 걸음에서 아직 MOVE_TICKS가 안 지났으면 그대로 둔다.
  if (!direction || state.tick < state.nextMoveTick) {
    return state
  }

  const { dx, dy } = DIRECTIONS[direction]
  const x = state.player.x + dx
  const y = state.player.y + dy

  // 막혀 있어도 몸은 그쪽으로 돌린다. 걸음은 쓰지 않았으므로 다음에 다시 시도한다.
  if (!canStand(state, x, y)) {
    return {
      ...state,
      player: { ...state.player, facing: direction },
    }
  }

  return {
    ...state,
    player: { x, y, facing: direction },
    nextMoveTick: state.tick + MOVE_TICKS,
  }
}


// 두 자리의 거리: 가로·세로 칸 차이 중 큰 쪽(정사각형 거리). 몸이 여러 칸인 몬스터(reach가 있는 보스)는 가장
// 가까운 가장자리까지 잰다. 몸 안에 들어가 있으면 0보다 작을 수도 있는데, 쓰는 곳이 모두 "이하인가"나 "더 가까운가"만
// 물어서 문제가 없다. WoW가 큰 몬스터의 근접 사거리를 몸집만큼 늘려 주는 것과 같은 생각이다.
export function distanceBetween(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) - (a.reach ?? 0) - (b.reach ?? 0);
}


// from에서 to를 볼 때의 방향. 칸 차이가 큰 축으로, 같으면 가로다.
function directionTo(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}


// 자리를 몸(reach)이 복도 안에 다 들어가는 곳으로 당긴다.
function clampInside({ x, y }, reach) {
  return {
    x: Math.min(Math.max(x, reach), CORRIDOR_LENGTH - 1 - reach),
    y: Math.min(Math.max(y, reach), CORRIDOR_HEIGHT - 1 - reach),
  };
}


// 플레이어가 반경 안에 든 몬스터의 팩 전체에 어그로를 붙인다.
//
// 팩 단위인 이유: 던전이 놓는 단위가 팩이고 플레이어가 끌고 오는 단위가 pull이라,
// 한 마리만 끌려오면 "한 팩 = 한 번의 싸움"이라는 숫자(5타겟 상한 계산)가 흐려진다.
function pullPacks(state) {
  const pulled = new Set(
    state.monsters
      .filter((m) => !m.aggro && distanceBetween(m, state.player) <= AGGRO_RADIUS)
      .map((m) => m.packNumber),
  );
  if (pulled.size === 0) return state;

  return {
    ...state,
    monsters: state.monsters.map((m) =>
      pulled.has(m.packNumber) ? { ...m, aggro: true } : m,
    ),
  };
}


// 어그로가 붙은 몬스터들이 플레이어 쪽으로 한 칸씩 다가간다.
//
// 복도에 벽이 없고 몬스터끼리도 막지 않아서(2026-11-30) 길찾기가 필요 없다. 먼 축(칸 차이가
// 큰 쪽, 같으면 가로)으로 한 칸 간다. 거리 2 이상일 때만 움직이므로 먼 축의 차이는 0이 아니고,
// 플레이어 쪽으로 가는 것이라 복도 밖으로 나갈 수도 없다.
//
// 겹침을 허용한 이유: 한 칸에 한 마리일 때는 앞줄 세 마리가 길을 막아서, 몇 팩을 몰아도 거리 1에는
// 세 마리만 붙었다. 그래서 회전베기가 늘 세 마리만 맞혔다. WoW에서 몬스터가 뭉치는 것과 같이 푼다.
function chaseStep(state) {
  const { player } = state;

  return {
    ...state,
    monsters: state.monsters.map((m) => {
      // 예고 중인 보스는 서 있는다. 쫓아오면 칠해 둔 칸과 실제로 맞는 칸이 어긋난다.
      if (!m.aggro || m.dummy || m.charge || distanceBetween(m, player) <= MELEE_RANGE) return m;

      const dx = player.x - m.x;
      const dy = player.y - m.y;
      return Math.abs(dx) >= Math.abs(dy)
        ? { ...m, x: m.x + Math.sign(dx) }
        : { ...m, y: m.y + Math.sign(dy) };
    }),
  };
}


// 플레이어 옆(거리 1)에 겹쳐 선 몬스터가 덜 붐비는 옆 칸으로 한 칸 비켜선다. 자유롭게 겹치기만 하면
// 움직인 뒤에 한 칸에 전부 뭉쳐서 몸이 안 보인다(2026-11-30).
//
// 두 마리 이상 적은 칸으로만 간다. 한 마리 차이에도 가면 옮긴 쪽이 다시 붐벼서 둘이 계속 자리를
// 바꾼다. 위아래가 다 되면 더 적은 칸으로, 같으면 위로 간다.
//
// 플레이어의 좌우(대각선 구석 포함)에 선 몬스터만, 위아래로만 비킨다. 사방으로 퍼지면 Brutal Swing(앞쪽
// 범위)이 일부만 맞힌다. 바로 위나 아래에 뭉친 몬스터는 거리 1인 위아래 칸이 없어서 저절로 그대로다 —
// 구석을 거쳐 좌우로 새게 하면 대상에 따라 한 마리만 맞았다(2026-11-30 시뮬레이션).
//
// id 순서로 하나씩 처리하고 앞 몬스터가 옮긴 자리를 뒤 몬스터가 본다. 그래야 여럿이 같은 빈 칸으로
// 한꺼번에 몰리지 않는다. 어그로는 묻지 않는다 — 거리 1이면 같은 틱에 이미 붙어 있다. 거리 1을 벗어나지 않으므로 공격 사거리와 회전베기에는 영향이 없다.
function spreadStep(state) {
  const { player } = state;
  let monsters = state.monsters;
  const crowd = (x, y) => monsters.filter((m) => m.x === x && m.y === y).length;

  for (const { id } of state.monsters) {
    const monster = monsters.find((m) => m.id === id);
    const { x, y } = monster;
    if (distanceBetween(monster, player) !== 1) continue;

    let best = null;
    for (const c of [{ x, y: y - 1 }, { x, y: y + 1 }]) {
      if (!isInsideCorridor(c.x, c.y) || distanceBetween(c, player) !== 1) continue;
      if (crowd(c.x, c.y) > crowd(x, y) - 2) continue;
      if (best === null || crowd(c.x, c.y) < crowd(best.x, best.y)) best = c;
    }
    if (best) monsters = monsters.map((m) => (m.id === id ? { ...m, ...best } : m));
  }

  return { ...state, monsters };
}


// 칸 (x, y)가 예고 중인 보스의 돌진 범위 안인가. 보스의 가운데 줄부터 앞 가장자리에서 여덟 칸까지, 폭은 몸과
// 같은 3칸이다. 등 뒤는 빠져서, 보스를 통과해 뒤로 가는 것도 피하는 길이 된다. 화면이 예고를 칠할 때도 이 함수를
// 써서, 칠한 칸과 실제로 맞는 칸이 어긋나지 않게 한다(inSwingArea와 같다).
export function inChargeLane(boss, x, y) {
  if (!boss.charge) return false;
  const fwd = DIRECTIONS[boss.charge.direction];
  const rx = x - boss.x;
  const ry = y - boss.y;
  const depth = rx * fwd.dx + ry * fwd.dy;
  const side = Math.abs(rx * fwd.dy - ry * fwd.dx);
  return depth >= 0 && depth <= boss.reach + CHARGE_LENGTH && side <= boss.reach;
}


// 보스의 돌진. 예고할 때가 되면 방향을 정해 서고, 예고가 끝난 틱에 범위를 한 번 때리면서 여덟 칸을 나아간다.
//
// 방향을 예고 시작에 고정하는 이유: 끝까지 따라 돌면 걸어서는 피할 수 없다. 피해는 이동과 한 틱에 끝난다 — 달리는
// 동안을 따로 재면 "지금 몸이 어디인가"가 상태에 하나 더 생기는데, 예고가 이미 피할 시간을 준다.
function chargeStep(state) {
  const boss = state.monsters.find((m) => m.nextChargeTick !== undefined);
  if (!boss) return state;

  if (!boss.charge) {
    if (state.tick < boss.nextChargeTick) return state;
    const charge = {
      direction: directionTo(boss, state.player),
      releaseTick: state.tick + CHARGE_WINDUP_TICKS,
    };
    return changeMonster(
      record(state, { type: 'cast', source: boss.id, ability: 'charge' }),
      boss.id,
      { charge, nextChargeTick: state.tick + CHARGE_INTERVAL_TICKS },
    );
  }

  if (state.tick < boss.charge.releaseTick) return state;

  const { dx, dy } = DIRECTIONS[boss.charge.direction];
  const end = clampInside(
    { x: boss.x + dx * CHARGE_LENGTH, y: boss.y + dy * CHARGE_LENGTH },
    boss.reach,
  );
  const moved = changeMonster(state, boss.id, { ...end, charge: null });
  if (!inChargeLane(boss, state.player.x, state.player.y)) return moved;
  return damagePlayer(moved, [{ source: boss.id, ability: 'charge', amount: boss.chargeDamage }]);
}


// 칸 (x, y)가 예고 중인 보스의 뿌리 원 안인가. 원 중심에서 가로·세로 1칸(3×3)이다. 화면도 이 함수로 예고를 칠한다.
export function inRoots(boss, x, y) {
  if (!boss.roots) return false;
  return boss.roots.spots.some((s) => Math.abs(x - s.x) <= ROOTS_RADIUS && Math.abs(y - s.y) <= ROOTS_RADIUS);
}


// 뿌리 원의 중심들을 정한다. 첫 원은 지금 플레이어 칸이고, 나머지는 플레이어 근처다. 중심은 복도 안으로 당긴다 —
// 복도 밖에 중심이 있으면 원이 반쯤 잘려서 예고가 거의 안 보인다. 시드가 있으면 난수를 꺼내 쓰고 난수 위치를 다음으로
// 넘긴다(치명타와 같은 상자라 같은 시드면 같은 수열이다).
function pickRootSpots(state) {
  const { x, y } = state.player;
  const spots = [{ x, y }];
  let next = state;

  for (let i = 1; i < ROOTS_COUNT; i++) {
    let dx;
    let dy;
    if (next.rngState === null) {
      ({ dx, dy } = ROOTS_FALLBACK_OFFSETS[(i - 1) % ROOTS_FALLBACK_OFFSETS.length]);
    } else {
      const first = nextRandom(next.rngState);
      const second = nextRandom(first.rngState);
      next = { ...next, rngState: second.rngState };
      dx = Math.floor(first.value * (ROOTS_SPREAD_X * 2 + 1)) - ROOTS_SPREAD_X;
      dy = Math.floor(second.value * (ROOTS_SPREAD_Y * 2 + 1)) - ROOTS_SPREAD_Y;
    }
    spots.push({
      x: Math.min(Math.max(x + dx, 0), CORRIDOR_LENGTH - 1),
      y: Math.min(Math.max(y + dy, 0), CORRIDOR_HEIGHT - 1),
    });
  }
  return { spots, state: next };
}


// 보스의 뿌리 폭발. 때가 되면 원을 정해 예고하고, 예고가 끝난 틱에 그 자리에 서 있는 플레이어를 한 번 때린다.
// 돌진처럼 원은 예고 시작에 고정된다 — 따라다니면 걸어서는 피할 수 없다.
function rootsStep(state) {
  const boss = state.monsters.find((m) => m.nextRootsTick !== undefined);
  if (!boss) return state;

  if (!boss.roots) {
    if (state.tick < boss.nextRootsTick) return state;
    const { spots, state: picked } = pickRootSpots(state);
    return changeMonster(
      record(picked, { type: 'cast', source: boss.id, ability: 'roots' }),
      boss.id,
      { roots: { releaseTick: state.tick + ROOTS_WINDUP_TICKS, spots }, nextRootsTick: state.tick + ROOTS_INTERVAL_TICKS },
    );
  }

  if (state.tick < boss.roots.releaseTick) return state;

  const released = changeMonster(state, boss.id, { roots: null });
  if (!inRoots(boss, state.player.x, state.player.y)) return released;
  return damagePlayer(released, [{ source: boss.id, ability: 'roots', amount: boss.rootsDamage }]);
}


// 몬스터 하나의 값만 바꾼 상태.
function changeMonster(state, id, changes) {
  return { ...state, monsters: state.monsters.map((m) => (m.id === id ? { ...m, ...changes } : m)) };
}


// 플레이어가 맞는다. 체력은 합쳐서 한 번에 깎고 0 아래로 내려가지 않지만, 사건은 누가 무엇으로 때렸는지 보이게
// 하나씩 남긴다.
//
// 방어력은 몬스터가 맞을 때와 같은 식이다: armor / (armor + ARMOR_K)만큼 줄인다(2026-12-03). 몬스터가 플레이어를
// 때리는 길은 전부 여기로 모이므로 자동공격·돌진·장판·일제 사격이 모두 줄어든다. WoW는 방어도가 물리 피해만
// 줄이지만, 여기는 피해에 물리·마법 구분이 없어서 나눌 기준이 없다. 반올림은 맞을 때마다 한다 — 사건에 적는
// amount가 실제로 깎인 체력이어야 해서다.
//
// 분노한 몬스터의 2배도 여기서 곱한다. 방어력과 같은 이유다 — 몬스터 피해가 모두 지나가는 한 곳이라, 나중에 몹이
// 새 공격을 얻어도 따로 챙길 필요가 없다. 반올림은 방어력과 같이 마지막에 한 번만 한다.
function damagePlayer(state, hits) {
  const kept = 1 - state.playerArmor / (state.playerArmor + ARMOR_K);
  const taken = hits.map((hit) => {
    const source = state.monsters.find((m) => m.id === hit.source);
    const raging = source?.enraged ? RAGING_MULTIPLIER : 1;
    return { ...hit, amount: Math.round(hit.amount * raging * kept) };
  });
  const playerHp = Math.max(0, state.playerHp - taken.reduce((sum, hit) => sum + hit.amount, 0));

  let next = state;
  for (const hit of taken) next = record(next, { type: 'damage', target: 'player', ...hit });
  if (playerHp === 0) next = record(next, { type: 'death', target: 'player' });

  return { ...next, playerHp, defeated: playerHp === 0 };
}


// 사거리 안에 있고 공격 시각이 된 몬스터가 플레이어를 때린다. 돌진으로 이미 죽었으면 더 때리지 않는다.
//
// 스윙 타이머(nextAttackTick)는 사거리와 상관없이 흐른다: 사거리 밖에 있으면 그냥
// 못 칠 뿐이고, 방금 친 몬스터가 쫓아와 다시 붙어도 간격이 지나기 전에는 못 친다.
// 한 틱에 여러 마리가 칠 수 있다.
//
// 어그로를 따로 묻지 않는다 — 사거리 1 안의 몬스터는 어그로 반경 5 안에 있고, 같은 틱에
// 공격 직전에 어그로가 붙으므로 사거리 안이면 이미 어그로가 붙어 있다.
function attackStep(state) {
  if (state.defeated) return state;

  const swinging = state.monsters.filter(
    (m) =>
      !m.dummy && !m.charge && distanceBetween(m, state.player) <= MELEE_RANGE && state.tick >= m.nextAttackTick,
  );
  if (swinging.length === 0) return state;

  const swingingIds = new Set(swinging.map((m) => m.id));
  const hit = damagePlayer(
    state,
    swinging.map((m) => ({ source: m.id, ability: 'autoAttack', amount: m.attackDamage })),
  );

  return {
    ...hit,
    monsters: state.monsters.map((m) =>
      swingingIds.has(m.id) ? { ...m, nextAttackTick: state.tick + m.attackTicks } : m,
    ),
  };
}


// 어그로가 붙은 몬스터 중 플레이어에게 가장 가까운 것의 id. 없으면 null.
// 거리가 같으면 id가 낮은 쪽이다 — 같은 입력이 언제나 같은 대상을 고르게 하려는 것이다.
// 어그로 없는 몬스터는 고르지 않는다. 아직 잠든 팩을 자동으로 깨우면 안 되기 때문이다.
function nearestAggroedId(monsters, player) {
  let best = null;
  for (const m of monsters) {
    if (!m.aggro) continue;
    const closer = best === null || distanceBetween(m, player) < distanceBetween(best, player);
    const tiedButEarlier =
      best !== null && distanceBetween(m, player) === distanceBetween(best, player) && m.id < best.id;
    if (closer || tiedButEarlier) best = m;
  }
  return best === null ? null : best.id;
}


// Tab: 대상을 다음 몬스터로 넘긴다. 대상이 없으면 플레이어에게 가장 가까운 몬스터를 고르고, 있으면
// 가까운 순서로 그다음 몬스터를, 마지막이면 다시 가장 가까운 몬스터를 고른다. 거리가 같으면 id가
// 낮은 쪽이 먼저다(배열이 id 순이고 sort가 동률의 순서를 바꾸지 않는다).
//
// 화면에 보이는 반폭(TAB_RANGE) 안만 돈다. 어그로는 보지 않는다 — WoW처럼 아직 안 싸우는 팩도
// 고를 수 있고, 고르기만 해서는 깨우지 않는다. 안에 아무도 없으면 대상을 그대로 둔다.
function cycleTarget(state) {
  const near = state.monsters.filter((m) => distanceBetween(m, state.player) <= TAB_RANGE);
  if (near.length === 0) return state;

  near.sort((a, b) => distanceBetween(a, state.player) - distanceBetween(b, state.player));
  // 지금 대상이 목록에 없으면 findIndex가 -1이라 0번(가장 가까운 몬스터)이 된다.
  const current = near.findIndex((m) => m.id === state.targetId);
  return { ...state, targetId: near[(current + 1) % near.length].id };
}


// 대상에게 피해를 준다(자동공격과 스킬이 같이 쓴다). 방어력만큼 줄이고 정수로 반올림한다 —
// 백로그: 피해는 십 단위라 소수가 남으면 안 된다. hp가 0 이하면 몬스터를 지우고, 어그로 붙은
// 가장 가까운 몬스터를 새 대상으로 잡는다(없으면 대상 없음).
function hitTarget(state, target, rawDamage, ability) {
  return retargetIfLost(damageMonster(state, target, rawDamage, ability));
}

// 몬스터 하나에게 피해를 준다: 방어력만큼 줄여 반올림하고, hp가 0 이하면 지운다. 대상은 건드리지
// 않는다 — 여러 명을 맞히는 스킬은 다 맞힌 뒤에 한 번만 대상을 정리한다(retargetIfLost).
// ability는 사건에 적을 이름이다('autoAttack' 또는 SKILLS의 키). 사건의 amount는 방어력을 뺀 값이고,
// 남은 hp를 넘는 초과 피해는 따로 적지 않는다 — 읽을 곳이 없다.
function damageMonster(state, monster, rawDamage, ability) {
  // 치명타는 맞힐 때마다 따로 굴린다 — 광역 스킬이 다섯 명을 맞히면 다섯 번이다(WoW도 대상마다 굴린다).
  const rolled = rollCrit(state);
  const critMultiplier = rolled.crit ? CRIT_MULTIPLIER : 1;

  // 쿨기 배율·치명타·방어력을 같이 곱하고 반올림은 마지막에 한 번만 한다. 중간에 반올림하면 오차가 두 번 쌓인다.
  const damage = Math.round(
    rawDamage * damageMultiplier(state, monster) * critMultiplier * (1 - monster.armor / (monster.armor + ARMOR_K)),
  );
  // 허수아비는 맞은 만큼 사건(숫자·미터)은 남기고 체력은 그대로 둔다.
  const hp = monster.dummy ? monster.hp : monster.hp - damage;

  // 사건의 crit은 화면이 숫자를 크게 그릴지 보는 칸이다. 플레이어 피해에만 있다 — 몬스터는 치명타가 없다(J 결정).
  const hit = record(rolled.state, {
    type: 'damage', source: 'player', target: monster.id, ability, amount: damage, crit: rolled.crit,
  });
  if (hp > 0) {
    const enraged = enragedAfter(state, monster, hp);
    // 분노가 켜지는 순간에만 사건을 남긴다. 화면은 이걸 보고 느낌표를 띄우고 소리를 낸다 — 깃발만 보면 화면이 지난
    // 값을 기억해 비교해야 한다. 한 방에 30%를 넘어 죽으면 이 길로 오지 않아 사건이 없다.
    const marked = enraged && !monster.enraged ? record(hit, { type: 'enrage', target: monster.id }) : hit;
    return { ...marked, monsters: state.monsters.map((m) => (m.id === monster.id ? { ...m, hp, enraged } : m)) };
  }
  return settleKills(
    {
      ...addBurstStack(record(hit, { type: 'death', target: monster.id }), monster),
      monsters: state.monsters.filter((m) => m.id !== monster.id),
    },
    monster,
  );
}

// 몬스터 하나가 죽었을 때 파열 중첩을 하나 쌓는다. 파열이 없는 판이거나 보스면 그대로다 — 보스를 빼는 것은 WoW와
// 같고, 어차피 보스가 죽으면 클리어라 쌓여도 틱이 나가지 않는다. 몬스터가 죽는 곳이 damageMonster와 bleedStep 둘이라
// 여기 모아 둔다(settleKills와 같은 이유).
//
// 새로 쌓을 때는 만료만 지금 + 4초로 다시 잡고 다음 틱 시각은 그대로 둔다. 출혈 갱신과 같은 규칙이다 — 틱 타이머를
// 다시 시작하면 틱 직전에 죽인 몹이 틱 하나를 미뤄 버린다.
function addBurstStack(state, monster) {
  if (!state.affixes.includes('bursting') || monster.packNumber === null) return state;
  const endTick = state.tick + BURSTING_DURATION;
  const bursting = state.bursting
    ? { stacks: state.bursting.stacks + 1, endTick, nextTickTick: state.bursting.nextTickTick }
    : { stacks: 1, endTick, nextTickTick: state.tick + BURSTING_TICK_INTERVAL };
  // 중첩이 쌓였다는 사건. 화면은 source(죽은 몬스터)에서 주인공에게 구슬을 날린다. 보스·어픽스 판단이 여기 있어서
  // 화면이 규칙을 다시 알 필요가 없다.
  return record({ ...state, bursting }, { type: 'burst', source: monster.id, target: 'player' });
}

// 몬스터를 지운 뒤의 판정. 남은 몬스터가 있으면 그대로, 없으면 spot(마지막에 죽은 자리)에 보스를 세우고, 세울
// 보스도 없으면 클리어다. 몬스터를 지우는 곳이 damageMonster와 bleedStep 둘이라 여기 모아 둔다. 키 입력으로
// 죽여도 틱을 기다리지 않고 바로 정해진다.
function settleKills(state, spot) {
  if (state.monsters.length > 0) return state;
  if (state.boss) return spawnBoss(state, spot);
  return { ...state, cleared: true };
}

// 기다리던 보스를 spot에 세운다. 벽에 걸리면 안쪽으로 당긴다. 어그로가 붙은 채로 나와서 그 틱부터 휴식 회복이
// 멈추고, 첫 평타는 한 간격 뒤다 — 화면에 나타난 순간에 맞으면 막을 방법이 없다.
function spawnBoss(state, spot) {
  return {
    ...state,
    boss: null,
    monsters: [{
      ...state.boss,
      ...clampInside(spot, state.boss.reach),
      aggro: true,
      nextAttackTick: state.tick + state.boss.attackTicks,
      // 예고 중이면 { direction, releaseTick }: 고정된 방향과 돌진이 나가는 틱. 아니면 null.
      charge: null,
      nextChargeTick: state.tick + CHARGE_FIRST_TICKS,
      // 뿌리 폭발 예고 중이면 { releaseTick, spots }: 터지는 틱과 원 중심들. 아니면 null. 꺼진 단수에서는 nextRootsTick
      // 자체가 없어서 rootsStep이 보스를 찾지 못하고 지나간다.
      roots: null,
      ...(state.boss.hasRoots ? { nextRootsTick: state.tick + ROOTS_FIRST_TICKS } : {}),
    }],
  };
}

// 지금 이 몬스터에게 들어가는 플레이어 피해 배율. 켜진 쿨기마다 곱한다(둘 다면 1.2 × 1.1 = 1.32).
// 더하지 않고 곱하는 이유: 출처가 다른 배율이라 "같은 종류끼리는 더한다" 같은 묶음 규칙이 필요 없다.
function damageMultiplier(state, monster) {
  let multiplier = 1;
  if (state.tick < state.marketPriceRage.endTick) multiplier *= MARKET_PRICE_RAGE_MULTIPLIER;
  if (inRift(state, monster)) multiplier *= TILLING_MULTIPLIER;
  return multiplier;
}

// spot(칸이나 몬스터)이 지금 켜진 균열 안인가. 균열이 꺼져 있으면 언제나 false다. 화면도 이걸로 균열 칸을 칠한다.
// 몸이 여러 칸인 보스는 한 칸만 걸쳐도 안이다(distanceBetween이 가장자리까지 잰다).
export function inRift(state, spot) {
  return state.tick < state.tilling.endTick && distanceBetween(spot, state.tilling) <= RIFT_RADIUS;
}


// 대상이 죽어서 사라졌으면 어그로 붙은 가장 가까운 몬스터를 새 대상으로 잡는다(없으면 대상 없음).
// 대상이 원래 없었거나 살아 있으면 그대로 둔다: 대상 없이 휘두른 스킬이 누군가를 죽여도 선택이
// 생기지는 않는다.
function retargetIfLost(state) {
  if (state.targetId === null || state.monsters.some((m) => m.id === state.targetId)) return state;
  return { ...state, targetId: nearestAggroedId(state.monsters, state.player) };
}


// 플레이어의 자동공격: 대상이 사거리 1칸 안이고 공격 시각이 되면 한 대 때린다.
//
// 타이머(nextPlayerAttackTick)는 몬스터와 같이 사거리와 상관없이 흐른다. 대상이 없거나
// 사거리 밖이면 칠 수 없을 뿐이고, 사거리에 들어오면 이어서 친다. GCD와는 상관이 없다 —
// 자동공격은 버튼도 GCD도 쓰지 않고 "그냥 돈다"(spec-note). 몬스터 공격이 먼저 처리된 뒤에
// 오므로(advanceCombat), 이번 틱에 몬스터에게 죽은 플레이어는 치지 못한다.
function playerAttackStep(state) {
  if (state.defeated) return state;

  const target = state.monsters.find((m) => m.id === state.targetId);
  if (!target) return state;
  if (distanceBetween(target, state.player) > MELEE_RANGE) return state;
  if (state.tick < state.nextPlayerAttackTick) return state;

  return {
    ...hitTarget(state, target, state.playerAttackPower * AUTO_ATTACK_COEFFICIENT, 'autoAttack'),
    nextPlayerAttackTick: state.tick + PLAYER_ATTACK_TICKS,
  };
}


// 스킬을 쓴다. 대상이 있고 사거리 1칸 안일 때만 나가고, 못 나가면 상태를 그대로 돌려준다 —
// 피해도 분노도 GCD도 쓰지 않는다. 나가면 피해를 주고, 분노를 쌓거나(빌더, 최대 5c) 쓰고
// (스펜더), GCD를 시작한다. 스펜더는 1c도 없으면 못 쓴다. 0.5c가 남아 있어도 정수 포인트만
// 쓰고 나머지는 남긴다(백로그: 남은 반 포인트는 다음 빌더가 채운다).
function castSkill(state, skillId) {
  const skill = SKILLS[skillId];
  if (!skill) return state;
  if (skill.area) return castAreaSkill(state, skill, skillId);
  if (skill.channel) return castChannelSkill(state, skillId);

  const target = state.monsters.find((m) => m.id === state.targetId);
  if (!target) return state;
  if (distanceBetween(target, state.player) > MELEE_RANGE) return state;

  const points = Math.floor(state.rage / RAGE_PER_POINT);
  if (skill.spender && points < 1) return state;

  const rawDamage = skill.spender
    ? spenderDamage(points, state.playerAttackPower)
    : skill.coefficient * state.playerAttackPower;
  const rage = skill.spender
    ? state.rage - points * RAGE_PER_POINT
    : Math.min(RAGE_MAX, state.rage + skill.rageGain);

  // 나가는 것이 확정된 뒤에만 cast를 적는다. 못 나간 스킬은 위에서 상태를 그대로 돌려줘서 사건이 없다.
  const cast = record(state, { type: 'cast', source: 'player', ability: skillId });

  return {
    ...hitTarget(cast, target, rawDamage, skillId),
    rage,
    gcdReadyTick: state.tick + GCD_TICKS,
  };
}


// 칸 (x, y)가 플레이어의 Brutal Swing 범위(내 줄 3칸 + 앞 1줄 3칸) 안인가. 내 칸이 들어가는
// 이유: 플레이어가 몬스터를 통과해 걸을 수 있어서, 빼면 몸이 겹친 적만 안 맞는다. 내 줄은 depth가 0이다. 앞 방향 벡터(fwd)로 "앞으로
// 몇 칸"(depth)과 "옆으로 몇 칸"(side)을 구한다: 방향이 위·아래·좌·우 어느 쪽이든 같은 식이다.
// 화면이 범위를 칠할 때도 이 함수를 써서, 그려진 칸과 실제로 맞는 칸이 어긋나지 않게 한다.
export function inSwingArea(player, x, y) {
  const fwd = DIRECTIONS[player.facing];
  const rx = x - player.x;
  const ry = y - player.y;
  const depth = rx * fwd.dx + ry * fwd.dy;
  const side = Math.abs(rx * fwd.dy - ry * fwd.dx);
  return depth >= 0 && depth <= SWING_ROWS && side <= SWING_HALF_WIDTH;
}


// Brutal Swing을 쓸 때 플레이어가 돌아볼 방향. 통과해 걸으면 방향키가 "제자리에서 돌기"로 쓰일 수
// 없어서(눌린 방향으로 걸어 버린다), 스킬이 대상 쪽으로 돌려 준다.
//
// 대상이 이미 범위 안이면(내 칸 포함) 돌지 않는다 — 일부러 맞춘 방향을 스킬이 바꾸지 않게 하려는
// 것이다. 아니면 칸 차이가 큰 축으로, 같으면 가로로 돈다.
function facingToward(player, target) {
  return swingReaches(player, target) ? player.facing : directionTo(player, target);
}


// 몬스터의 몸이 한 칸이라도 Brutal Swing 범위에 걸리는가.
function swingReaches(player, monster) {
  const reach = monster.reach ?? 0;
  for (let y = monster.y - reach; y <= monster.y + reach; y++) {
    for (let x = monster.x - reach; x <= monster.x + reach; x++) {
      if (inSwingArea(player, x, y)) return true;
    }
  }
  return false;
}


// 범위 안에 있는 몬스터 중 맞힐 최대 5명. 5명을 넘으면 선택한
// 대상을 먼저(범위 안일 때), 다음은 플레이어에게 가까운 순이다. 거리가 같으면 id가 낮은 쪽이 먼저인데,
// 몬스터 배열이 항상 id 순이고 sort가 동률의 순서를 바꾸지 않아서 따로 id를 비교할 필요가 없다.
function swingTargets(state) {
  const inArea = state.monsters.filter((m) => swingReaches(state.player, m));

  const isTarget = (m) => (m.id === state.targetId ? 0 : 1);
  inArea.sort(
    (a, b) =>
      isTarget(a) - isTarget(b) ||
      distanceBetween(a, state.player) - distanceBetween(b, state.player),
  );
  return inArea.slice(0, SWING_MAX_TARGETS);
}


// 광역 스킬을 쓴다. 대상 선택도 사거리 검사도 없다(범위가 곧 사거리): 아무도 못 맞혀도 발동하고
// GCD를 쓴다(헛스윙). 맞힌 한 명마다 분노를 쌓는다. 죽인 몬스터도 맞힌 수에 센다.
// 헛스윙도 cast는 남긴다 — 아무도 안 맞아도 휘두르는 이펙트는 그려야 하기 때문이다(WoW의 SPELL_CAST_SUCCESS).
//
// 맞힐 대상을 고르기 전에 선택한 대상 쪽으로 돈다. 대상이 없으면 보던 방향 그대로다.
function castAreaSkill(state, skill, skillId) {
  const target = state.monsters.find((m) => m.id === state.targetId);
  const turned = target
    ? { ...state, player: { ...state.player, facing: facingToward(state.player, target) } }
    : state;
  const hit = swingTargets(turned);

  let next = record(turned, { type: 'cast', source: 'player', ability: skillId });
  for (const monster of hit) next = damageMonster(next, monster, skill.coefficient * state.playerAttackPower, skillId);

  return {
    ...retargetIfLost(next),
    rage: Math.min(RAGE_MAX, state.rage + hit.length * skill.rageGain),
    gcdReadyTick: state.tick + GCD_TICKS,
  };
}


// 채널 스킬을 쓴다. 대상도 사거리 검사도 없다(범위가 곧 사거리): 범위가 비어도 시작한다. 가진
// 정수 포인트를 전부 쓰고(1c 미만이면 못 쓴다), GCD는 채널이 끝날 때까지 잡힌다 — 1c는 0.7초지만
// GCD가 1초라서 1초다. 채널 중에 다른 스킬을 못 누르는 것도 이 GCD에서 따라 나오고, 끝나기 3틱
// 안에 누른 입력은 기억했다가 마지막 틱 뒤에 나간다.
function castChannelSkill(state, skillId) {
  const points = Math.floor(state.rage / RAGE_PER_POINT);
  if (points < 1) return state;

  return {
    ...record(state, { type: 'cast', source: 'player', ability: skillId }),
    monsters: applyBleed(state, points),
    rage: state.rage - points * RAGE_PER_POINT,
    channel: {
      ticksLeft: points,
      nextTickTick: state.tick + SPIN_TICK_INTERVAL,
      connected: false,
    },
    gcdReadyTick: state.tick + Math.max(GCD_TICKS, points * SPIN_TICK_INTERVAL),
  };
}


// 사거리 1칸 안의 모든 몬스터에게 출혈을 걸거나 갱신한 몬스터 목록을 돌려준다(아무도 없으면 그대로).
// 대상 선택은 필요 없다 — 범위 판정이 채널 틱(channelStep)과 같아서 "누른 순간 맞을 자리의 적 전원"이다.
// 사거리는 거는 순간에만 본다. 이미 걸려 있으면 pandemic: 남은 시간을 새 지속시간의 30%까지 이어 붙이고,
// 다음 틱 시각은 건드리지 않아서 갱신해도 틱을 잃거나 덤으로 얻지 않는다. 포인트는 새 값으로 바뀐다 —
// 1c로 갱신하면 5c 출혈이 약해지지만 시간은 이어 붙으므로, 약한 갱신을 피하는 것은 플레이어의 몫이다.
function applyBleed(state, points) {
  const duration = BLEED_BASE_TICKS + points * BLEED_TICKS_PER_POINT;

  return state.monsters.map((m) => {
    if (distanceBetween(m, state.player) > MELEE_RANGE) return m;

    const bleed = m.bleed
      ? {
          endTick:
            state.tick +
            duration +
            Math.min(m.bleed.endTick - state.tick, Math.round(duration * BLEED_CARRY_RATIO)),
          nextTickTick: m.bleed.nextTickTick,
          points,
        }
      : { endTick: state.tick + duration, nextTickTick: state.tick + BLEED_TICK_INTERVAL, points };
    return { ...m, bleed };
  });
}


// 출혈의 틱: 틱 시각이 되면 방어력과 상관없이 bleedTickDamage만큼 준다. 만료 시각이 되면(마지막 틱이 만료 시각과 같은
// 틱에 나가고 그 뒤에) 출혈이 사라진다. 그래서 갱신으로 만료가 틱 사이에 걸려도 만료 뒤의 틱은 나가지
// 않는다 — 부분 틱은 없다(정수 틱 규칙, 따로 검사하는 줄은 필요 없다). 출혈로
// 죽은 몬스터는 지우고, 대상이었다면 다음 대상을 고른다. 사거리는 보지 않는다 — 한 번 걸리면 멀어져도 돈다.
function bleedStep(state) {
  if (state.defeated || !state.monsters.some((m) => m.bleed)) return state;

  // 출혈은 방어력을 무시해서 damageMonster를 쓰지 않는다. 그래서 사건도 여기서 직접 적는다.
  let next = state;
  const monsters = [];
  let lastDead = null;
  for (const m of state.monsters) {
    if (!m.bleed) {
      monsters.push(m);
      continue;
    }

    const { endTick, nextTickTick, points } = m.bleed;
    const ticks = state.tick >= nextTickTick;
    let hp = m.hp;
    if (ticks) {
      // 출혈도 틱마다 치명타를 굴린다(J 결정 — WoW는 4.0.1부터 모든 도트가 치명타가 난다). 틱이 나가지 않는 틱에는
      // 굴리지 않는다: 굴리면 난수만 앞으로 가고 결과에는 아무 일이 없다.
      const rolled = rollCrit(next);
      // 쿨기 배율은 거는 순간이 아니라 틱이 나가는 순간에 본다(현행 WoW처럼 스냅샷 없음). 출혈마다 배율을
      // 저장할 필요가 없고, 버프가 꺼지면 이미 걸린 출혈도 바로 약해진다.
      const amount = Math.round(
        bleedTickDamage(points, state.playerAttackPower) * damageMultiplier(state, m)
          * (rolled.crit ? CRIT_MULTIPLIER : 1),
      );
      hp = m.dummy ? m.hp : m.hp - amount;
      next = record(rolled.state, {
        type: 'damage', source: 'player', target: m.id, ability: 'bleed', amount, crit: rolled.crit,
      });
    }
    if (hp <= 0) {
      next = addBurstStack(record(next, { type: 'death', target: m.id }), m);
      lastDead = m;
      continue;
    }

    const bleed =
      state.tick >= endTick
        ? null
        : { endTick, nextTickTick: ticks ? nextTickTick + BLEED_TICK_INTERVAL : nextTickTick, points };
    // 출혈 틱으로 30%를 넘어도 damageMonster와 같은 사건을 남긴다.
    const enraged = enragedAfter(state, m, hp);
    if (enraged && !m.enraged) next = record(next, { type: 'enrage', target: m.id });
    monsters.push({ ...m, hp, bleed, enraged });
  }

  // 출혈로 죽은 것도 damageMonster와 같은 판정을 거친다.
  const bled = { ...next, monsters };
  return retargetIfLost(lastDead ? settleKills(bled, lastDead) : bled);
}


// 파열의 틱: 틱 시각이 되면 최대 체력 × 2% × 중첩 수를 한 번에 준다. 방어력은 보지 않는다 — 최대 체력의 몫인 피해에
// 방어력까지 곱하면 장비가 위협을 다시 줄여 버리고, 도트가 방어력을 무시하는 것은 출혈과도 같다(J 결정, 2026-12-04).
// 그래서 damagePlayer를 거치지 않고 사건도 여기서 직접 적는다. 분노 2배도 받지 않는다(때린 몬스터가 없다).
// 만료는 출혈과 같다: 만료 시각과 같은 틱에 마지막 틱이 나가고 그 뒤에 사라진다. 1초 뒤 첫 틱, 4초에 만료라 4틱이다.
function burstingStep(state) {
  const bursting = state.bursting;
  if (state.defeated || !bursting) return state;

  const ticks = state.tick >= bursting.nextTickTick;
  let next = state;
  if (ticks) {
    const amount = Math.round(state.playerMaxHp * BURSTING_TICK_RATIO * bursting.stacks);
    const playerHp = Math.max(0, state.playerHp - amount);
    next = record(state, { type: 'damage', source: 'bursting', target: 'player', ability: 'bursting', amount });
    if (playerHp === 0) next = record(next, { type: 'death', target: 'player' });
    next = { ...next, playerHp, defeated: playerHp === 0 };
  }

  return {
    ...next,
    bursting:
      state.tick >= bursting.endTick
        ? null
        : { ...bursting, nextTickTick: ticks ? bursting.nextTickTick + BURSTING_TICK_INTERVAL : bursting.nextTickTick },
  };
}


// 채널의 틱: 틱 시각이 되면 그 순간 사거리 1칸 안에 있는 모든 적을 때린다(상한 없음). 범위는 틱마다
// 새로 확인해서, 걸어 나가면 그 틱은 헛되고 돌아오면 이어진다. 마지막 틱 뒤에 한 틱이라도 맞혔으면
// 체력을 회복하고(최대 체력까지) 채널이 끝난다. 이동과 자동공격은 막지 않는다. 몬스터 공격이 먼저
// 처리되므로 이번 틱에 죽은 플레이어는 돌지 못한다.
function channelStep(state) {
  const channel = state.channel;
  if (state.defeated || !channel || state.tick < channel.nextTickTick) return state;

  const inRange = state.monsters.filter((m) => distanceBetween(m, state.player) <= MELEE_RANGE);
  let next = state;
  for (const monster of inRange) next = damageMonster(next, monster, SPIN_TICK_COEFFICIENT * state.playerAttackPower, 'whirlingSlash');
  next = retargetIfLost(next);

  const connected = channel.connected || inRange.length > 0;
  if (channel.ticksLeft > 1) {
    return {
      ...next,
      channel: {
        ticksLeft: channel.ticksLeft - 1,
        nextTickTick: channel.nextTickTick + SPIN_TICK_INTERVAL,
        connected,
      },
    };
  }

  // 회복 사건은 실제로 오른 양을 적고, 0이면(못 맞혔거나 체력이 꽉 참) 적지 않는다 — 화면에 "+0"을
  // 띄울 이유가 없다.
  const playerHp = connected
    ? Math.min(state.playerMaxHp, state.playerHp + SPIN_COMPLETION_HEAL)
    : state.playerHp;
  const healed = playerHp - state.playerHp;
  const done = { ...next, channel: null, playerHp };
  if (healed === 0) return done;
  return record(done, {
    type: 'heal', source: 'player', target: 'player', ability: 'whirlingSlash', amount: healed,
  });
}


// 쿨기를 켠다. 쿨 중이면 상태를 그대로 돌려준다(아무 일도 없음). GCD·채널·대상·사거리와 상관없이 켜지고
// GCD도 시작하지 않는다. 지속이 쿨보다 짧아서(15초 < 30초·60초) 켜진 채 다시 켜는 경우는 없다.
function castCooldown(state, skillId) {
  if (state.tick < state[skillId].readyTick) return state;

  const { durationTicks, cooldownTicks } = COOLDOWN_SKILLS[skillId];
  const timing = { endTick: state.tick + durationTicks, readyTick: state.tick + cooldownTicks };
  // 균열만 위치가 있다: 쓴 순간 플레이어가 선 칸.
  const effect = skillId === 'tilling' ? { ...timing, x: state.player.x, y: state.player.y } : timing;
  return { ...record(state, { type: 'cast', source: 'player', ability: skillId }), [skillId]: effect };
}


// 전투 밖이면 체력을 한 틱만큼 채운다(최대 체력까지). 어그로를 붙인 바로 다음에 불려서, 새 팩에 들어선
// 틱에는 차지 않는다. 몬스터를 죽이는 단계들보다 앞이라, 마지막 몬스터가 죽은 틱에도 차지 않고 다음 틱부터
// 찬다. 회복 사건은 남기지 않는다 — 매 틱 +10이 뜨면 화면이 지저분해서, HP바가 차오르는 것으로 충분하다.
//
// 파열이 걸려 있는 동안에도 차지 않는다. WoW에서 도트에 맞으면 다시 전투 상태가 되는 것과 같다 — 이 줄이 없으면 팩을
// 다 잡은 순간 회복(초당 100)이 켜져서 4중첩(초당 160)도 초당 60만 깎인다(J 결정, 2026-12-04).
function regenStep(state) {
  if (state.bursting || state.monsters.some((m) => m.aggro)) return state;
  const heal = Math.round((state.playerMaxHp * REST_HEAL_PER_SECOND) / TICKS_PER_SECOND);
  return { ...state, playerHp: Math.min(state.playerMaxHp, state.playerHp + heal) };
}


// GCD 중에 기억해 둔 스킬을 GCD가 끝나는 틱에 쓴다. 그 순간 쓸 수 없으면(대상이 사라졌거나
// 사거리 밖) 조용히 버리고 GCD도 쓰지 않는다. 몬스터에게 죽은 플레이어는 쓰지 못한다.
function queuedSkillStep(state) {
  if (state.defeated || !state.queuedSkill || state.tick < state.gcdReadyTick) return state;
  return castSkill({ ...state, queuedSkill: null }, state.queuedSkill);
}


// 연습장의 Reset: 대상·분노·GCD·채널·쿨기·출혈·자동공격 타이머를 런을 처음 시작한 값으로 되돌린다. 자리는
// 그대로다. 대상까지 푸는 이유: 남겨 두면 초기화한 다음 틱에 자동공격이 나가서 미터가 0이 된 것을 볼 수 없고,
// 다음 시도가 플레이어가 고르기 전에 시작된다. 허수아비가 없는 판(던전)에서는 아무 일도 없다 — 런 도중에 쿨기를
// 돌려받는 길이 생기면 안 된다.
function resetPractice(state) {
  if (!state.monsters.some((m) => m.dummy)) return state;
  return {
    ...state,
    targetId: null,
    rage: 0,
    gcdReadyTick: 0,
    queuedSkill: null,
    channel: null,
    nextPlayerAttackTick: 0,
    marketPriceRage: { endTick: 0, readyTick: 0 },
    tilling: { endTick: 0, readyTick: 0, x: 0, y: 0 },
    monsters: state.monsters.map((m) => ({ ...m, bleed: null })),
  };
}


// 시간이 한 틱 흐른 뒤 전투 쪽에서 일어나는 일: 어그로를 붙이고, MOVE_TICKS 박자에는 걷고,
// 보스가 돌진하고, 5단부터는 뿌리를 터뜨리고, 몬스터가 때리고, 채널이 한 틱 돌고, 출혈이 틱하고, 파열이 틱하고, 기억해 둔 스킬이 나가고, 마지막에
// 플레이어의 자동공격이 나간다(이 순서). 파열이 출혈 뒤라서 같은 틱에 출혈로 죽은 몹의 중첩도 그 틱의 피해에 들어가고,
// 파열로 죽은 플레이어는 그 틱에 스킬도 자동공격도 쓰지 못한다. 채널이 기억해 둔 스킬보다 먼저라서, 채널의 마지막 틱이 끝난 뒤에야 입력이
// 나간다. 출혈은 채널 뒤라서 같은 틱에 채널이 죽인 몬스터에게는 틱하지 않고, 출혈로 죽은 몬스터는 기억해
// 둔 스킬의 대상 계산에서 이미 빠져 있다.
//
// 추격 몬스터는 전원이 MOVE_TICKS의 배수 틱에 함께 움직인다(2026-11-17). 몬스터마다 타이머를
// 두지 않아 상태 필드가 늘지 않는다. 대신 어그로가 붙은 뒤 첫 걸음까지 최대 0.4초가 걸린다.
// 공격은 걸음과 달리 각자 자기 타이머를 쓴다 — 팩이 한꺼번에 때리면 피해가 몰린다.
// 몬스터 공격이 플레이어 공격보다 먼저라서, 죽어 가는 몬스터도 마지막 한 대는 때리고 간다.
function advanceCombat(state) {
  const pulled = regenStep(pullPacks(state));
  const chased = pulled.tick % MOVE_TICKS === 0 ? spreadStep(chaseStep(pulled)) : pulled;
  return playerAttackStep(queuedSkillStep(burstingStep(bleedStep(channelStep(attackStep(rootsStep(chargeStep(chased))))))));
}


// 문이 닫혀 있어도 받는 액션.
const GATED_ACTIONS = ['tick', 'moveStart', 'moveStop', 'openGate'];


// 상태 + 일어난 일 → 새 상태. 받은 상태는 절대 고치지 않고 새 객체를 돌려준다.
// React는 "객체가 바뀌었나"를 === 로 보고 다시 그릴지 정하기 때문에, 원래 객체를
// 고쳐서 돌려주면 바뀐 것을 못 알아채고 화면이 그대로 남는다.
export function combatReducer(state, action) {
  // 죽은 뒤나 클리어한 뒤에는 아무 일도 일어나지 않는다. 같은 객체를 돌려줘서 화면도 다시 안 그린다.
  if (state.defeated || state.cleared) return state;

  // 문이 닫혀 있는 동안은 걷기만 된다. 쿨기를 미리 켜 쿨을 먼저 돌려 두는 것이 이득이 되지 않게 한다.
  if (!state.gateOpen && !GATED_ACTIONS.includes(action.type)) return state;

  switch (action.type) {
    // 문을 연다. 자리와 누르고 있던 방향은 그대로라, 문을 밀고 있었으면 다음 틱에 걸어 나간다.
    case 'openGate':
      return { ...state, gateOpen: true };

    case 'reset':
      return resetPractice(state);

    // 시간이 한 틱 흐르고, 플레이어는 걸음 간격이 지났으면 한 걸음 간다. 그 뒤에
    // 몬스터 쪽이 움직인다(플레이어가 먼저, 몬스터가 나중).
    // 지난 틱(과 그 뒤 키 입력)의 사건은 여기서 비운다. 틱 말고 다른 액션에서는 비우지 않는다.
    case 'tick':
      return advanceCombat(stepIfReady({ ...state, tick: state.tick + 1, events: [] }));

    // 나중에 누른 방향이 이긴다. 오른쪽을 누른 채 위를 누르면 위로 간다.
    // 누른 순간 걸음 간격이 지나 있으면 틱을 기다리지 않고 바로 한 걸음 간다.
    case 'moveStart':
      return stepIfReady({
        ...state,
        heldDirections: [...state.heldDirections.filter((d) => d !== action.direction), action.direction],
      });

    // 몬스터를 자동공격 대상으로 고른다. 이미 대상인 몬스터를 다시 고르면 해제한다. 거리는
    // 따지지 않는다(멀리 있는 몬스터도 고를 수 있고, 사거리는 때릴 때만 본다). 없는 id는 무시한다.
    case 'selectTarget':
      if (!state.monsters.some((m) => m.id === action.monsterId)) return state;
      return { ...state, targetId: state.targetId === action.monsterId ? null : action.monsterId };

    // Tab. 대상을 가까운 순서로 다음 몬스터로 넘긴다.
    case 'cycleTarget':
      return cycleTarget(state);

    // 스킬 키. GCD가 끝나 있으면 바로 쓰고, 끝나기 QUEUE_WINDOW_TICKS 안이면 기억해 두었다가
    // 끝나는 틱에 쓴다(마지막에 누른 것이 이긴다). 그보다 일찍 누른 입력은 버린다. 모르는 스킬 id는
    // castSkill이 걸러서 아무 일도 없다.
    case 'useSkill': {
      // 쿨기는 GCD를 보기 전에 먼저 처리한다 — GCD 중에도 켜지고, 미리 눌러 두는 대기열도 쓰지 않는다.
      if (COOLDOWN_SKILLS[action.skill]) return castCooldown(state, action.skill);
      const ticksLeft = state.gcdReadyTick - state.tick;
      if (ticksLeft <= 0) return castSkill(state, action.skill);
      if (ticksLeft <= QUEUE_WINDOW_TICKS) return { ...state, queuedSkill: action.skill };
      return state;
    }

    // 뗀 방향만 목록에서 뺀다. 남은 방향이 있으면 다음 걸음부터 그쪽으로 걷는다. 떼는 순간에는 걷지 않는다 —
    // 걷는 때는 누르는 순간과 틱뿐이다.
    case 'moveStop':
      return { ...state, heldDirections: state.heldDirections.filter((d) => d !== action.direction) };

    default:
      return state;
  }
}
