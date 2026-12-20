# Data Model

Table list for the DoD scope. Each entry says what the table holds. Fifteen
of the eighteen exist with their columns named — the upgrading slice built
seven, the farm slice three, the dungeon slice five. The remaining three get
theirs when their slice arrives.

Last updated: 2026-09-30. Guest player columns added 2026-11-23.

## Naming convention

- `snake_case`, singular, no quoted identifiers. PostgreSQL folds unquoted
  names to lower case, so anything else either gets mangled or forces
  double quotes into every query forever.
- `_template` marks a definition: shared by every player, never changed by
  play, edited only when balance changes.
- `player_` marks per-player data: created and changed by playing.
- Avoid PostgreSQL keywords. `player` is used instead of `user` for exactly
  this reason.

Four column rules, settled 2026-08-27 while naming the first slice:

1. **A primary key is the table name plus `_id`.** Foreign keys then spell
   themselves — a column pointing at `gear_template` is
   `gear_template_id` wherever it appears, so joins can use `USING` and
   nothing has to be renamed on the way.
2. **A prefix has to earn its place.** Keys travel between tables and need
   one; `gold` and `amount` never leave theirs and do not. `base_` is not
   a prefix in this sense — it means "before upgrading", which is why
   `base_attack_power` has it and `upgrade_level` does not.
3. **When a combination can only appear once, the combination is the key.**
   A player holds exactly one row per stackable, so `player_stack` needs no
   id of its own. A player can own two identical scythes at different
   upgrade levels, so `gear_instance` does.
4. **Role prefixes only where a table is referenced twice.** `upgrade`
   points at `stack_template` for both the crest and the refined material,
   so those become `crest_` and `material_` — the one place rule 1 cannot
   apply.

---

## Player and progression

