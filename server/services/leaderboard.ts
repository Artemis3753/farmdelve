// 최고 단수 리더보드(2026-11-27 1단 최단 클리어로 시작, 2026-12-03 단수 순으로 바뀜). 새로 저장하는 값이 없다 —
// 서버가 런마다 이미 찍어 둔 start_time·end_time·status를 읽어서 순위를 매긴다. 소요 시간을 저장하지 않는
// dungeon.ts의 규칙(end_time - start_time으로 나오는 값은 저장하지 않는다)이 여기서도 그대로다.
//
// 규칙(J 결정, 2026-11-27 / 2026-12-03):
//   - 판은 하나. 더 높은 단수를 깬 사람이 위이고, 같은 단수끼리는 빠른 사람이 위다. 범위가 1단으로 줄기 전의
//     원래 설계("highest tier cleared")로 돌아간 것이다. 단수마다 판을 따로 두면 테스터 서너 명으로는 판 열 개가
//     거의 비어서 하나로 합쳤다.
//   - 시간 안에 클리어한 런만. 시간 초과 클리어는 highest_tier_cleared를 올리지 않는다는
//     dungeon.ts의 규칙과 같은 선이다 — 진행으로 치지 않는 런은 순위에도 오르지 않는다.
//   - 플레이어마다 한 줄(개인 최고 기록) — 가장 높은 단수에서 가장 빠른 판. 모든 판을 올리면 한 사람이 열 번
//     깨서 상위권을 혼자 채운다.
//   - Top 10, 그리고 내 기록. 내가 10위 밖이어도 내 순위는 보여야 한다.
//
// 30일 정리(cleanup-guests.sql)가 게스트를 지우면 런도 CASCADE로 지워져서 그 기록은 순위에서
// 빠진다. 오래 안 온 사람이 내려가는 것이라 받아들였다.

import pool from '../db/pool.js';

const TOP_SIZE = 10;

// 반환 타입은 equip과 같은 이유로 적지 않는다(2026-11-22 결정).
export async function getLeaderboard(playerId: number) {
  // 쿼리 하나에 세 단계가 있다. WITH는 이름 붙인 중간 결과를 위에서 아래로 쌓는 문법이다.
  //
  //   best   — 플레이어마다 한 줄: 가장 높은 단수, 그 단수에서 가장 짧은 소요 시간.
  //            DISTINCT ON (player_id)은 PostgreSQL 문법으로, ORDER BY로 줄을 세운 뒤 플레이어마다 맨 앞 줄
  //            하나만 남긴다. 그래서 정렬이 "player_id, 단수 높은 순, 시간 짧은 순"이면 남는 줄이 곧 개인 최고다.
  //            예전처럼 GROUP BY + MIN을 쓰면 단수와 시간을 따로 고르게 되어, 2단 기록에 1단 시간이 붙는다.
  //   ranked — best의 각 행에 순위를 붙인다. RANK()는 윈도 함수라 행을 합치지 않고 행마다
  //            값을 단다. 그래서 10위 밖인 내 순위도 같은 쿼리에서 나온다.
  //   마지막 SELECT — 위 10명과 나만 남기고 이름을 붙인다.
  //
  // 시간 안 판정이 completeDungeon의 overtime(now() > start_time + time_limit)과 같은 경계를
  // 쓴다. 그 함수는 end_time도 같은 트랜잭션의 now()로 찍으므로, 거기서 overtime이 아니었던
  // 런이 정확히 여기의 "end_time - start_time <= time_limit"이다. 둘이 갈리면 시간 안에 깼다고
  // 보상을 받은 런이 순위에서 빠지는 일이 생긴다. 제한 시간은 런마다 그 단수의 값을 JOIN으로 읽는다.
  //
  // RANK()인 이유: 같은 기록이면 같은 순위를 준다(1, 2, 2, 4). ROW_NUMBER()는 같은 기록에도
  // 1, 2, 3, 4를 아무 순서로 매긴다. 시각이 마이크로초까지 찍혀서 실제로 같을 일은 거의 없지만,
  // 같다면 같은 순위가 정직하다. 그 대가로 10위가 둘이면 top이 11줄이 된다. "같은 기록"은 단수와 시간이
  // 둘 다 같은 것이다.
  //
  // 이름은 SQL에서 정한다. 닉네임이 없으면 'Guest #42'다 — player_id를 보여 줘도 되는 이유는
  // 쿠키의 비밀이 player_id가 아니라 guest_token이기 때문이다.
  //
  // seconds가 ::float8인 이유는 dungeon.ts의 timeLimitSeconds와 같다 — 없으면 numeric이라
  // pg가 문자열로 준다. rank가 ::int인 이유도 같다 — RANK()는 bigint이고 pg는 bigint를
  // 문자열로 준다(JS number가 담지 못하는 크기가 있어서). tier는 INTEGER 열이라 그대로 number다.
  const result = await pool.query<{ rank: number; name: string; bestTier: number; seconds: number; isYou: boolean }>(
    `WITH best AS (
       SELECT DISTINCT ON (r.player_id)
              r.player_id, r.tier, r.end_time - r.start_time AS duration
         FROM dungeon_run r
         JOIN dungeon_tier_template t ON t.tier = r.tier
        WHERE r.status = 'cleared'
          AND r.end_time - r.start_time <= t.time_limit
        ORDER BY r.player_id, r.tier DESC, duration
     ),
     ranked AS (
       SELECT player_id, tier, duration, RANK() OVER (ORDER BY tier DESC, duration) AS rank
         FROM best
     )
     SELECT ranked.rank::int AS rank,
            COALESCE(p.nickname, 'Guest #' || p.player_id) AS name,
            ranked.tier AS "bestTier",
            EXTRACT(EPOCH FROM ranked.duration)::float8 AS seconds,
            ranked.player_id = $1 AS "isYou"
       FROM ranked
       JOIN player p ON p.player_id = ranked.player_id
      WHERE ranked.rank <= $2 OR ranked.player_id = $1
      ORDER BY ranked.rank, ranked.player_id`,
    [playerId, TOP_SIZE],
  );

  // 같은 결과에서 두 칸을 나눈다. 쿼리를 두 번 보내면 그 사이에 누가 클리어해서 top과 you의
  // 순위가 서로 다른 순간을 볼 수 있다.
  //
  // you는 내 기록이 있으면 언제나 실린다(Top 10 안이어도). 없으면 null이다. "Top 10 안이면
  // null"로 하면 null이 "기록 없음"과 "이미 위에 있음" 두 뜻을 갖게 되어 화면이 다시 top을
  // 뒤져야 구분할 수 있다. 10위 밖일 때만 따로 그릴지는 화면이 isYou로 정한다.
  const top = result.rows.filter((row) => row.rank <= TOP_SIZE);
  const mine = result.rows.find((row) => row.isYou);

  return {
    top,
    you: mine ? { rank: mine.rank, bestTier: mine.bestTier, seconds: mine.seconds } : null,
  };
}
