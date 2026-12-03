-- 운영 DB에 한 번만 돌리는 파일(2026-12-03). seed.sql 2번 블록에 장비 치명타 수치를 넣었는데, seed는 빈 데이터
-- 볼륨에서만 돌아서(compose.yaml의 docker-entrypoint-initdb.d) 이미 떠 있는 DB에는 닿지 않는다. 볼륨을 지우면
-- 게스트 저장과 순위 기록이 다 사라지므로, 바뀐 한 열만 UPDATE로 고친다. update-gear-2026-12.sql과 같은 방식이다.
--
-- 바뀌는 것: 장비 다섯의 치명타 0 → 10. 이유는 seed.sql 2번 블록.
--
-- 실행(EC2, docs/deploy.md의 update-tiers 줄과 같은 방식):
--   docker compose exec -T db psql -U farmdelve -d farmdelve < server/db/update-crit-2026-12.sql
-- 두 번 돌려도 결과가 같다(같은 값을 다시 쓸 뿐이다). psql이 "UPDATE 5"를 찍으면 끝이다.
UPDATE gear_template
   SET base_crit = 10;
