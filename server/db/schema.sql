-- FarmDelve schema: 19 tables. Reasons per table are in docs/data-model.md.
--
-- Run with `npm run db:reset`. It drops and recreates everything, which is fine
-- only while there is no real data to keep.

-- Drop referencing tables first so foreign keys do not block the drops. The
-- function goes first too so CREATE FUNCTION below can reuse the name.
DROP FUNCTION IF EXISTS create_player();
DROP TABLE IF EXISTS player_talent;
DROP TABLE IF EXISTS talent_template;
DROP TABLE IF EXISTS talent_point_template;
DROP TABLE IF EXISTS dungeon_run;
DROP TABLE IF EXISTS monster_pack;
DROP TABLE IF EXISTS dungeon_tier_template;
DROP TABLE IF EXISTS monster_template;
DROP TABLE IF EXISTS dungeon_template;
DROP TABLE IF EXISTS player_gear_slot;
DROP TABLE IF EXISTS gear_instance;
DROP TABLE IF EXISTS player_stack;
DROP TABLE IF EXISTS player_plot;
DROP TABLE IF EXISTS upgrade;
DROP TABLE IF EXISTS recipe_ingredient;
DROP TABLE IF EXISTS recipe;
DROP TABLE IF EXISTS food_template;
DROP TABLE IF EXISTS gear_template;
DROP TABLE IF EXISTS crop_template;
DROP TABLE IF EXISTS stack_template;
DROP TABLE IF EXISTS player;


-- Players. There is no login; every visitor gets a guest player instead. The
-- development player 1 from the seed is a guest made by the same function.
CREATE TABLE player (
  player_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  -- The guest's identity in the cookie. player_id is not used because it is
  -- guessable: changing the cookie from 7 to 8 would edit someone else's save.
  -- With no password this is identification, not authentication — whoever holds
  -- the value owns the save. DEFAULT means no INSERT can forget to make one.
  guest_token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),

  -- When the server last saw this guest. The monthly cleanup deletes guests
  -- older than 30 days by this. It starts at creation so a guest who never
  -- returns is still cleaned up.
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- A column here, not a player_stack row: gold takes no bag slot and there is
  -- only one kind.
  gold INTEGER NOT NULL DEFAULT 0 CHECK (gold >= 0),

  -- Basis of the dungeon entry rule (best clear + 2). 0 means nothing cleared.
  highest_tier_cleared INTEGER NOT NULL DEFAULT 0
    CHECK (highest_tier_cleared BETWEEN 0 AND 20),

  -- Talent points bought so far. Only the count is stored; which talents they are
  -- spent on is player_talent, and the sum of those costs never exceeds this.
  talent_points INTEGER NOT NULL DEFAULT 0 CHECK (talent_points BETWEEN 0 AND 10),

  -- Leaderboard name. NULL until chosen, then the board shows "Guest #<id>".
  -- Duplicates are allowed: without login, impersonation cannot be stopped, and
  -- UNIQUE would bring a 409 and its screen.
  --
  -- setNickname in services/player.ts does the real check. This CHECK is the
  -- last line for writes that skip it. Allowed: letters, digits, complete
  -- Hangul syllables, space, _ and -, 2–16 characters. Lone consonants and
  -- vowels (ㅋ) are out, since splitting into jamo is a common way around
  -- profanity filters. Edge spaces are blocked by comparing with btrim.
  nickname TEXT
    CHECK (nickname ~ '^[A-Za-z0-9가-힣 _-]{2,16}$' AND nickname = btrim(nickname))
);


-- Gear definitions. Shared by everyone; changes only on a balance patch.
CREATE TABLE gear_template (
  gear_template_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,

  -- Five fixed slots, so a CHECK instead of a lookup table.
  slot TEXT NOT NULL CHECK (slot IN ('head', 'chest', 'legs', 'feet', 'weapon')),

  -- Rarity sets the size of the base stats only, not the upgrade cap or which
  -- stats appear.
  rarity TEXT NOT NULL CHECK (rarity IN ('common', 'rare', 'epic')),

  -- All four are integers, crit included (a rating, not a probability; the
  -- conversion lives in code). Default 0 because some slots skip some stats.
  base_attack_power INTEGER NOT NULL DEFAULT 0 CHECK (base_attack_power >= 0),
  base_health       INTEGER NOT NULL DEFAULT 0 CHECK (base_health >= 0),
  base_armor        INTEGER NOT NULL DEFAULT 0 CHECK (base_armor >= 0),
  base_crit         INTEGER NOT NULL DEFAULT 0 CHECK (base_crit >= 0)
);


