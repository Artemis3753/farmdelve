-- 운영 DB에 한 번 돌리는 파일(2026-12-20, 특성 리뉴얼). 옛 특성 5개와 그 구매 기록을 지우고(환불 없음),
-- 새 특성 12개, 포인트 가격표, player.talent_points를 만든다.
-- 옛 서버와 새 서버는 talent_template의 컬럼이 서로 달라서, 돌린 뒤 곧바로 새 서버를 올린다. 그 사이에는
-- /api/templates가 500이다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-talent-points-2026-12.sql
-- 두 번 돌려도 결과가 같다. 두 번째에는 플레이어가 고른 특성이 지워지지 않는다(옛 컬럼이 있을 때만 지운다).
-- schema.sql의 세 표와 seed.sql의 10번 블록을 그대로 옮긴 것이다.
BEGIN;

ALTER TABLE player ADD COLUMN IF NOT EXISTS talent_points INTEGER NOT NULL DEFAULT 0
  CHECK (talent_points BETWEEN 0 AND 10);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name = 'talent_template' AND column_name = 'gold_cost') THEN
    DROP TABLE player_talent;
    DROP TABLE talent_template;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS talent_template (
  talent_template_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  effect_key TEXT NOT NULL UNIQUE,
  branch TEXT NOT NULL CHECK (branch IN ('single', 'area', 'survival')),
  point_cost INTEGER NOT NULL CHECK (point_cost BETWEEN 1 AND 3)
);

CREATE TABLE IF NOT EXISTS talent_point_template (
  point_number INTEGER PRIMARY KEY CHECK (point_number BETWEEN 1 AND 10),
  gold_cost INTEGER NOT NULL CHECK (gold_cost > 0),
  crop_amount INTEGER NOT NULL CHECK (crop_amount > 0),
  required_tier_cleared INTEGER NOT NULL CHECK (required_tier_cleared BETWEEN 1 AND 20)
);

CREATE TABLE IF NOT EXISTS player_talent (
  player_id INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,
  talent_template_id INTEGER NOT NULL REFERENCES talent_template,
  PRIMARY KEY (player_id, talent_template_id)
);

INSERT INTO talent_template (effect_key, branch, point_cost) VALUES
  ('thrust_execute',        'single',   1),
  ('thrust_crit_rage',      'single',   1),
  ('slam_vs_bleed',         'single',   2),
  ('rage_cheap_slam',       'single',   3),
  ('swing_extends_bleed',   'area',     1),
  ('tilling_bleed',         'area',     1),
  ('spin_momentum',         'area',     2),
  ('bleed_spread',          'area',     3),
  ('pickup_rage',           'survival', 1),
  ('lunch_shield',          'survival', 1),
  ('channel_guard',         'survival', 2),
  ('interrupt_lunch_reset', 'survival', 3)
ON CONFLICT (effect_key) DO NOTHING;

INSERT INTO talent_point_template (point_number, gold_cost, crop_amount, required_tier_cleared) VALUES
  ( 1,  100,  3,  2),
  ( 2,  200,  6,  4),
  ( 3,  300,  9,  6),
  ( 4,  400, 12,  8),
  ( 5,  500, 15, 10),
  ( 6,  600, 18, 12),
  ( 7,  700, 21, 14),
  ( 8,  800, 24, 16),
  ( 9,  900, 27, 18),
  (10, 1000, 30, 20)
ON CONFLICT (point_number) DO NOTHING;

COMMIT;
