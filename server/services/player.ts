// 강화할 때마다 바뀌는 쪽. templates.js가 "세상의 규칙"이라면 여기는
// "이 플레이어의 현재 상태"다.
//
// 장비와 재료는 id만 실어 보낸다. 이름·아이콘·기본 스탯은 클라이언트가 이미
// 템플릿으로 들고 있으므로, 여기서 또 보내면 같은 사실을 두 번 보내는 셈이다.

import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';
import pool from '../db/pool.js';
import { TIME_SCALE } from '../config.js';
import { serviceError } from './errors.js';
import { ENTRY_MARGIN } from './dungeon.js';

// 반환 타입은 equip과 같은 이유로 적지 않는다(2026-11-22 결정).
//
// 아래 제네릭의 키가 equip·craft와 달리 camelCase인 이유: SQL에서 AS로 이름을
// 이미 바꿔서 받기 때문이다. 약속은 "DB가 실제로 주는 모양"이라 AS 뒤의 이름을
// 적는다. 숫자 열은 전부 INTEGER라 number다.
//
// Promise.all에 쿼리 다섯 개를 배열로 넘겨도 TS는 칸마다 타입을 따로 기억한다.
// 그래서 왼쪽에서 [player, gear, ...]로 꺼낼 때 player는 player 쿼리의 모양,
// plots는 plots 쿼리의 모양이 된다.
export async function getPlayer(playerId: number) {
  const [player, gear, slots, stacks, plots] = await Promise.all([
    // nickname은 클리어 화면의 이름 칸을 지금 이름으로 채워 두려고 싣는다. 안 정했으면 null이다.
    //
    // openTiers는 단수 방에서 열어 둘 가장 높은 문이다(2026-12-03). 입장 규칙(최고 클리어 + ENTRY_MARGIN)을
    // 서버만 들고 있으려고 계산한 값을 보낸다. 단수 표의 맨 위(10단)에서 멈춘다 — 9단을 깨면 11이 된다.
    pool.query<{ gold: number; highestTierCleared: number; openTiers: number; nickname: string | null }>(
      `SELECT gold, highest_tier_cleared AS "highestTierCleared",
              LEAST(highest_tier_cleared + $2, (SELECT MAX(tier) FROM dungeon_tier_template)) AS "openTiers",
              nickname
         FROM player
        WHERE player_id = $1`,
      [playerId, ENTRY_MARGIN],
    ),

    pool.query<{ gearInstanceId: number; gearTemplateId: number; upgradeLevel: number }>(
      `SELECT gear_instance_id AS "gearInstanceId",
              gear_template_id AS "gearTemplateId",
              upgrade_level    AS "upgradeLevel"
         FROM gear_instance
        WHERE player_id = $1
        ORDER BY gear_instance_id`,
      [playerId],
    ),

    // gearInstanceId에 null이 붙는 이유: schema.sql에서 player_gear_slot의
    // gear_instance_id는 NULL을 허용한다(시작 때 방어구 칸이 비어 있다).
    // number만 적으면 빈 칸을 숫자인 척 다루는 코드를 TS가 통과시킨다.
    pool.query<{ slot: string; gearInstanceId: number | null }>(
      `SELECT slot, gear_instance_id AS "gearInstanceId"
         FROM player_gear_slot
        WHERE player_id = $1`,
      [playerId],
    ),

    // 0개가 된 재료는 행 자체가 사라지므로, 여기 안 나오는 재료는 0개다.
    // 클라이언트는 템플릿 목록을 기준으로 그리면서 없는 것을 0으로 채우면 된다.
    pool.query<{ stackTemplateId: number; amount: number }>(
      `SELECT stack_template_id AS "stackTemplateId", amount
         FROM player_stack
        WHERE player_id = $1
        ORDER BY stack_template_id`,
      [playerId],
    ),

    // 밭 25칸은 항상 25행이다. 빈 칸도 행으로 있으므로 화면은 이 배열만 훑으면
    // 격자를 다 그릴 수 있다.
    //
    // readyAt은 저장된 값이 아니라 여기서 계산한 것이다. planted_at은 DB에 있고
    // growth_time은 crop_template에 있어서, 둘을 아는 쪽이 서버뿐이다. 클라이언트에
    // 계산식을 옮기면 배속과 성장 규칙이 두 곳에 생긴다.
    //
    // 빈 칸은 crop_template_id가 NULL이라 LEFT JOIN이 짝을 못 찾고, 그 행의
    // planted_at도 readyAt도 NULL로 나간다. "비어 있다"가 그대로 표현된다.
    //
    // 시각 두 개가 Date인 이유: planted_at은 TIMESTAMPTZ이고, 시각 + 기간
    // (INTERVAL)도 시각이라 readyAt도 TIMESTAMPTZ다. pg는 TIMESTAMPTZ를 JS
    // Date 객체로 바꿔 준다. 클라이언트가 받는 건 Date가 아니라 문자열이다 —
    // res.json()이 Date를 "2026-11-22T02:00:00.000Z" 같은 ISO 문자열로 바꿔서
    // 보낸다. 이 타입은 서버 안에서의 모양이다.
    //
    // 세 열에 null이 붙는 이유는 위의 빈 칸 설명 그대로다.
    pool.query<{
      plotNumber: number;
      cropTemplateId: number | null;
      plantedAt: Date | null;
      readyAt: Date | null;
    }>(
      `SELECT p.plot_number      AS "plotNumber",
              p.crop_template_id AS "cropTemplateId",
              p.planted_at       AS "plantedAt",
              p.planted_at + c.growth_time / $2 AS "readyAt"
         FROM player_plot p
         LEFT JOIN crop_template c ON c.crop_template_id = p.crop_template_id
        WHERE p.player_id = $1
        ORDER BY p.plot_number`,
      [playerId, TIME_SCALE],
    ),
  ]);

  // 로그인이 붙기 전이라 이 경우는 사실상 일어나지 않지만, 없는 플레이어를
  // 조회했을 때 undefined가 응답에 섞여 나가는 것보다 404가 정직하다.
  //
  // 원래 여기만 serviceError를 쓰지 않고 Error에 status·reason을 직접 붙였다.
  // TS에서는 Error에 없는 칸이라 빌드가 실패하므로 다른 서비스들과 같은
  // serviceError로 바꿨다. 라우트가 받는 status와 reason은 그대로다.
  if (player.rowCount === 0) {
    throw serviceError(404, 'player_not_found');
  }

  // 장착 칸은 DB에서 다섯 행으로 온다. 화면에서는 "머리 칸에 뭐가 있나"를 바로
  // 집고 싶으므로, 배열을 훑는 대신 슬롯 이름을 키로 하는 객체 하나로 접는다.
  //
  //   [ { slot: 'head', gearInstanceId: null }, ... ]
  //     → { head: null, chest: null, ..., weapon: 1 }
  //
  // 타입을 적는 이유: {}만 쓰면 TS는 "칸이 하나도 없는 객체"로 보고, 아래에서
  // equipped['head']처럼 칸을 새로 만드는 줄을 에러로 막는다. Record<키, 값>은
  // "키가 이 타입이고 값이 저 타입인 칸을 얼마든지 가질 수 있는 객체"라는 뜻이다.
  // 키를 'head' | 'chest' ... 목록이 아니라 string으로 둔 건 equip의 slot과
  // 같은 이유다 — 허용 값은 schema.sql의 CHECK가 지킨다.
  const equipped: Record<string, number | null> = {};
  for (const row of slots.rows) {
    equipped[row.slot] = row.gearInstanceId;
  }

  return {
    ...player.rows[0],
    gear: gear.rows,
    equipped,
    stacks: stacks.rows,
    plots: plots.rows,
  };
}

