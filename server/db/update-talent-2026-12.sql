-- 운영 DB에 한 번 돌리는 파일(2026-12-15, 특성 구매). 새 표 둘과 특성 5행을 만든다.
-- 옛 서버는 이 표를 읽지 않으므로 서버 배포 **전에** 돌린다. 새 서버가 먼저 뜨면 /api/templates와 /api/player가 500이다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-talent-2026-12.sql
-- 두 번 돌려도 결과가 같다. 처음에는 INSERT 0 5, 다시 돌리면 INSERT 0 0이다.
-- schema.sql의 talent_template·player_talent와 seed.sql의 10번 블록을 그대로 옮긴 것이다.
CREATE TABLE IF NOT EXISTS talent_template (
  talent_template_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  effect_key TEXT NOT NULL UNIQUE,
  tier INTEGER NOT NULL CHECK (tier BETWEEN 1 AND 5),
  gold_cost INTEGER NOT NULL CHECK (gold_cost > 0),
  required_tier_cleared INTEGER NOT NULL CHECK (required_tier_cleared BETWEEN 1 AND 10)
);

CREATE TABLE IF NOT EXISTS player_talent (
  player_id INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,
  talent_template_id INTEGER NOT NULL REFERENCES talent_template,
  PRIMARY KEY (player_id, talent_template_id)
);

INSERT INTO talent_template (effect_key, tier, gold_cost, required_tier_cleared) VALUES
  ('brutal_swing_wide',    1, 100, 1),
  ('whirling_slash_wide',  2, 200, 2),
  ('overhead_slam_refund', 3, 300, 3),
  ('tilling_double_rage',  4, 400, 4),
  ('spender_always_crit',  5, 500, 5)
ON CONFLICT (effect_key) DO NOTHING;
