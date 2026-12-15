-- 운영 DB에 한 번 돌리는 파일(2026-12-15, 조합 음식). schema.sql과 seed.sql은 빈 데이터 볼륨에서만 돌아서 이미 떠 있는
-- DB에는 닿지 않는다. 볼륨을 지우면 게스트 저장과 순위 기록이 사라지므로, 표 모양을 고치고 새 행만 더한다.
--
-- 하는 일(전부 한 트랜잭션이라 중간에 실패하면 아무것도 바뀌지 않는다):
--   1. recipe_ingredient 표를 만들고, recipe의 재료 두 칸을 거기로 옮긴 뒤 두 칸을 지운다.
--   2. food_template의 기본 키를 (stack_template_id, stat)으로 바꾼다.
--   3. 조합 음식 셋(Potato Pie · Chili Toast · Spicy Mash)의 스택·레시피·재료·능력치를 더한다.
--
-- **새 서버를 띄우기 직전에** 돌린다. 순서가 중요하다:
--   - 옛 서버는 recipe의 재료 칸을 읽으므로, 이 파일을 돌리면 옛 서버의 /api/templates와 제작이 500이 된다.
--   - 새 서버는 recipe_ingredient가 없으면 같은 곳이 500이다.
--   그래서 둘 사이에 짧은 중단이 생긴다(J 결정: 감수). 파일을 돌린 직후 새 서버를 배포한다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-combo-food-2026-12.sql
-- 두 번 돌려도 결과가 같다(이미 옮겼으면 건너뛰고, 있는 행은 더하지 않는다).
BEGIN;

CREATE TABLE IF NOT EXISTS recipe_ingredient (
  recipe_id INTEGER NOT NULL REFERENCES recipe ON DELETE CASCADE,
  stack_template_id INTEGER NOT NULL REFERENCES stack_template,
  amount INTEGER NOT NULL CHECK (amount > 0),

  PRIMARY KEY (recipe_id, stack_template_id)
);

-- 옛 칸이 남아 있을 때만 옮기고 지운다. 두 번째 실행에서는 칸이 이미 없어서 이 블록 전체가 건너뛰어진다.
-- 옛 칸 이름이 들어 있는 문장은 EXECUTE로 감싼다 — 칸이 없는 DB에서는 그 문장을 해석하는 순간 에러가 나기 때문이다.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'recipe' AND column_name = 'ingredient_stack_template_id'
  ) THEN
    EXECUTE 'INSERT INTO recipe_ingredient (recipe_id, stack_template_id, amount)
             SELECT recipe_id, ingredient_stack_template_id, ingredient_amount FROM recipe
             ON CONFLICT DO NOTHING';
    ALTER TABLE recipe DROP COLUMN ingredient_stack_template_id;
    ALTER TABLE recipe DROP COLUMN ingredient_amount;
  END IF;
END $$;

-- 기본 키를 갈아 끼운다. 이름을 지정해 지우고 같은 이름으로 다시 만들어서, 두 번째 실행도 같은 결과다.
ALTER TABLE food_template DROP CONSTRAINT IF EXISTS food_template_pkey;
ALTER TABLE food_template ADD PRIMARY KEY (stack_template_id, stat);

INSERT INTO stack_template (name, max_stack)
SELECT v.name, 99
  FROM (VALUES ('Potato Pie'), ('Chili Toast'), ('Spicy Mash')) AS v(name)
 WHERE NOT EXISTS (SELECT 1 FROM stack_template s WHERE s.name = v.name);

INSERT INTO recipe (crafted_stack_template_id, crafted_amount)
SELECT c.stack_template_id, 1
  FROM (VALUES ('Potato Pie'), ('Chili Toast'), ('Spicy Mash')) AS v(food_name)
  JOIN stack_template c ON c.name = v.food_name
 WHERE NOT EXISTS (SELECT 1 FROM recipe r WHERE r.crafted_stack_template_id = c.stack_template_id);

INSERT INTO recipe_ingredient (recipe_id, stack_template_id, amount)
SELECT r.recipe_id, i.stack_template_id, v.amount
  FROM (VALUES
    ('Potato Pie',  'Potato',       3),
    ('Potato Pie',  'Wheat',        3),
    ('Chili Toast', 'Chili Pepper', 3),
    ('Chili Toast', 'Wheat',        3),
    ('Spicy Mash',  'Potato',       3),
    ('Spicy Mash',  'Chili Pepper', 3)
  ) AS v(crafted_name, ingredient_name, amount)
  JOIN stack_template c ON c.name = v.crafted_name
  JOIN recipe r ON r.crafted_stack_template_id = c.stack_template_id
  JOIN stack_template i ON i.name = v.ingredient_name
    ON CONFLICT DO NOTHING;

INSERT INTO food_template (stack_template_id, stat, bonus_percent)
SELECT s.stack_template_id, v.stat, v.bonus
  FROM (VALUES
    ('Potato Pie',  'maxHp',        7),
    ('Potato Pie',  'crit',         4),
    ('Chili Toast', 'attackPower',  7),
    ('Chili Toast', 'crit',         4),
    ('Spicy Mash',  'maxHp',        7),
    ('Spicy Mash',  'attackPower',  7)
  ) AS v(food_name, stat, bonus)
  JOIN stack_template s ON s.name = v.food_name
    ON CONFLICT (stack_template_id, stat) DO NOTHING;

COMMIT;
