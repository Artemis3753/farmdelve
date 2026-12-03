-- 운영 DB에 한 번만 돌리는 파일(2026-12-03). seed.sql 2번 블록의 방어구 수치를 바꿨는데, seed는 빈 데이터
-- 볼륨에서만 돌아서(compose.yaml의 docker-entrypoint-initdb.d) 이미 떠 있는 DB에는 닿지 않는다. 볼륨을 지우고
-- 다시 만들면 게스트 저장과 순위 기록이 다 사라지므로, 바뀐 두 열만 UPDATE로 고친다.
--
-- 바뀌는 것: 방어구 넷의 체력 10 → 500, 방어력 2 → 28. 낫(공격력 10)은 그대로다. 이유는 seed.sql 2번 블록.
--
-- 실행(EC2, docs/deploy.md의 update-tiers 줄과 같은 방식):
--   docker compose exec -T db psql -U farmdelve -d farmdelve < server/db/update-gear-2026-12.sql
-- 두 번 돌려도 결과가 같다(같은 값을 다시 쓸 뿐이다). psql이 "UPDATE 4"를 찍으면 끝이다.
UPDATE gear_template
   SET base_health = 500,
       base_armor = 28
 WHERE slot IN ('head', 'chest', 'legs', 'feet');
