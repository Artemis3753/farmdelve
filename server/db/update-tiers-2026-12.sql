-- 운영 DB에 한 번만 돌리는 파일(2026-12-03). seed.sql 7번 블록의 단수 표를 바꿨는데, seed는 빈 데이터 볼륨에서만
-- 돌아서(compose.yaml의 docker-entrypoint-initdb.d) 이미 떠 있는 DB에는 닿지 않는다. 볼륨을 지우고 다시 만들면
-- 게스트 저장과 순위 기록이 다 사라지므로, 바뀐 두 열만 UPDATE로 고친다.
--
-- 바뀌는 것: 제한 시간 5·10·15분 → 5·6·7분, 골드 100 고정 → 100 × 1.08^(tier-1) 반올림. 값은 seed.sql과
-- 같은 식이라 두 곳이 어긋나지 않는다. 문장 종류와 개수는 그대로다.
--
-- 실행(EC2, docs/deploy.md의 cron 줄과 같은 방식):
--   docker compose exec -T db psql -U farmdelve -d farmdelve < server/db/update-tiers-2026-12.sql
-- 두 번 돌려도 결과가 같다(같은 값을 다시 쓸 뿐이다). psql이 "UPDATE 10"을 찍으면 끝이다.
UPDATE dungeon_tier_template
   SET time_limit = CASE
                      WHEN tier <= 4 THEN INTERVAL '5 minutes'
                      WHEN tier <= 8 THEN INTERVAL '6 minutes'
                      ELSE INTERVAL '7 minutes'
                    END,
       reward_gold = round(100 * power(1.08, tier - 1))::int;
