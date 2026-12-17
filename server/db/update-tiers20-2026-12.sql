-- 운영 DB에 한 번 돌리는 파일(2026-12-16, 던전 20단·강화 +20). 상한 CHECK를 넓히고 새 문장 둘, 강화 비용 10행,
-- 단 10행, 내림 변환 레시피 둘을 더한다. 있는 행은 고치지 않는다. **서버 배포 직전에** 돌린다 — 새 서버가 +11
-- 비용 행을 읽는다. 옛 서버는 +10에서 스스로 멈추므로 먼저 돌려도 저장 데이터는 안전하다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-tiers20-2026-12.sql
-- 두 번 돌려도 결과가 같다. 처음에는 INSERT 0 2, INSERT 0 10, INSERT 0 10, INSERT 0 2이고
-- 다시 돌리면 넷 다 INSERT 0 0이다.
BEGIN;

ALTER TABLE player DROP CONSTRAINT player_highest_tier_cleared_check,
  ADD CONSTRAINT player_highest_tier_cleared_check CHECK (highest_tier_cleared BETWEEN 0 AND 20);
ALTER TABLE gear_instance DROP CONSTRAINT gear_instance_upgrade_level_check,
  ADD CONSTRAINT gear_instance_upgrade_level_check CHECK (upgrade_level BETWEEN 0 AND 20);
ALTER TABLE upgrade DROP CONSTRAINT upgrade_upgrade_level_check,
  ADD CONSTRAINT upgrade_upgrade_level_check CHECK (upgrade_level BETWEEN 1 AND 20);
ALTER TABLE dungeon_tier_template DROP CONSTRAINT dungeon_tier_template_tier_check,
  ADD CONSTRAINT dungeon_tier_template_tier_check CHECK (tier BETWEEN 1 AND 20);
ALTER TABLE dungeon_run DROP CONSTRAINT dungeon_run_tier_check,
  ADD CONSTRAINT dungeon_run_tier_check CHECK (tier BETWEEN 1 AND 20);

INSERT INTO stack_template (name, max_stack)
SELECT v.name, 99
  FROM (VALUES ('Heirloom Crest'), ('Prize Crest')) AS v(name)
 WHERE NOT EXISTS (SELECT 1 FROM stack_template s WHERE s.name = v.name);

INSERT INTO upgrade (
  upgrade_level, success_rate,
  crest_stack_template_id, crest_amount,
  material_stack_template_id, material_amount,
  gold_cost
)
SELECT v.level, v.rate,
       (SELECT stack_template_id FROM stack_template WHERE name = v.crest_name), v.crest_amount,
       (SELECT stack_template_id FROM stack_template WHERE name = 'Refined Ironroot'), 1,
       v.gold
  FROM (VALUES
    (11, 50, 'Heirloom Crest', 1, 120),
    (12, 50, 'Heirloom Crest', 1, 120),
    (13, 50, 'Heirloom Crest', 2, 120),
    (14, 50, 'Heirloom Crest', 2, 120),
    (15, 50, 'Heirloom Crest', 3, 120),
    (16, 40, 'Prize Crest',    1, 160),
    (17, 40, 'Prize Crest',    1, 160),
    (18, 40, 'Prize Crest',    2, 160),
    (19, 40, 'Prize Crest',    2, 160),
    (20, 40, 'Prize Crest',    3, 160)
  ) AS v(level, rate, crest_name, crest_amount, gold)
ON CONFLICT (upgrade_level) DO NOTHING;

INSERT INTO dungeon_tier_template
  (tier, time_limit, reward_gold, reward_crest_stack_template_id, reward_crest_amount)
SELECT t, INTERVAL '7 minutes',
       round(100 * power(1.08, 3) * power(1.12, 6) * power(1.05, t - 10))::int,
       (SELECT stack_template_id FROM stack_template
         WHERE name = CASE WHEN t <= 15 THEN 'Heirloom Crest' ELSE 'Prize Crest' END),
       5
  FROM generate_series(11, 20) AS t
ON CONFLICT (tier) DO NOTHING;

-- 내림 변환: 높은 문장 1개 → 한 단계 낮은 문장 2개.
WITH missing AS (
  SELECT i.stack_template_id AS ingredient_id, c.stack_template_id AS crafted_id
    FROM (VALUES ('Prize Crest', 'Heirloom Crest'), ('Heirloom Crest', 'Harvest Crest')) AS v(from_name, to_name)
    JOIN stack_template i ON i.name = v.from_name
    JOIN stack_template c ON c.name = v.to_name
   WHERE NOT EXISTS (
     SELECT 1 FROM recipe r JOIN recipe_ingredient ri ON ri.recipe_id = r.recipe_id
      WHERE r.crafted_stack_template_id = c.stack_template_id
        AND ri.stack_template_id = i.stack_template_id)
), added AS (
  INSERT INTO recipe (crafted_stack_template_id, crafted_amount)
  SELECT crafted_id, 2 FROM missing
  RETURNING recipe_id, crafted_stack_template_id
)
INSERT INTO recipe_ingredient (recipe_id, stack_template_id, amount)
SELECT a.recipe_id, m.ingredient_id, 1
  FROM added a JOIN missing m ON m.crafted_id = a.crafted_stack_template_id;

COMMIT;