// 닉네임 허용 글자. schema.sql의 CHECK와 같은 규칙이다 — 여기서 먼저 걸러 400과 이유를
// 돌려주고, DB의 CHECK는 이 함수를 거치지 않은 쓰기를 막는다. 한쪽만 고치면 둘이 갈리므로
// 바꿀 때는 두 곳을 같이 바꾼다.
//
// 한글 범위가 가-힣(완성형)뿐인 이유는 schema.sql 주석에 있다. 문자 클래스 안의 '-'는
// 맨 끝에 두어야 범위가 아니라 글자 그대로 읽힌다.
const NICKNAME_PATTERN = /^[A-Za-z0-9가-힣 _-]{2,16}$/;

// 욕설 검사기. 만드는 데 단어 목록을 정규식으로 굽는 비용이 들어서, 요청마다 만들지 않고
// 모듈이 처음 읽힐 때 한 번 만든다. englishRecommendedTransformers는 'f.u.c.k'나 대소문자
// 섞기 같은 우회를 펴서 검사하게 해 준다. 영어만 거른다 — 한글 욕설은 걸러지지 않는다는
// 것을 알려진 한계로 받아들였다(2026-11-27, 백로그).
const profanityMatcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

// 리더보드 이름을 정한다. 같은 이름으로 몇 번을 불러도 결과가 같아서 라우트가 PUT이다.
//
// 순서가 의미 있다:
//   1. NFC 정규화 — 같은 '한'이 완성형 한 글자로도, ㅎ+ㅏ+ㄴ 세 조각으로도 올 수 있다.
//      세 조각인 채로 검사하면 자모라서 정규식에 걸리고, 글자 수도 세 배로 센다.
//   2. 앞뒤 공백 제거 — ' Bob '을 거절하기보다 'Bob'으로 받아 주는 편이 친절하다.
//      정리한 뒤에 검사해야 '  a  '가 길이 검사를 공백으로 통과하지 못한다.
//   3. 글자 규칙 → 4. 욕설 — 글자 규칙에서 떨어질 이름을 욕설 검사기에 보낼 이유가 없다.
export async function setNickname(playerId: number, rawNickname: string) {
  const nickname = rawNickname.normalize('NFC').trim();

  if (!NICKNAME_PATTERN.test(nickname)) {
    throw serviceError(400, 'invalid_nickname');
  }

  if (profanityMatcher.hasMatch(nickname)) {
    throw serviceError(400, 'profane_nickname');
  }

  // 한 행, 한 칸만 바꾸는 문장 하나라 트랜잭션을 따로 열지 않는다. 문장 하나는 그 자체로
  // 원자적이다.
  const result = await pool.query<{ nickname: string }>(
    `UPDATE player SET nickname = $2
      WHERE player_id = $1
    RETURNING nickname`,
    [playerId, nickname],
  );

  if (result.rowCount === 0) {
    throw serviceError(404, 'player_not_found');
  }

  // 정리된 이름을 돌려준다. 클라이언트가 보낸 ' Bob '이 아니라 저장된 'Bob'이 화면에 남아야
  // 리더보드에 보일 이름과 입력칸이 같다.
  return { nickname: result.rows[0].nickname };
}

// 남에게 보여 줄 이름. 닉네임을 안 정했으면 리더보드와 같은 'Guest #번호'다.
export async function getDisplayName(playerId: number) {
  const result = await pool.query<{ name: string }>(
    `SELECT COALESCE(nickname, 'Guest #' || player_id) AS name
       FROM player
      WHERE player_id = $1`,
    [playerId],
  );
  return result.rows[0].name;
}