-- Stackable item definitions: crests, upgrade material, seeds, all together.
-- There is no kind column; nothing needs to tell them apart yet.
-- There is no icon column either. An icon turned out to be a shape, a
-- background color and a picture color, which are screen concerns, so the table
-- in client/src/components/Icon.jsx is the source of truth.
CREATE TABLE stack_template (
  stack_template_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,

  -- How many fit in one bag slot. Not a cap on how many a player may hold.
  max_stack INTEGER NOT NULL CHECK (max_stack > 0)
);


-- One piece of gear a player owns. Two pieces of the same template can have
-- different upgrade levels, hence a separate instance.
CREATE TABLE gear_instance (
  gear_instance_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gear_template_id INTEGER NOT NULL REFERENCES gear_template,

  -- ON DELETE CASCADE so the guest cleanup only has to DELETE the player row.
  -- Without it the child rows would break the foreign key. The same on every
  -- table that references player.
  player_id INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,

  -- Not a foreign key to upgrade.upgrade_level. 0 here is "just obtained"; the
  -- upgrade table starts at 1 because a row is the cost of one step up.
  upgrade_level INTEGER NOT NULL DEFAULT 0 CHECK (upgrade_level BETWEEN 0 AND 20)
);


-- How many of each stackable a player holds. One row per kind, so both columns
-- form the primary key.
CREATE TABLE player_stack (
  player_id INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,
  stack_template_id INTEGER NOT NULL REFERENCES stack_template,

  -- At 0 the row is deleted, so a row of 0 never skews the slot count.
  amount INTEGER NOT NULL CHECK (amount > 0),

  PRIMARY KEY (player_id, stack_template_id)
);


-- What is equipped in each slot. The slot is the row; its content changes.
CREATE TABLE player_gear_slot (
  player_id INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN ('head', 'chest', 'legs', 'feet', 'weapon')),

  -- NULL allowed because the armor slots can start empty. UNIQUE stops one gear
  -- piece from sitting in two slots; PostgreSQL lets several NULLs through, so
  -- several empty slots are fine.
  gear_instance_id INTEGER UNIQUE REFERENCES gear_instance,

  PRIMARY KEY (player_id, slot)
);


-- Upgrade cost table. A row is the cost of going from n-1 to n, so it starts at
-- 1. Rates and costs are balance knobs, hence a table and not code constants.
CREATE TABLE upgrade (
  upgrade_level INTEGER PRIMARY KEY CHECK (upgrade_level BETWEEN 1 AND 20),

  -- Whole percent: every design value is one, and decimals would
  -- raise floating-point worries in the comparison.
  success_rate INTEGER NOT NULL CHECK (success_rate BETWEEN 1 AND 100),

  crest_stack_template_id INTEGER NOT NULL REFERENCES stack_template,
  crest_amount INTEGER NOT NULL CHECK (crest_amount > 0),

  material_stack_template_id INTEGER NOT NULL REFERENCES stack_template,
  material_amount INTEGER NOT NULL CHECK (material_amount > 0),

  -- Charged on every attempt, like the materials. The main gold sink.
  gold_cost INTEGER NOT NULL CHECK (gold_cost >= 0)
);


-- Talent definitions, the same layer as upgrade: a table changed only for balance.
CREATE TABLE talent_template (
  talent_template_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  -- What the client's combat rules look up to apply the talent. A name and not
  -- the id, so the rules do not depend on the order seed.sql inserts rows.
  effect_key TEXT NOT NULL UNIQUE,

  -- The column of the talent window: what kind of fight the talent is for.
  branch TEXT NOT NULL CHECK (branch IN ('single', 'area', 'survival')),

  point_cost INTEGER NOT NULL CHECK (point_cost BETWEEN 1 AND 3)
);


-- The price of each talent point, one row per point, like upgrade. The nth point
-- costs gold and the same amount of each of the three kitchen crops.
CREATE TABLE talent_point_template (
  point_number INTEGER PRIMARY KEY CHECK (point_number BETWEEN 1 AND 10),
  gold_cost INTEGER NOT NULL CHECK (gold_cost > 0),
  crop_amount INTEGER NOT NULL CHECK (crop_amount > 0),

  -- Dungeon tier the player must have cleared (player.highest_tier_cleared).
  required_tier_cleared INTEGER NOT NULL CHECK (required_tier_cleared BETWEEN 1 AND 20)
);


