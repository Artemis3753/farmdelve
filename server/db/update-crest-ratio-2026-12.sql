-- 운영 DB에 한 번 돌리는 파일(2026-12-10, 문장 내림 교환비 1:1 → 1:2). update-crest-convert-2026-12.sql이
-- 만든 두 줄을 고치므로 그 파일을 먼저 돌려야 한다. 서버 코드와는 상관없어 배포 전후 순서는 자유다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-crest-ratio-2026-12.sql
-- 처음에는 UPDATE 2, 다시 돌리면 UPDATE 0이다.
UPDATE recipe r
   SET crafted_amount = 2
  FROM stack_template i, stack_template c
 WHERE r.ingredient_stack_template_id = i.stack_template_id
   AND r.crafted_stack_template_id = c.stack_template_id
   AND (i.name, c.name) IN (('Harvest Crest', 'Sprout Crest'), ('Sprout Crest', 'Seed Crest'))
   AND r.crafted_amount <> 2;
