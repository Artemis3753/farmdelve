-- 운영 DB에 한 번 돌리는 파일(2026-12-10, 강화 골드 비용). upgrade 표에 gold_cost 열을 더한다.
-- 새 서버가 이 열을 읽으므로 **서버 배포 전에** 돌려야 한다. 옛 서버는 이 열을 모르니 먼저 돌려도 안전하다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-upgrade-gold-2026-12.sql
-- 두 번 돌려도 결과가 같다. 처음에는 UPDATE 10, 다시 돌리면 UPDATE 0이다.
ALTER TABLE upgrade ADD COLUMN IF NOT EXISTS gold_cost INTEGER NOT NULL DEFAULT 0 CHECK (gold_cost >= 0);

UPDATE upgrade
   SET gold_cost = CASE WHEN upgrade_level <= 4 THEN 20 WHEN upgrade_level <= 8 THEN 40 ELSE 80 END
 WHERE gold_cost <> CASE WHEN upgrade_level <= 4 THEN 20 WHEN upgrade_level <= 8 THEN 40 ELSE 80 END;

-- DEFAULT는 이미 있는 행을 채우려고만 쓴 것이다. 새로 만든 DB(schema.sql)와 같은 모양이 되게 뗀다.
ALTER TABLE upgrade ALTER COLUMN gold_cost DROP DEFAULT;