| Table | Holds |
|---|---|
| `player` | Gold, highest tier cleared, and since 2026-11-23 the guest's cookie token (`guest_token`) and when they were last seen (`last_seen_at`). Account details land here later if login is ever added. **No level or XP column** — gear is the only growth axis, and `talent_points` (bought talent points, 0 to 10, 2026-12-20) only widens what can be switched on. **Gold is a column here, not a row in `player_stack`** (2026-08-27): it has no max stack, it does not take a bag slot the way potions do, and upgrading, repairing, and shops all read and write it inside transactions where a join would only add a lock to take. A second currency would be the day to reconsider — the same call made for `recipe`. |
| `talent_template` | One talent: its `effect_key` (the name the client's combat rules look it up by), its branch and its cost in points (2026-12-20). Changed only on a balance patch, like `upgrade`. |
| `talent_point_template` | The price of the nth talent point: gold, the amount of each of the three crops, and the dungeon tier that must be cleared first. |
| `player_talent` | Which talents this player has switched on, one row each; the primary key `(player_id, talent_template_id)` forbids the same one twice. Replaced as a whole on every change. |

## Items

| Table | Holds |
|---|---|
| `gear_template` | The definition of a piece of gear: name, slot (chest / head / legs / feet / weapon), base stats, rarity, which set it belongs to. Base stats are drawn from four: attack power (weapon), health and armor (armor slots), and critical strike (any slot). |
| `gear_instance` | One actual piece of gear in the world: which template it follows, who owns it, its upgrade level. **No durability column** — durability is deferred. |
| `player_gear_slot` | What this player currently has equipped. Five rows per player, one per slot, each pointing at a `gear_instance`. The slot count is enforced by the table shape rather than by application code, so equipping two helmets is structurally impossible. |
| `stack_template` | The definition of anything counted rather than owned individually: crops, seeds, potions, crests, upgrade materials. Name, max stack size. Icons live in the client, not here — an icon carries a shape and two colors, which is a screen concern. |
| `player_stack` | How many of each stackable this player holds. Who, what, how many. |
| `gear_set_bonus` | Per set, what bonus applies at how many equipped pieces. |

Gear is split into template and instance because the two answer different
questions. "A scythe has 50 base attack" is true of every scythe forever;
"this scythe is +7 and belongs to player 1" is true of exactly one object.
Merging them would duplicate the base stats once per owned copy and would
turn a balance change into an update across every row in the game.

**One value follows this rule:** crop growth (from `planted_at`). A stored
copy can end up disagreeing with whatever produced it; a computed one cannot.
Note what this does and does not buy: deriving keeps the *database* honest, not
the client. (Talent points were once planned as a second such value, derived
from `highest_tier_cleared`. Since 2026-12-20 they are bought, so the count is
stored in `player.talent_points`; the points already spent are still derived.)

## Farm

| Table | Holds |
|---|---|
| `crop_template` | How a crop grows: growth duration, what it yields on harvest and how much, and the gold that harvest pays. Not a sale price — there is no shop to sell into (see backlog §4). Points at the `stack_template` rows for its seed and its produce. |
| `player_plot` | One tile of one player's farm: which plot, what is planted in it, and **when it was planted**. |
| `recipe` | One recipe: what it makes and how many. What it burns is in `recipe_ingredient`. |
| `recipe_ingredient` | One ingredient of one recipe: which material and how many. Split out on 2026-12-15, the day the first two-ingredient dishes (Potato Pie, Chili Toast, Spicy Mash) arrived. Refining and the crest conversions are one row each. The primary key `(recipe_id, stack_template_id)` forbids listing a material twice. |
| `food_template` | Which materials are food and what each raises for one run. One row per stat, so a dish that raises two stats is two rows (primary key `(stack_template_id, stat)`). The server uses it to reject a non-food used as food; the client applies the numbers. |

## Dungeon

| Table | Holds |
|---|---|
| `dungeon_template` | The definition of a dungeon. Only one dungeon is in the DoD, but naming it `template` leaves room to add more without renaming anything. |
| `dungeon_tier_template` | Per tier 1-10: the time limit and the in-time clear reward (gold, which crest, how many — added 2026-11-27; the crest tier follows the same 1–4 / 5–8 / 9–10 bands as the time limit). Ten rows, `tier` itself the primary key. The 8% scaling multiplier is **not** a column — one rule produces all ten values, so storing them would mean keeping ten rounded numbers correct by hand. The time limit is the opposite: 5/10/15 minutes is a staircase with no such rule, and where the steps fall is a balancing decision. |
| `monster_template` | Monster definitions at tier 1: health, armor, and the auto-attack's damage and interval. Deeper tiers multiply health and auto-attack damage by the 8% formula; **armor does not scale**, because the multiplier would compound with the damage reduction and push tier 10 past double. **Mechanics are not stored** — the spin, the pools and the volley bind their numbers to behaviour, so they live in code for the same reason skills do. |
| `monster_pack` | Which monsters stand in which pack, and how many: one row per monster type per pack, so eight packs of 32 monsters take 14 rows. `monster_template` says what a monster *is*; this says where it *appears* — the split WoW makes between `creature_template` and `creature`. Pack positions are not stored, since spacing is a fixed 10 tiles and the boss spawns where the last pack dies. The boss is the `monster_template` row with `is_boss` set, and has no row here. A second dungeon would need `dungeon_template` to point at its boss instead. |
| `dungeon_run` | One dungeon run. Ongoing, cleared and failed runs all live here — the leaderboard is this table filtered by status, not a table of its own. Duration is computed from the start and end times rather than stored. |
| `dungeon_drop` | Which gear can drop at which tier, and at what rate. |

## Upgrading

| Table | Holds |
|---|---|
| `upgrade` | The rules for upgrading, ten rows for +1 through +10: success rate, which crest tier, how many, the refined-material cost, and the gold cost. Rates fall from 90% to 75% over +1 to +4, then are 70% for +5 to +8 and 40% for +9 and +10; crest counts run 1-4 within a band and reset when the band changes. |

---

## Columns — first slice (upgrading)

Seven tables. Everything else waits for its own slice.

```
player                            gear_template
  player_id              PK         gear_template_id        PK
  guest_token  (2026-11-23)         name
  last_seen_at (2026-11-23)         slot
  gold                              rarity
  highest_tier_cleared
stack_template                      base_attack_power
  stack_template_id      PK         base_health
  name                              base_armor
  max_stack                         base_crit

gear_instance                     player_stack
  gear_instance_id       PK         player_id           FK ─┐
  gear_template_id       FK         stack_template_id   FK ─┴ PK
  player_id              FK         amount
  upgrade_level

player_gear_slot                  upgrade
  player_id              FK ─┐      upgrade_level               PK
  slot                       ─┴ PK  success_rate
  gear_instance_id       FK         crest_stack_template_id     FK
    (nullable)                      crest_amount
                                    material_stack_template_id  FK
                                    material_amount
```

Notes worth keeping:

- `gear_instance.upgrade_level` and `upgrade.upgrade_level` share a name
  because they are the same idea, but **they are not a foreign key pair.**
  A `gear_instance` starts at 0 and `upgrade` has no row for 0 — the table
  describes the *step from one level to the next*, so it begins at 1.
- `player_gear_slot.gear_instance_id` is the slot's *contents*, not its
  identity: it changes when gear is swapped, and it is NULL for the four
  armour slots at the start. Both disqualify it from the key. A `UNIQUE`
  constraint on it is still worth adding — PostgreSQL permits repeated
  NULLs, so the empty slots are fine, while the same scythe equipped in two
  places at once is not.
- `slot` is a plain value, not a foreign key. Five fixed strings do not
  earn a lookup table.
- Nothing derived is stored: no computed stats, no spent-points total, no
  bag position.
- `player.guest_token` is a `UUID` filled by `gen_random_uuid()`, so no
  insert can forget it, and `UNIQUE`, which also gives the per-request
  lookup its index. A counting id would let anyone guess the next player's
  cookie. `last_seen_at` defaults to `now()` rather than NULL: a guest who
  never comes back must still fall under "unseen for 30 days", and a NULL
  never compares true.
- The five tables that hang off `player` (`gear_instance`, `player_stack`,
  `player_gear_slot`, `player_plot`, `dungeon_run`) reference it
  `ON DELETE CASCADE`, so the guest cleanup is one `DELETE FROM player`.
  The cost is that deleting a player by mistake takes everything with it.
- A new player's starting state (gear, materials, plots, seeds) is the
  plpgsql function `create_player()` in `schema.sql`. The seed and the
  server both call it, so the development player and every guest start
  the same.

## Not in the database

**Damage events.** Seven fields per hit — timestamp, source skill, target,
amount, crit, direct-or-tick, and whether armor applied — but they live in
client memory only. Storing combat logs server-side is deferred; only the
shape had to be settled early, since a DoT tick that loses its source skill
can never get it back.

**Skills.** "Generates 1 combo point" could be stored as data, but "hits a
2x3 area in front of the character and scales its duration with combo
points spent" is program logic. Storing it would still leave the code
branching per skill, so there would be two places to maintain instead of
one. Skills live in code as constants; the database only records which
talents a player picked.

## Open

- Column names for the three tables still unbuilt — `dungeon_drop`,
  talents and set bonuses.
- Whether `stack_template` needs a kind column — potions, crests, seeds and
  materials sit together undifferentiated. Nothing needs to tell them apart
  until consumable key bindings exist, and adding it now would mean fixing
  the list of kinds now.
- Seeds: now confirmed as separate items from produce, so seeds need rows
  in `stack_template` and a link from `crop_template`.
- Drop rates, and what happens on a duplicate drop.
