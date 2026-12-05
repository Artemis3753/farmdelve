-- 운영 DB에 한 번 돌리는 파일(2026-12-05, 음식). schema.sql과 seed.sql은 빈 데이터 볼륨에서만 돌아서 이미 떠 있는
-- DB에는 닿지 않는다. 볼륨을 지우면 게스트 저장과 순위 기록이 사라지므로, 새 표와 새 행만 더한다.
-- **새 코드를 배포하기 전에** 돌린다 — 새 서버는 food_template이 없으면 /api/templates가 500이다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-food-2026-12.sql
-- 두 번 돌려도 결과가 같다(있는 것은 건너뛴다).
BEGIN;

CREATE TABLE IF NOT EXISTS food_template (
  stack_template_id INTEGER PRIMARY KEY REFERENCES stack_template,
  stat TEXT NOT NULL CHECK (stat IN ('maxHp', 'attackPower', 'crit')),
  bonus_percent INTEGER NOT NULL CHECK (bonus_percent > 0)
);

INSERT INTO stack_template (name, max_stack)
SELECT v.name, 99
  FROM (VALUES ('Mashed Potato'), ('Chili Stew'), ('Bread')) AS v(name)
 WHERE NOT EXISTS (SELECT 1 FROM stack_template s WHERE s.name = v.name);

INSERT INTO recipe (
  ingredient_stack_template_id, ingredient_amount,
  crafted_stack_template_id, crafted_amount
)
SELECT i.stack_template_id, 3, c.stack_template_id, 1
  FROM (VALUES
    ('Potato',       'Mashed Potato'),
    ('Chili Pepper', 'Chili Stew'),
    ('Wheat',        'Bread')
  ) AS v(crop_name, food_name)
  JOIN stack_template i ON i.name = v.crop_name
  JOIN stack_template c ON c.name = v.food_name
 WHERE NOT EXISTS (SELECT 1 FROM recipe r WHERE r.crafted_stack_template_id = c.stack_template_id);

INSERT INTO food_template (stack_template_id, stat, bonus_percent)
SELECT s.stack_template_id, v.stat, v.bonus
  FROM (VALUES
    ('Mashed Potato', 'maxHp',       10),
    ('Chili Stew',    'attackPower', 10),
    ('Bread',         'crit',         5)
  ) AS v(food_name, stat, bonus)
  JOIN stack_template s ON s.name = v.food_name
    ON CONFLICT (stack_template_id) DO NOTHING;

COMMIT;