-- The talents a player has switched on. Replaced as a whole on every save.
CREATE TABLE player_talent (
  player_id INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,
  talent_template_id INTEGER NOT NULL REFERENCES talent_template,

  PRIMARY KEY (player_id, talent_template_id)
);


-- ---------------------------------------------------------------------------
-- Farm
-- ---------------------------------------------------------------------------

-- Crop definitions, the same layer as gear_template. What is actually planted
-- is in player_plot.
--
-- Seed and produce both point at stack_template, as separate items (a potato
-- seed and a potato are different rows).
--
-- How many seeds a harvest returns is not here: it is the same for every crop,
-- so it is a code constant and not four identical values.
CREATE TABLE crop_template (
  crop_template_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  seed_stack_template_id INTEGER NOT NULL REFERENCES stack_template,
  crop_stack_template_id INTEGER NOT NULL REFERENCES stack_template,

  -- A duration, so INTERVAL. "When planted" is in player_plot; adding the two
  -- gives the harvest time. TIME_SCALE divides it, and INTERVAL supports both
  -- division and comparison.
  growth_time INTERVAL NOT NULL CHECK (growth_time > INTERVAL '0 seconds'),

  -- How many produce one harvest gives. A balance knob.
  crop_amount INTEGER NOT NULL CHECK (crop_amount > 0),

  -- Gold per harvest, not a sale price (shops were rejected). Always positive:
  -- the rule says every harvest pays a little. player.gold allows 0 because it
  -- is a balance.
  harvest_gold INTEGER NOT NULL CHECK (harvest_gold > 0)
);


-- The current state of one plot. All 25 rows exist from the start and planting
-- and harvesting are UPDATEs.
--
-- Rows are not created and deleted (as player_stack does) because FOR UPDATE
-- cannot lock a row that does not exist. Two requests on the same empty plot
-- would both read "empty" and both INSERT, and the primary key would stop one
-- with a pg SQLSTATE error instead of ours. Always-present rows reuse the
-- upgrade lock pattern.
--
-- "Fully grown" is not stored. It is computed on read from planted_at plus
-- crop_template.growth_time against NOW(); storing it would need constant
-- UPDATEs and leave the DB wrong in between.
CREATE TABLE player_plot (
  player_id INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,

  -- 1-based here, though the screen draws from 0. The client converts once
  -- (i + 1), and the server only ever sees 1–25.
  plot_number INTEGER NOT NULL CHECK (plot_number BETWEEN 1 AND 25),

  -- NULL means empty. Plot expansion is deferred, so 25 is fixed for now.
  crop_template_id INTEGER REFERENCES crop_template,

  -- A moment, so TIMESTAMPTZ. The planting time never changes, so storing it
  -- is safe.
  planted_at TIMESTAMPTZ,

  -- The crop and its time are both set or both empty. One without the other
  -- ("planted, but when?") would make the growth check impossible.
  CHECK ((crop_template_id IS NULL) = (planted_at IS NULL)),

  PRIMARY KEY (player_id, plot_number)
);


-- Crafting recipes, the same layer as upgrade: a table changed only for balance.
--
-- A recipe says what it makes; what it burns is in recipe_ingredient, one row per
-- ingredient. A recipe with two ingredients (Potato Pie) is two rows there, not
-- a second column pair here.
CREATE TABLE recipe (
  recipe_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  crafted_stack_template_id INTEGER NOT NULL REFERENCES stack_template,
  crafted_amount INTEGER NOT NULL CHECK (crafted_amount > 0)
);


-- What a recipe burns. `stack_template_id` is the unrefined Ironroot for the
-- refining recipe; upgrade's `material` is Refined Ironroot. Using one word would
-- blur the before and after of refining.
--
-- The PK also forbids listing one material twice in a recipe. craft.ts spends
-- ingredients in stack_template_id order so two crafts never wait on each other.
CREATE TABLE recipe_ingredient (
  recipe_id INTEGER NOT NULL REFERENCES recipe ON DELETE CASCADE,
  stack_template_id INTEGER NOT NULL REFERENCES stack_template,
  amount INTEGER NOT NULL CHECK (amount > 0),

  PRIMARY KEY (recipe_id, stack_template_id)
);


