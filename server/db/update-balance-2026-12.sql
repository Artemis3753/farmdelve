-- 운영 DB에 한 번만 돌리는 파일(2026-12-06, 2차 밸런스). seed.sql이 바뀐 두 곳을 이미 떠 있는 DB에 반영한다 —
-- seed는 빈 데이터 볼륨에서만 돌아서(compose.yaml의 docker-entrypoint-initdb.d) 운영 DB에는 닿지 않는다.
-- 볼륨을 지우면 게스트 저장과 순위 기록이 다 사라지므로 바뀐 값만 UPDATE로 고친다.
--   1) 보스 Rootmaw 체력 2400 -> 4800 (이유: seed.sql 8번 블록)
--   2) 5~10단 클리어 골드를 100 x 1.08^3 x 1.12^(tier-4)로 (이유: seed.sql 7번 블록, 1~4단은 그대로)
--
-- 실행(EC2, docs/deploy.md의 update-gear 줄과 같은 방식):
--   docker compose exec -T db psql -U farmdelve -d farmdelve < server/db/update-balance-2026-12.sql
-- 두 번 돌려도 결과가 같다(같은 값을 다시 쓸 뿐이다). psql이 "UPDATE 1"과 "UPDATE 6"을 찍으면 끝이다.
UPDATE monster_template
   SET hp = 4800
 WHERE name = 'Rootmaw' AND is_boss;

UPDATE dungeon_tier_template
   SET reward_gold = round(100 * power(1.08, 3) * power(1.12, tier - 4))::int
 WHERE tier >= 5;
