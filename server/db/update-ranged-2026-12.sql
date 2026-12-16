-- 운영 DB에 한 번 돌리는 파일(2026-12-16, 원거리 몹의 씨앗 난사). monster_template에 is_ranged 열을 더하고
-- Seedspitter만 켠다. 옛 서버는 이 열을 읽지 않으므로 서버 배포 **전에** 돌린다. 새 서버가 먼저 뜨면 /api/templates가 500이다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-ranged-2026-12.sql
-- 두 번 돌려도 결과가 같다. 처음에는 ALTER TABLE, UPDATE 1이고, 다시 돌리면 UPDATE 0이다.
ALTER TABLE monster_template ADD COLUMN IF NOT EXISTS is_ranged BOOLEAN NOT NULL DEFAULT false;

UPDATE monster_template
   SET is_ranged = true
 WHERE name = 'Seedspitter'
   AND NOT is_ranged;