-- Food: using one on entering the dungeon raises stats for that run. It sits in
-- player_stack like other materials; this table only says which materials are
-- food and what they raise, so the server can reject a non-food used as food.
-- A food that raises two stats (Potato Pie) is two rows.
CREATE TABLE food_template (
  stack_template_id INTEGER NOT NULL REFERENCES stack_template,

  -- Same names as the client's stat bundle (stats.js).
  stat TEXT NOT NULL CHECK (stat IN ('maxHp', 'attackPower', 'crit')),

  -- maxHp and attackPower are multiplied up by this percent; crit adds it as
  -- percentage points to the crit chance.
  bonus_percent INTEGER NOT NULL CHECK (bonus_percent > 0),

  PRIMARY KEY (stack_template_id, stat)
);


-- Dungeon definition. There is one dungeon, so one row, but a table so that a
-- second dungeon is only a new row (dungeon_run already points here).
-- The pack layout is monster_pack's rows pointing here; eight packs would not
-- fit in one row.
CREATE TABLE dungeon_template (
  dungeon_template_id  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL
);


-- Values fixed per tier.
--
-- The 8% compound multiplier (1.08^(tier-1)) is not a column here: one rule
-- yields all ten values, and a table would need ten rounded numbers kept in
-- sync by hand. The time limit is the opposite — 5/10/15 minutes is a staircase
-- with no formula, and where the steps fall is a balance decision, so it is data.
CREATE TABLE dungeon_tier_template (

  -- The tier number is the key. A surrogate key would make dungeon_run hold the
  -- tier twice (its id and the tier), and the DB could not stop them
  -- disagreeing.
  tier  INTEGER  PRIMARY KEY CHECK (tier BETWEEN 1 AND 20),

  -- A duration, so INTERVAL, which compares directly with end_time - start_time.
  -- Bands: tiers 1–4 five minutes, 5–8 six, 9–20 seven.
  time_limit INTERVAL NOT NULL CHECK (time_limit > INTERVAL '0 seconds'),

  -- Rewards for a clear in time. An overtime clear pays half the gold and no
  -- crests; dungeon.ts computes that from these values, since a ratio is a
  -- formula and not a column.
  --
  -- Data for the same reason as the time limit: the crest grade is a staircase
  -- (1–4 Seed, 5–8 Sprout, 9–10 Harvest, 11–15 Heirloom, 16–20 Prize). The
  -- crest is a foreign key, as upgrade points at its material.
  reward_gold INTEGER NOT NULL CHECK (reward_gold >= 0),
  reward_crest_stack_template_id INTEGER NOT NULL REFERENCES stack_template,
  reward_crest_amount INTEGER NOT NULL CHECK (reward_crest_amount > 0)

);


-- Monster definitions: the four trash kinds (swarm, elite A, elite B, ranged)
-- and the boss, one row each.
--
-- Only tier 1 base values. Deeper tiers multiply by tierScale in
-- combat/rules.js, so rows are not duplicated per tier.
--
-- Mechanic timings and damage (spin, ground zones, volleys) are not here: a
-- number tied to behavior still leaves the code branching per monster, so they
-- are code constants like the player's skills. Move speed and aggro radius are
-- the same for every monster, so they are constants too.
--
-- Trash rows are in seed.sql block 15 (provisional values).
CREATE TABLE monster_template (
  monster_template_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,

  -- Health, scaled by the tier multiplier. 0 would be born dead, so it is
  -- blocked; the current health that shrinks in a fight exists only in the
  -- client.
  hp INTEGER NOT NULL CHECK (hp > 0),

  -- Armor; damage reduction is armor / (armor + 1000). 0 is allowed.
  --
  -- It does not take the tier multiplier: scaling armor too would raise damage
  -- reduction and compound with the health multiplier.
  armor INTEGER NOT NULL CHECK (armor >= 0),

  -- Damage of one auto-attack, scaled by the tier multiplier. Melee hits up
  -- close and ranged from afar for the same value; a ranged volley is a
  -- separate mechanic. A single value, not a range, since the backlog's check
  -- formula assumes one.
  auto_attack INTEGER NOT NULL CHECK (auto_attack > 0),

  -- Attack interval. INTERVAL by the "a duration is an INTERVAL" rule, though
  -- unlike time_limit nothing in SQL computes with it (combat runs in the
  -- client). Read it as EXTRACT(EPOCH FROM ...)::float8.
  auto_attack_interval INTERVAL NOT NULL
    CHECK (auto_attack_interval > INTERVAL '0 seconds'),

  -- The boss has no monster_pack row: it appears where the last monster dies, a
  -- rule with no position to store. With two dungeons, make dungeon_template
  -- point at its boss through a foreign key instead.
  is_boss BOOLEAN NOT NULL DEFAULT false,

  -- Holds at range, auto-attacks from there and casts the volley. A column, so
  -- the client does not match on the name.
  is_ranged BOOLEAN NOT NULL DEFAULT false
);


