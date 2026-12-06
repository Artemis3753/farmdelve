-- 운영 DB에 한 번 돌리는 파일(2026-12-06, 문장 내림 변환). seed.sql은 빈 데이터 볼륨에서만 돌아서 이미 떠 있는
-- DB에는 닿지 않는다. 볼륨을 지우면 게스트 저장과 순위 기록이 사라지므로, 새 행만 더한다.
-- 새 표가 없고 서버 코드도 그대로라 코드 배포 전후 순서는 상관없다 — 이 SQL만 돌리면 /api/templates에
-- 레시피 두 줄이 늘고, 대장간 Craft 창에 보인다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-crest-convert-2026-12.sql
-- 두 번 돌려도 결과가 같다(같은 재료·결과의 레시피가 이미 있으면 건너뛴다).
BEGIN;

INSERT INTO recipe (
  ingredient_stack_template_id, ingredient_amount,
  crafted_stack_template_id, crafted_amount
)
SELECT i.stack_template_id, 1, c.stack_template_id, 1
  FROM (VALUES
    (1, 'Harvest Crest', 'Sprout Crest'),
    (2, 'Sprout Crest',  'Seed Crest')
  ) AS v(position, from_name, to_name)
  JOIN stack_template i ON i.name = v.from_name
  JOIN stack_template c ON c.name = v.to_name
 WHERE NOT EXISTS (
   SELECT 1 FROM recipe r
    WHERE r.ingredient_stack_template_id = i.stack_template_id
      AND r.crafted_stack_template_id = c.stack_template_id
 )
 -- recipe_id가 제작 창의 줄 순서라서, INSERT 순서를 높은 문장부터로 고정한다.
 ORDER BY v.position;

COMMIT;
