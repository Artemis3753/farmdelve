// 한국어 임시판(?lang=ko). 영어 문구가 곧 key인 대조표 하나와 함수 하나다(2026-12-07 J 결정).
//
// 데이터는 건드리지 않고 화면에 그릴 때만 바꾼다. 'Wheat Seed' 같은 이름은 아이콘·스프라이트를 찾는 key이기도 해서,
// 여기서 바꾼 글자를 그 표들에 넘기면 그림이 사라진다. t()는 글자를 그리는 자리에서만 부른다.
//
// 대조표에 없으면 영어를 그대로 보여 준다. 대신 영어 문구를 고치면 그 줄은 오류 없이 영어로 돌아간다.
// 마을 건물 간판은 그림(art/Village.png)에 그려진 글자라 여기서 못 바꾼다.

const KO = {
  // 몬스터
  'Field Rat': '들쥐',
  Thresher: '탈곡벌레',
  'Blight Slug': '역병 민달팽이',
  Seedspitter: '씨뱉이',
  Rootmaw: '뿌리아귀',
  Dummy: '허수아비',

  // 아이템
  'Seed Crest': '씨앗 문장',
  Seeds: '씨앗',
  Jackpot: '대박',
  'Sprout Crest': '새싹 문장',
  'Harvest Crest': '수확 문장',
  'Heirloom Crest': '가보 문장',
  'Prize Crest': '특등 문장',
  'Refined Ironroot': '정제 무쇠뿌리',
  Ironroot: '무쇠뿌리',
  'Wheat Seed': '밀 씨앗',
  'Potato Seed': '감자 씨앗',
  'Chili Pepper Seed': '고추 씨앗',
  'Ironroot Seed': '무쇠뿌리 씨앗',
  Wheat: '밀',
  Potato: '감자',
  'Chili Pepper': '고추',
  'Mashed Potato': '으깬 감자',
  'Chili Stew': '고추 스튜',
  Bread: '빵',
  'Potato Pie': '감자 파이',
  'Chili Toast': '고추 토스트',
  'Spicy Mash': '매운 감자 으깸',
  'Solid Scythe': '튼튼한 낫',
  'Straw Hat': '밀짚모자',
  'Work Shirt': '작업 셔츠',
  'Work Trousers': '작업 바지',
  'Muck Boots': '장화',

  // 스킬·어픽스
  'Furious Thrust': '분노의 찌르기',
  'Brutal Swing': '휩쓸기',
  'Overhead Slam': '내려찍기',
  'Whirling Slash': '회전베기',
  'Market Price Rage': '시세 폭등',
  Tilling: '밭갈이',
  'Packed Lunch': '도시락',
  'Cork It': '주둥이 막기',
  'Auto Attack': '자동 공격',
  Bleed: '출혈',
  Raging: '광폭',
  Bursting: '파열',

  // 스킬 툴팁
  '{n}s': '{n}초',
  'Rage +{n}': '분노 +{n}',
  'Rage +{n} / target': '분노 +{n} / 대상',
  'Rage {min}–{max}': '분노 {min}–{max}',
  'Damage {n}': '피해 {n}',
  'Heal {n} / Rage': '회복 {n} / 분노',
  'Damage {n} / target': '피해 {n} / 대상',
  'Damage {n} / spin': '피해 {n} / 회전',
  '{points}  Damage {n}': '{points}  피해 {n}',
  'Damage +{n}': '피해 +{n}',
  'Damage taken +{n}': '받는 피해 +{n}',
  'Max targets {n}': '최대 대상 {n}',
  'Range': '범위',
  'Refund {n}': '환불 {n}',
  'In rift +{n}': '균열 안 +{n}',
  // 특성 창의 효과 칸
  'At {n} Rage': '분노 {n} 사용 시',
  'In Tilling rift': '밭갈이 균열 안',
  'Range {from} → {to}': '범위 {from} → {to}',
  'Rage refund {from} → {to}': '분노 환불 {from} → {to}',
  'Rage / target {from} → {to}': '대상당 분노 {from} → {to}',
  'Crit {n}': '치명타 {n}',
  '{time} / Rage': '{time} / 분노',
  'Bleed {n} +{per} / Rage': '출혈 {n} +{per} / 분노',
  '{time} tick': '{time}마다',
  'Duration {time}': '지속 {time}',
  'Duration {base} +{per} / Rage': '지속 {base} +{per} / 분노',
  'Cooldown {time}': '재사용 {time}',
  Interrupt: '차단',
  'Interrupted!': '차단 성공!',
  'Root Drain': '뿌리 흡수',
  'ATK +{n}%': '공격력 +{n}%',

  // 능력치
  'Attack power': '전투력',
  Attack: '전투력',
  Health: '생명력',
  HP: '생명력',
  Armor: '방어도',
  Power: '종합 공격력',
  Crit: '치명타',

  // 툴팁(tooltips.js)
  Weapon: '무기',
  Head: '머리',
  Chest: '가슴',
  Legs: '다리',
  Feet: '발',
  'Tier {min}–{max}': '{min}–{max}단',

  // 장소·창 제목
  Shelter: '거처',
  Greenhouse: '온실',
  Smithy: '대장간',
  Dungeon: '던전',
  Training: '훈련장',
  Talents: '특성',
  'Floor 1': '1층',
  'Floor 2': '2층',
  Leaderboard: '순위표',
  Controls: '조작법',
  // 특성 이름(talentRows.js의 TALENT_LABELS)과 특성 창 글자
  'Wide Swing': '넓은 휩쓸기',
  'Wide Spin': '넓은 회전',
  'Slam Refund': '내려찍기 환불',
  'Rift Fury': '균열 분노',
  'Sure Crit': '확정 치명타',
  Gold: '골드',
  Buy: '구매',
  Owned: '보유',
  Learned: '습득',
  'Clear tier {n}': '{n}단 클리어',

  // 조작법
  Move: '이동',
  Target: '대상',
  Skills: '스킬',
  Interact: '상호작용',
  Reset: '초기화',
  'WASD / Arrows': 'WASD / 방향키',
  'Tab / Click': 'Tab / 클릭',
  'R (Training)': 'R (훈련장)',

  // 버튼·라벨
  'Abandon run': '포기',
  Back: '뒤로',
  Bag: '가방',
  Cancel: '취소',
  'Change food?': '음식 변경',
  Cleared: '클리어',
  Close: '닫기',
  Cook: '요리',
  Craft: '제작',
  Crafted: '제작 완료',
  Defeated: '쓰러짐',
  Empty: '비어 있음',
  Leave: '나가기',
  Materials: '재료',
  Max: '최대',
  Menu: '메뉴',
  Name: '이름',
  'No clears yet': '기록 없음',
  'No food': '음식 없음',
  Overtime: '시간 초과',
  'Owned {count}': '보유 {count}',
  Plant: '심기',
  Resume: '계속',
  Retry: '재시도',
  'Run again': '다시 하기',
  Save: '저장',
  Saved: '저장됨',
  Sound: '소리',
  Settings: '설정',
  Music: '배경음',
  Effects: '효과음',
  Start: '시작',
  'Tier {n}': '{n}단',
  'T{n}': '{n}단',
  Tiers: '단 선택',
  Total: '합계',
  Trash: '버리기',
  'Discard {name}?': '{name} 버리기?',
  'Try again': '다시 도전',
  Upgrade: '강화',
  'Upgrade failed': '강화 실패',
  'Upgrade succeeded': '강화 성공',
  You: '나',
  '(You)': '(나)',

  // 알림·오류. 뒤에 붙는 reason과 message는 서버·브라우저가 준 영어 그대로 둔다.
  'Loading...': '불러오는 중...',
  'Could not load: {error}': '불러오기 실패: {error}',
  'Rejected: {reason}': '거절됨: {reason}',
  'Request failed: {message}': '요청 실패: {message}',
  'Invalid name': '사용할 수 없는 이름',
  'Name not allowed': '금지된 이름',
}

// 주소의 ?lang=ko를 처음 한 번만 읽는다. 화면을 옮겨도 주소는 바뀌지 않아서 다시 볼 일이 없다.
// 테스트(node)에는 location이 없어서 ?.로 받는다.
export const LANG = new URLSearchParams(globalThis.location?.search ?? '').get('lang') === 'ko' ? 'ko' : 'en'

// 언어를 인자로 받는 쪽. LANG은 읽는 순간 정해져서, 테스트가 두 언어를 다 보려면 이 모양이 필요하다.
// {n} 같은 자리는 values로 채운다 — 'Tier 3'과 '3단'처럼 숫자가 놓이는 자리가 언어마다 다르다.
export function translate(lang, english, values = {}) {
  const text = lang === 'ko' ? (KO[english] ?? english) : english
  return text.replace(/\{(\w+)\}/g, (slot, key) => values[key] ?? slot)
}

export function t(english, values) {
  return translate(LANG, english, values)
}