-- Pack layout: which monsters, how many, in which pack. monster_template is
-- "what it is" and this is "where and how many", the split WoW makes between
-- creature_template and creature. One swarm appears in many packs, so the pack
-- cannot be a column on monster_template.
--
-- A row is one monster kind and its count in one pack (the same shape as
-- player_stack). A row per monster would make two swarms in a pack identical
-- rows needing a sequence number.
--
-- Positions are not stored: spacing is a fixed 10 tiles computed from the pack
-- number, and the boss appears where the last pack dies. Both are rules.
--
-- Rows are in seed.sql block 16 (8 packs, 32 monsters, 14 rows).
CREATE TABLE monster_pack (

  -- Which dungeon the pack belongs to; a second dungeon only adds rows
  dungeon_template_id INTEGER NOT NULL REFERENCES dungeon_template,

  -- The pack number, capped at the backlog's fixed 8. If the pack count changes,
  -- change this line too
  pack_number INTEGER NOT NULL CHECK (pack_number BETWEEN 1 AND 8),

  -- Which monster
  monster_template_id INTEGER NOT NULL REFERENCES monster_template,

  -- How many. A row of 0 would mean "none of this monster here", which a missing
  -- row already says (same as player_stack.amount)
  amount INTEGER NOT NULL CHECK (amount > 0),

  -- The same monster twice in a pack would split the count across two rows. The
  -- count is content, not an identifier, so it stays out of the key; otherwise
  -- duplicate rows differing only in count would pass
  PRIMARY KEY (dungeon_template_id, pack_number, monster_template_id)
);


-- One dungeon run. Cleared, failed and in-progress runs all land here. There is
-- no separate leaderboard table: the board is a query over this table filtered
-- by status, and writing the same fact in two places lets them drift apart.
--
-- The server only knows when a run starts and ends; live combat state is not
-- here. Entry eligibility and timing stay on the server.
--
-- There is no duration column: end_time - start_time gives it, and storing it
-- would be one more thing to keep in sync. Overtime is likewise judged against
-- dungeon_tier_template's limit, not stored.
CREATE TABLE dungeon_run (
  dungeon_run_id  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  player_id  INTEGER NOT NULL REFERENCES player ON DELETE CASCADE,
  dungeon_template_id  INTEGER NOT NULL REFERENCES dungeon_template,

  -- Which tier. The CHECK predates dungeon_tier_template; the foreign key came
  -- with that table. Both stay, and the CHECK may now block nothing the key does
  -- not (unverified).
  tier  INTEGER NOT NULL REFERENCES dungeon_tier_template(tier) CHECK (tier BETWEEN 1 AND 20),

  -- Stamped by the server on entry
  start_time  TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- NULL while in progress
  end_time  TIMESTAMPTZ,

  -- ongoing / cleared / failed
  status  TEXT NOT NULL CHECK (status IN ('ongoing', 'cleared', 'failed')),

  -- end_time and status say the same fact ("has the run ended"). Tying them
  -- keeps the DB from holding a contradiction: any status other than 'ongoing'
  -- requires an end_time.
  CHECK ((end_time IS NULL) = (status = 'ongoing'))
);


-- Creates a new player with the starting state (gear, materials, plots, seeds)
-- and returns the player_id.
--
-- A function in the DB because two places need the starting state: seed.sql for
-- development player 1, and the server for guests. The seed is SQL and the
-- server is TS, so only the DB is readable by both; a copy in one would silently
-- drift from the other.
--
-- plpgsql because the new player_id goes into a variable the INSERTs share, and
-- plain SQL functions have none.
--
-- It reads the template tables, so call it after the seed has filled them; with
-- empty templates it quietly makes an empty-handed player.
--
-- One function call runs as one statement, so a failure midway leaves no
-- half-made player.
CREATE FUNCTION create_player() RETURNS INTEGER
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
