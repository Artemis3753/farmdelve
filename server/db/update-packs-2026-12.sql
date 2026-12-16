-- 운영 DB에 한 번 돌리는 파일(2026-12-16, 몹 22 → 32마리). 모든 팩이 4마리가 되게 monster_pack의 마릿수만 올린다.
-- 행을 더하거나 지우지 않고 표 모양도 그대로라, 서버·클라이언트 배포와 순서가 상관없다. 새로고침한 화면부터 적용된다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-packs-2026-12.sql
-- 두 번 돌려도 결과가 같다. 처음에는 UPDATE 7, 다시 돌리면 UPDATE 0이다.
UPDATE monster_pack AS mp
   SET amount = v.amount
  FROM (VALUES
          (1, 'Field Rat', 4),
          (2, 'Field Rat', 4),
          (3, 'Thresher', 2),
          (4, 'Field Rat', 3),
          (5, 'Field Rat', 3),
          (6, 'Field Rat', 4),
          (8, 'Field Rat', 3)
       ) AS v (pack_number, monster_name, amount),
       monster_template AS m,
       dungeon_template AS d
 WHERE d.name = 'The Fallow Deep'
   AND m.name = v.monster_name
   AND mp.dungeon_template_id = d.dungeon_template_id
   AND mp.pack_number = v.pack_number
   AND mp.monster_template_id = m.monster_template_id
   AND mp.amount <> v.amount;
