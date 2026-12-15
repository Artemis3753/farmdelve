-- 운영 DB에 한 번 돌리는 파일(2026-12-15, 강화 템포). 코드는 바뀌지 않아서 서버 배포 전후 아무 때나 돌려도 된다.
--   1. +1~+4의 성공률을 100%에서 90 / 85 / 80 / 75%로 낮춘다.
--   2. 새 게스트의 시작 지급을 Seed Crest 5개, Refined Ironroot 10개로 줄인다. 이미 있는 게스트의 가방은 그대로다.
--
-- 실행(EC2, docs/deploy.md의 방식):
--   docker compose exec -T db psql -v ON_ERROR_STOP=1 -U farmdelve -d farmdelve < server/db/update-upgrade-odds-2026-12.sql
-- 두 번 돌려도 결과가 같다. 처음에는 UPDATE 4, 다시 돌리면 UPDATE 0이다.
UPDATE upgrade
   SET success_rate = CASE upgrade_level WHEN 1 THEN 90 WHEN 2 THEN 85 WHEN 3 THEN 80 ELSE 75 END
 WHERE upgrade_level <= 4 AND success_rate = 100;

-- schema.sql의 create_player()를 그대로 옮긴 것이다.
CREATE OR REPLACE FUNCTION create_player() RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  new_player_id INTEGER;
BEGIN
  -- 1. The player row. Every column has a DEFAULT, so no values are needed.
  INSERT INTO player DEFAULT VALUES
    RETURNING player_id INTO new_player_id;

  -- 2. One real piece per gear definition. It reads the definitions, so new gear
  --    kinds need no change here. upgrade_level defaults to 0.
  INSERT INTO gear_instance (gear_template_id, player_id)
  SELECT gear_template_id, new_player_id
    FROM gear_template;

  -- 3. Make the five slots and put those pieces in them. The slot is a property
  --    of the template, not the piece, hence the JOIN. With no unequip, these
  --    five never go empty.
  --
  --    The WHERE is required: without it the insert would read other players'
  --    gear and hit PK and UNIQUE violations.
  INSERT INTO player_gear_slot (player_id, slot, gear_instance_id)
  SELECT i.player_id, t.slot, i.gear_instance_id
    FROM gear_instance i
    JOIN gear_template t ON i.gear_template_id = t.gear_template_id
   WHERE i.player_id = new_player_id;

  -- 4. A small starting grant: enough for one item to reach +2 before the first
  --    clear. A larger one let a new player upgrade without ever entering the
  --    dungeon. Ironroot is here so the first upgrade does not wait on the farm.
  INSERT INTO player_stack (player_id, stack_template_id, amount)
  SELECT
    new_player_id,
    (SELECT stack_template_id FROM stack_template WHERE name = v.name),
    v.amount
  FROM (VALUES
    ('Seed Crest',        5),
    ('Refined Ironroot', 10)
  ) AS v(name, amount);

  -- 5. Two spare gear pieces in the bag. All five from step 2 are equipped, so
  --    without these the equip screen has nothing to swap in. +3 is for
  --    visibility, not balance: two with the same name are told apart by "+3".
  --    A piece not in a slot is in the bag. Delete this once drops exist.
  INSERT INTO gear_instance (gear_template_id, player_id, upgrade_level)
  SELECT gear_template_id, new_player_id, 3
    FROM gear_template
   WHERE name IN ('Solid Scythe', 'Straw Hat');

  -- 6. 25 empty plots. A plot is a row, so it must exist before planting for
  --    FOR UPDATE to lock it. Both columns NULL means empty.
  INSERT INTO player_plot (player_id, plot_number)
  SELECT new_player_id, n
    FROM generate_series(1, 25) AS n;

  -- 7. Ten seeds per crop. 40 could fill all 25 plots but not with one kind, so
  --    what to plant is a choice. Unlike step 4 this stays: harvests already
  --    return seeds, so it is only the starting capital for the cycle.
  INSERT INTO player_stack (player_id, stack_template_id, amount)
  SELECT new_player_id, stack_template_id, 10
    FROM stack_template
   WHERE name IN ('Wheat Seed', 'Potato Seed', 'Chili Pepper Seed', 'Ironroot Seed');

  RETURN new_player_id;
END;
$$;
