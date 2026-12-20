# Design Backlog

Working document. Tracks what is decided, what is still open, and what is
deliberately out of scope. Updated as design sessions go.

Last updated: 2026-11-26

---

## 1. Decided

### Project

- Combat is single-player. No co-op.
- The village shows the other players who are on it, with a name over each
  head (2026-12-05). It was "no multiplayer" until then. Positions only:
  nothing in the village affects a save.
  - Plain WebSocket (`ws`), so reconnecting and dropping dead connections
    are this project's code rather than a library's.
  - The connection lasts only while the village screen is up.
  - A message is sent per step, not on a fixed interval.
  - The server looks the name up itself. Without a nickname it is
    `Guest #n`, as on the leaderboard.
  - One character per player: a newer connection replaces the older one.
- Real-time action combat (player presses skills, builds a rotation).
- Three weapon specializations: Scythe (melee), Crossbow (ranged),
  Watering Can (control / debuffs).
- Stack: React, Node.js/Express, PostgreSQL.
- Leaderboard ranked by highest tier cleared, then by the fastest clear at
  that tier (2026-12-03). It was "fastest tier 1 clear" from 2026-11-26,
  while the scope was tier 1 only and "highest tier" would have tied
  everyone who cleared it.
- No anti-cheat on the leaderboard — accepted as a known limitation.
  Not a commercial release.

### Farm (2026-08-25)

- Plant and harvest only. **No watering.**
- The player operates the farm directly, Stardew-style.
- Four starting crops, one per role:
  - Wheat — cash crop
  - Potato — healing potion material
  - Chili Pepper — damage potion material
  - Ironroot — gear upgrade material
- Growth times, fixed 2026-08-26: **Chili Pepper 5 min, Potato 5 min,
  Wheat 20 min, Ironroot 1 hour.** A short dungeon run refills potion
  materials; Ironroot, the upgrade material, runs on a slower clock.
  The earlier "longest 3–6 hours" estimate is retired.
- Every harvest also yields a small amount of gold. Dungeon completion is
  the main gold source.
- **Seeds are separate items from produce** (2026-08-25), Stardew-style:
  you plant a potato seed and harvest a potato.
- **The field is 5×5 = 25 plots** (2026-09-03). Four crops competing still
  leaves six plots each, and a field given over to Ironroot produces roughly
  one weapon's worth of upgrade material in three hours. A 3×3 field cannot
  run four crops at once, which is what ruled it out.
- **Planting and harvesting are both per-plot**, one POST each (2026-09-03).
  Neither is idempotent — planting into an occupied plot and harvesting an
  empty one are both refused, the same 409 boundary upgrading uses.
- **Harvesting returns seeds** (2026-09-03): one guaranteed, plus an
  independent 20% for one more and 5% for two more. Both can land, so a
  harvest yields one to four seeds — 76/19/4/1 percent — for an expected
  1.3. The rolls were left independent rather than made exclusive
  (2026-09-04): the expected value is the same either way, and the rare
  four is worth keeping. A seed shop was the alternative and would have
  given gold its only sink, but it costs a screen and a purchase API, so
  it is deferred rather than rejected (see §4).
  Because the expectation is above one, seeds stop being the binding
  constraint over time and the real limit becomes plots × growth time.
- Farm plot expansion: deferred (see §4).

### Consumables (2026-08-25)

- Damage potion: +50% damage, **20 second** duration.
- Healing potion: restores ~60% of health.
- Both potions **share one cooldown: 180 seconds.**
- **Potions take bag space and stack to 20 per slot** (2026-08-26). The
  earlier "no carry limit" rule is retired: the bag is 10×3 = 30 slots and
  potions compete with everything else for room.
- Consumables **do not trigger the global cooldown.**

### Crafting (2026-08-25)

- Minimal crafting, three recipes only:
  - 3 Chili Pepper -> 1 damage potion
  - 3 Potato -> 1 healing potion
  - 5 Ironroot -> 1 refined upgrade material
- Reuses the same atomic-transaction pattern as gear upgrading
  (check materials -> consume -> produce, all or nothing).
- **Craft window as built (2026-12-05).** A Craft button in the smithy opens a
  window with one row per row of the `recipe` table; one click makes one batch.
  This first version had only the Ironroot recipe; the two potion recipes were
  put off the same day.
- **Food (2026-12-05).** 3 of a crop make 1 food. The ratio is the potions'; the
  numbers are provisional.

  | Crop | Food | For one run |
  |---|---|---|
  | Potato | Mashed Potato | max health +10% |
  | Chili Pepper | Chili Stew | attack power +10% |
  | Wheat | Bread | crit chance +5 points (not crit rating) |

  - Cooked from the shelter's Cook button. The smithy's window lists only the
    recipes that do not make food.
  - Optional, one per run, picked on the start panel. Try again and Run again ask
    again while any food is held.
  - The server checks that the item is in `food_template` and spends one in the
    transaction that opens the run, so the food is gone even if the run is lost or
    abandoned. The client applies the bonus, since it already runs the combat.
  - The training room and the skill tooltips ignore food.
  - The two potions under Consumables are still not built.
- New guests get 10 Refined Ironroot and 5 Seed Crests (2026-12-15, down from
  40 and 20 of each crest). The old grant let a new player upgrade without
  entering the dungeon; some Ironroot stays so the first upgrade does not wait
  on the farm.

### Gear upgrading (2026-08-26, specified)

- Both **probability and resource cost**, with probability weighted
  **lower** than resource cost as the limiting factor.
- **Maximum +10**, on the same scale as the ten dungeon tiers. Raised to +20
  on 2026-12-16 with tiers 11–20 (see *Tiers 11–20* below).
- Cost and success rate fall into three bands, the same bands as the crest
  tiers and the dungeon time limits:

  | Upgrade | Crest | Crests needed | Refined material | Success |
  |---|---|---|---|---|
  | +1 → +4 | Seed Crest (T1) | 1, 2, 3, 4 | 1 each | 90, 85, 80, 75% |
  | +5 → +8 | Sprout Crest (T2) | 1, 2, 3, 4 | 1 each | 70% |
  | +9 → +10 | Harvest Crest (T3) | 1, 2 | 1 each | 40% |

- **Names settled 2026-08-28.** The three crests are **Seed / Sprout /
  Harvest Crest** — only the adjective changes, so the tier order reads
  without a legend. The refined material is **Refined Ironroot**, which
  keeps its relationship to the raw crop in the name. The starting weapon
  is the **Solid Scythe**.

- The count resets at each band, but the crest tier rises, so the real cost
  keeps climbing. Higher crests only drop in deeper dungeons, which is what
  gates deep upgrading.
- **Crests convert downward only, 1:2 (2026-12-06, ratio raised 2026-12-10).**
  1 Harvest Crest becomes 2 Sprout Crests, and 1 Sprout Crest becomes 2 Seed
  Crests, so a deep clear's reward is never stuck with a band the player has
  already passed. WoW's trade-down is 1:1 (trading up costs 3:1 there), and
  Fellowship has no equivalent that I could find. 1:1 did not work here because
  every clear pays 5 crests whatever the tier: a tier 9 clear traded down gave
  the same 5 Seed Crests as a tier 1 clear. 1:3 was rejected, since one tier 9
  clear would then cover the +1 to +4 Seed cost (10) for 4.5 items. There is no
  upward conversion, because it would let low tiers pay for the deep-upgrade
  gate, and for the same reason the ratio cannot be looped for profit. It is two
  ordinary `recipe` rows, so it appears in the smithy's Craft window and needs no
  new endpoint. In the Craft window a row that yields more than one says so
  (`×2`), the held count is labelled `Owned`, and the crest names are painted in
  the metal of their icon (gold, silver, copper) so these rows stand apart from
  the plain refining rows.
- Every upgrade also spends **one refined material** (5 Ironroot each).
  That is what keeps the farm attached to the headline feature — without
  it, Ironroot and its recipe have nowhere to go.
- **Failure spends the materials and leaves the upgrade level alone.** No
  downgrade, no destruction. Same reasoning as dying in a dungeon: this
  project does not punish.
- **Upgrading costs gold** (decided 2026-09-03, built 2026-12-10): every
  attempt charges **20** for +1 to +4, **40** for +5 to +8 and **80** for +9
  and +10, kept in `upgrade.gold_cost`. Before this, gold arrived from
  harvests and clears and never left. Like the materials, it is spent whether
  the roll succeeds or not. Too little gold is `409 insufficient_gold` and
  nothing is spent. `attemptUpgrade` now locks the player row first (player →
  gear → stack), so two attempts on different gear cannot both pay with the
  same gold.
  - **The amounts are a calculation, not a measurement.** Taking all five
    pieces to +10 is about 74 attempts and about 3,500 gold. The clears that
    pay the crests for it pay about 5,300, so crests stay the binding
    constraint and gold should rarely block anyone.
  - Fellowship also charges gold on top of materials for upgrades. WoW's main
    sinks are repairs and cosmetics, and this project has no durability and no
    cosmetics yet. Cosmetics and a seed shop were considered again and left
    out. Once everything is +10 gold piles up again; that is accepted.
- Stats: `base_stat × (1 + 0.1 × upgrade_level)` — +10 doubles the base.
  Combat uses it since 2026-12-03; see "Gear in combat" under Stats.
- Server-authoritative.
- **Expected cost to +10**, failure rates included: ~12.5 T1 crests, ~14.3 T2,
  ~7.5 T3, and ~15.6 refined materials — roughly **78 Ironroot**. The knob
  to turn when balancing is the 5-Ironroot recipe ratio, not the per-level
  material count.
- **Implementation note: a failed upgrade is not a rollback.** The material
  spend has to commit, or a player retries until it works. Only a database
  error or insufficient materials rolls the transaction back. Failure is a
  normal, committed outcome.
- **The endpoint, settled 2026-08-30.** `POST /api/gear/:gearInstanceId/upgrade`
  with no body — a server-authoritative roll leaves the client nothing to
  send but which item, so it goes in the path. POST rather than PATCH on two
  counts: the call is deliberately not idempotent, and PATCH's shape would
  have the client naming the result.
  - `200 { upgraded, gear, stacks }` whichever way the roll lands. A bad
    roll is still a processed request, and it reports itself as
    `upgraded: false`.
  - `409` when the request is well formed but the state refuses it —
    materials short, or already +10.
  - `404` for gear that does not exist or belongs to someone else, merged
    so that a response cannot confirm an id exists.
  - The body carries the updated gear and both changed stacks, so the
    client never needs a follow-up GET to redraw.

### Grid movement and range (2026-08-25, ranges settled 2026-08-27)

- **The world is grid-based**, like Stardew Valley. Positions are tiles,
  not free coordinates, which keeps range and area checks simple.
- **Meters are gone — every distance is written in tiles.** The 4m / 12m /
  8m figures recorded on 2026-08-24 were borrowed from free-movement games
  and never meant anything on a grid.
- **The Scythe's range is 1**: every adjacent tile, diagonals included.
  Diagonals count as distance 1 because excluding them would leave a
  monster standing at arm's length untouchable, and the player shuffling
  sideways to line up. That is fussiness, not tactics.
- Range 1 draws the same shape as a 3x3 centered on the player, so **the
  elite's spin and the Scythe's reach overlap exactly**: the tile you have
  to stand on to hit is the tile that gets you hit.
- Movement is four-directional while range is eight-directional. Reaching
  a diagonal tile costs two steps, but a monster already standing on one
  can be hit. That asymmetry is worth keeping — it makes stepping sideways
  out of a telegraphed area cheaper than backing away diagonally, so
  *which way to step* is a real choice.
- **Two notations, deliberately kept apart.** Anything centered on a
  character is **range N**; anything projected forward is **N rows ahead**.
  Both would otherwise be spelled "3x3" and mean different shapes.
- Skill shapes in tiles: Brutal Swing covers **six tiles: the player's own
  row of three, and the row of three ahead** (2026-11-30, the author's choice;
  see "Brutal Swing's reach" below), based on facing — the only Scythe skill
  where facing matters. It was three wide by two rows ahead until then. The
  cap of five still means something, because monsters can share a tile now.
  Whirling Slash and Tilling both cover range 1. The tier-1 talent
  `brutal_swing_wide` widens the swing to the player's own row plus two rows
  ahead (3×3, nine tiles); the cap of five and the damage stay (2026-12-15).
  The tier-2 talent `whirling_slash_wide` takes the spin and its bleed to range 2
  (5×5), damage unchanged.
- Crossbow and Watering Can ranges stay open — both are paper-only. Rough
  anchor: ranged wants something near 4-6 for "shoots from afar" to read
  at all against a melee range of 1.

### Dungeon space (2026-09-10)

- **The dungeon is one corridor, nine tiles tall, that scrolls
  horizontally.** The route runs left to right and the camera follows the
  player, who stays centred — so at least seventeen tiles are on screen: eight
  ahead, eight behind, and the player's own. (Written as sixteen until
  2026-09-30; a centred player needs an odd width. Exactly seventeen until
  2026-12-01; a wide window now shows more, see Screen scale.)
- **Movement speed is 2.5 tiles per second** — one step every 0.4 seconds
  (*provisional*, 2026-12-01). It was 2 (0.5 seconds) from 2026-09-30, the
  slowest speed that covers the 10 tiles between packs in the 5 seconds of
  walking the time budget allows; played, it felt slow. A spin's 2-second
  wind-up now leaves room for five steps.
  - **Monsters chase at the same speed, so they got faster too.** Speeding up
    only the player was rejected: in a simulation one way of retreating (two
    seconds away, a half-second turn to swing) took 30 damage per second instead of 41. WoW's default creature speed is 8 to
    the player's 7 in emulator data, a value TrinityCore developers suspect
    is a placeholder; Fellowship's tank guide retreats with a slow or a
    movement ability. Neither was found giving the player the edge for free.
  - **Faster only out of combat was not taken.** Chain pulling is almost all
    combat: a bot pulling two packs at a time saved 2 seconds of walking.
  - Clears from before the change cannot be compared with later ones. The same
    bot cleared in 105.5 seconds instead of 114.6 one pack at a time, and 74.7
    instead of 76.3 two at a time.
- **Every held direction is remembered, newest last (2026-12-01).** The hero
  walks the newest, and releasing it goes back to the one still held, as in the
  village. Only one was remembered until then, so holding right and tapping up
  stopped the hero.
- **The screen's long side had to be the direction of travel.** A vertical
  corridor makes the short side the way forward: nine tiles of warning no
  matter how wide the corridor gets. Turning it sideways doubles that for
  free. This is not a side-scroller — the grid stays top-down, only the
  scrolling changed. (2026-11-19: the art will be drawn in a 3/4 view, like
  Stardew — the rules keep the flat 2D grid, only the sprites are drawn at
  an angle. A true side view was rejected because it would mean rewriting
  the rules and their tests.)
- **The two axes do different jobs.** Left and right is approach; up and
  down is dodging. Movement is four-directional, so the split stays
  readable.
- **Volley range is 8 tiles — the edge of the narrowest view.** Any longer and
  the player is shot from off-screen; any shorter and walking over is
  cheap. WoW settles the same problem the same way: 40-yard abilities
  against a camera that stops at 39.
- The corridor is nine tall and the volley reaches eight, so **no amount
  of sidestepping escapes it.** "Cannot be dodged" describes the geometry,
  not just the rule.
- **The ranged type holds its ground while it can still reach the player,
  and closes when it cannot.** Fellowship does the same — its ranged
  enemies "stay put unless they cannot attack you". A monster nailed down
  for good would hand the player a free answer: walk past 8 tiles and the
  melee follows while the volley switches off, so the bill never arrives.
- **The volley fires unconditionally** — every eight seconds, moving or
  standing, adjacent or far. The alternative, silence while moving, would
  have turned retreating into a way to stall it and made monster movement
  speed a balance number.
- **Pack spacing is 10 tiles and aggro radius is 5.** Spacing has to
  exceed aggro or packs collect themselves and chain pulling stops being a
  decision; aggro has to stay under 8 or everything visible is already on
  its way.

### Dungeon loop and rewards (2026-08-25)

- **The dungeon is called The Fallow Deep** (named 2026-09-14). Fallow ground
  is land deliberately left unplanted, which leaves the question of why this
  ground was left — the same trick the scythe's cooldown plays with Market
  Price Rage, farming vocabulary standing in a fantasy frame. The name lives
  in `dungeon_template`, shows in the run header, and is tied to no code.
- One run is: enter -> clear eight packs -> kill the boss -> rewards.
- **Two words, deliberately kept apart** (2026-09-10). A **pack** is what
  the dungeon places; a **pull** is what the player drags into one fight.
  Eight packs are fixed, but how many pulls a run takes is the player's
  call. Chain pulling is what split them — before it, one pack was one
  pull and the two words meant the same thing.
- **Eight packs of 2–4 monsters each**, along a single horizontal corridor
  that runs left to right. Progress reads as a kill count — `12/20
  monsters`, say — not a percentage. A percentage would only be worth its
  complexity if there were more monsters than the run requires, and on one
  straight corridor there is nothing to route around. A pack counter was
  the earlier plan, but chain pulling would make it jump two at a time.
  (Amended 2026-12-01: the count and its percentage include the monsters pulled but not killed yet,
  and the bar shows those in a lighter, striped segment. The percentage was added with the run
  panel. WoW players get the same preview from addons such as MDT Next Pull Tracker.)
- **A pack of 2–4 cannot fill Brutal Swing's five-target cap on its own.**
  Merging two packs is what reaches five, and nothing is gained past it —
  so the cap is the reward for chain pulling and the brake on it at once.
- **The boss appears the instant the last pack dies, on that spot.**
  There is no boss room to walk to, and killing the boss is what completes
  the run.
- Popping immediately means the boss can begin while the player is at low
  health with the potion still on cooldown. **That is deliberate** —
  managing health and cooldowns through the last pull becomes part of
  playing well. It will read as punishing to some players; accepted.
- Monsters: **four trash types plus the boss.**

  | Type | Role | Mechanic |
  |---|---|---|
  | Melee swarm | Fills out the pack, weak melee, what the AoE eats | none |
  | Melee elite A | **Too much health to melt with AoE** | one |
  | Melee elite B | The same role, told apart by its mechanic | one |
  | Ranged | Attacks from a distance — close it, or ignore it | one |

- Five mechanics in total: one on each elite, one on the ranged type, two
  on the boss. **The swarm type stays plain**, so the pacing has somewhere
  to breathe instead of demanding attention every pull.
- The elites' health is what separates them from the swarm, and it does
  more than that: **the swarm dies to AoE and the elite is left standing
  alone, so every pull turns into a single-target finish.** Both halves of
  the talent tree get used in every pull, not only against the boss.
- **The second elite costs one mechanic and one row of stats, and buys
  variety exactly where the run needs it.** With one elite type, that
  single-target finish is the same fight every time; with two, the
  closing stretch of a pull changes depending on which one is left
  standing.
- The ranged type layers a positioning question on top: walk over and cut
  it down, or eat the damage and keep swinging at the pack.
- **Timed runs, WoW Mythic+ style.** The limit steps up in bands rather
  than rising every tier, so gear and player skill make the same limit feel
  looser as you improve:

  | Tier | Time limit |
  |---|---|
  | 1–4 | 5 min |
  | 5–8 | 6 min |
  | 9–10 | 7 min |

- **The bands were 5 / 10 / 15 minutes until 2026-12-03.** Every tier is
  the same 22-monster corridor, and the first hand-played tier 1 run took
  2:57. Tier 10 monsters have about twice the health, so even without
  upgrades a tier 10 run lands around six minutes (less, since walking does
  not scale). Fifteen minutes would never run out, and the overtime rule
  (no crests) would stop meaning anything at the top. Flat 5 minutes was
  the other option; the author kept a gentle step.

- Clear rewards: gold, plus tiered upgrade materials called **crests**
  (three tiers), modeled on WoW's heroic/mythic crests. Higher crest tiers
  drop only at higher dungeon tiers, which is what gates deep upgrading.
- **Clear reward amounts (2026-11-27, provisional):** an in-time tier 1 clear
  pays **100 gold and 5 Seed Crests**. Five crests take one item from +0 to
  +2 (1 + 2) with two left over, and 100 gold is well above a wheat plot (8
  per 20 minutes), keeping the dungeon the main gold source. The values live
  in `dungeon_tier_template` next to the time limit, because the crest tier
  steps on the same bands. Half of an odd gold reward rounds down.
- **Gold grows with the tier (2026-12-03, bent 2026-12-06):** the reward is
  `100 ×` the monster multiplier, rounded — 8% a tier for tiers 1–4, 12% from
  tier 5: 100, 108, 117, 126, 141, 158, 177, 198, 222, 249. It rises at the
  same rate as the monsters, so the reward keeps pace with the risk; the first
  version kept 8% all the way (100 → 200) and was bent together with the
  monster curve, because gear upgrades are what tiers 5+ demand and their
  cost has to be payable. Every tier still pays 5 crests of its band. The
  values are baked into the table rather than computed in code, because the
  server pays the reward and the server reads the table. A running database
  got the first values from `server/db/update-tiers-2026-12.sql` and the bent
  ones from `server/db/update-balance-2026-12.sql`: the seed only runs on an
  empty data volume.
- **Overtime clears still count**, but pay **50% of the currency and no
  crests at all.** Crests are the deep-upgrade gate, so missing the timer
  costs progression rather than the run itself.
- **Death: show "try again" and nothing else.** No durability loss, no item
  loss, no penalty of any kind. Punishment can be considered later, once
  the loop is actually fun to repeat. Since 2026-12-03 the defeat screen
  also has `Tiers`, which returns to the tier room (see "Starting a
  run").
- **Tier scaling: monster health and damage both rise 8% per tier,
  compounding** (2026-08-26). Tier 10 is therefore 1.08⁹ ≈ **2.0× tier 1**.
  Combat applies it since 2026-12-03 (`tierScale` in `combat/rules.js`): each
  monster's health and auto-attack are multiplied once, rounded, when the
  corridor is set up, and so is the boss's charge, which is a constant in
  code rather than a template value. Health bars read each monster's own
  starting health (`maxHp`), not the template's.
  WoW's Mythic+ compounds 7% per level in its low range and 8–10% higher
  up; 8% was picked because it lands tier 10 at exactly double, matching
  what a +10 upgrade does to a player's stats. The two ceilings line up on
  purpose.
- **The curve bends at tier 5 (2026-12-06, second balance pass).** Tiers 1–4
  keep 8% per tier; from tier 5 it is 12% per tier, so tier 10 is
  1.08³ × 1.12⁶ ≈ **2.49× tier 1**, not 2.0×. The author's aim: tiers 1–4 are
  clearable on skill with no upgrades, and from tier 5 (where Raging starts)
  gear is needed. With the old curve the model said a player on +0 gear
  reaches about tier 6 on skill alone. The risk index below is monster health
  × damage multiplier ÷ (player attack × effective health), with tier 1 on +0
  gear as 1.00 and all five slots at the same level; it is a model, not a
  measurement, and the 2.0 tolerance is a guess to be checked by playing
  tiers 4 and 6 on +0.

  | Tier | +0 | +4 | +8 |
  |---|---|---|---|
  | 1 | 1.00 | 0.49 | 0.29 |
  | 4 | 1.59 | 0.78 | 0.45 |
  | 6 | 2.50 | 1.22 | 0.71 |
  | 8 | 3.93 | 1.93 | 1.12 |
  | 10 | 6.18 | 3.03 | 1.77 |

  So all five slots at +10 no longer cancel tier 10 out (the old design's
  "two ceilings line up"): the last tiers need gear *and* play. WoW's keystone
  rate also differs by range (Blizzard's Season 2 notes: 7% for 2–10, 10% from
  11), which is the precedent for a rate that changes with the tier. Gold per
  clear follows the same bend (see the gold bullet above).
- **Armor does not scale with tier** (2026-09-15). Armor feeds a damage
  reduction, so multiplying it would compound with the health multiplier:
  a tier-1 monster with 100 health and 200 armor has 120 effective health,
  240 at tier 10 with armor fixed, and 280 with armor scaled — about 2.33×
  instead of the 2× that was the reason for picking 8%.
- Players also grow from drops, not just upgrading, so a geared player will
  outpace the curve somewhat in the late tiers. That is intended — it reads
  as "the gear paid off." WoW layers affixes on top of raw scaling to keep
  the pressure on. This said "we have no affixes" until 2026-12-03; see
  *Affixes* below.

### Tiers 11–20 (2026-12-16)

The author chose to take the dungeon from ten tiers to twenty.

- **Gear grows to +20**, three times the base stats. Growing only the monsters
  was not an option: at 12% a tier, tier 20 would be 7.7× tier 1 while a +10
  set is 2×. Rejected: a new gear rarity (drops, inventory and art for the
  same effect), and no new growth (tiers nobody could clear). WoW and
  Fellowship both let difficulty rise past the point where gear rewards stop
  (read in third-party guides, 2026-12-16, not an official source); here the
  new tiers are meant to be cleared.
- **Monsters grow 5% a tier from 11**, so tier 20 is 4.05× tier 1. On the
  risk index above, tier 15 on +15 is 1.40 and tier 20 on +20 is 1.52, against
  1.40 for tier 10 on +10. This is the same unmeasured model.
- **Two new crests**, so a deeper upgrade still needs a deeper clear:
  Heirloom (tiers 11–15, +11 to +15) and Prize (tiers 16–20, +16 to +20).
  Rejected: one new crest, or reusing Harvest, since either lets one shallow
  tier be farmed all the way to +20. They convert downward 1:2 like the others.
- **Numbers (provisional).** Time limit 7 minutes and gold `100 ×` the monster
  multiplier, as before; 5 crests a clear. Each step costs one Refined Ironroot,
  crests 1, 1, 2, 2, 3 across a band, 50% and 120 gold for +11 to +15, 40% and
  160 gold for +16 to +20. On average all five slots from +10 to +20 take about
  113 Refined Ironroot (565 Ironroot).
- **Still open:** the Sanguine affix from tier 15 (the author's choice). The
  second floor of the tier room (doors 11–20) is built, see *The second floor*
  below.
- A running database needs `server/db/update-tiers20-2026-12.sql` once, right
  before the deploy.

### Affixes (2026-12-03)

Both are built (2026-12-04). Fixed per band of tiers, so tiers 1–4 have none:

| Tier | Affixes |
|---|---|
| 1–4 | none |
| 5–11 | Raging |
| 12–20 | Raging, Bursting |

- **Bursting moved from tier 9 to 12 (2026-12-17, the author's choice).** In play it hurt too much at 9, and the author
  judged it harder than the Sanguine affix planned for 15. WoW's own move, found by search: in Dragonflight
  season 2 Blizzard raised the group that holds Bursting and Sanguine from keystone 7 to 14
  ([Wowhead](https://www.wowhead.com/news/weekly-season-2-mythic-affixes-update-explosive-removed-volcanic-returns-332425)).
  12 is the second tier of the second floor, so tiers 9–11 are Raging alone. Rejected: 15 or 16 (a
  seven-tier stretch with one affix, or a jump of two affixes at once) and keeping 9 with only the
  resting rate raised. Any record at tiers 9–11 from before this change was set with Bursting and is not comparable with new ones.

- **Raging:** a monster below 30% health deals double damage. **Bursting:**
  each monster that dies puts a 4-second damage-over-time on the player,
  stacking. Both are WoW affixes that were retired in patch 11.0.2
  ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Mythic%2B_affix), read
  2026-12-03). Both keep their WoW names (the author, 2026-12-04).
- **Raging as built (2026-12-04):** a pack monster at **30% health or less**
  enrages and hits for double until it dies. "Or less" because the wiki says
  "at 30% health remaining". The boss is left out, as in WoW — a doubled
  charge on top of a doubled swing in the last fight would leave little room
  at tier 5. The doubling is applied where every monster hit already meets
  armor, before armor, and rounded once at the end. The monster carries an
  `enraged` flag set the moment its health crosses the line, by a hit or by a
  bleed tick, and that moment records an `enrage` event for the screen's mark
  and sound (added with the effects, below). Which tiers get which affix is `affixesFor(tier)` in `rules.js`, next to
  `tierScale`, so no database change is needed. Until Bursting was built
  the same day, tiers 9–10 returned only Raging, so the start screen never
  named an affix that did nothing.
  - **Screen:** an enraged monster is drawn with a red wash over its sprite
    (half-transparent, so its markings still show). The author chose this over
    a red outline, which would blend into the red health bars and damage
    numbers. A hit's white flash still wins over the red for its 120 ms. The
    start screen shows `Raging` on its own row for tiers 5 and up.
  - **Fellowship** has no matching curse that could be found; the closest is
    an ascension where non-boss enemies explode on death, which is nearer to
    Bursting ([Method](https://www.method.gg/fellowship/fellowship-all-ascensions-and-curses),
    read 2026-12-04). An older WoW season had the bonus at 50% rather than
    100% ([Raider.IO](https://raider.io/news/438-dragonflight-affixes)); this
    project keeps the wiki's 100%.
- **Bursting as built (2026-12-04):** each pack monster that dies, by a hit
  or a bleed tick, adds a stack on the player. The boss is left out, as in
  WoW; its death clears the run anyway. Every second the player takes **1.5%
  of maximum health per stack**, ignoring armor, and the effect ends 4
  seconds after the last death: four ticks for a single kill. One stack is
  6%, so a pack of four killed together costs 24% over 4 seconds. It was 2%
  (8% a stack, 32% for four) until 2026-12-10, when the author found it
  hurt too much in play.
  - **Stacks share one timer** (the author's choice, the older WoW way): a
    new death adds one and restarts the 4 seconds, and the next tick keeps
    its time, the same as a bleed refresh. Separate timers per death were
    the alternative; they need a list and give the screen no single time
    left to show.
  - **A share of maximum health, not a flat number** (the author's choice).
    Better armor would otherwise wear the threat down, and a damage over
    time ignoring armor matches the bleed. The older WoW version dealt
    3.5% of maximum health per tick for four ticks, and a forum post says a
    new kill restarted every stack's ticks
    ([Blizzard forums](https://eu.forums.blizzard.com/en/wow/t/96267));
    patch 9.0.1 switched it to flat damage
    ([Wowhead](https://ru.wowhead.com/news/bursting-affix-nerfed-in-shadowlands-pre-patch-scaling-damage-capped-at-mythic-318769)).
    These two were read as search results, not opened.
    Fellowship's closest curse hits every player for 2% of maximum health
    when an enemy dies and grants a short Expertise buff in return
    ([Method](https://www.method.gg/fellowship/fellowship-all-ascensions-and-curses),
    search result, 2026-12-04). Another guide gives 1.2%
    ([Icy Veins](https://www.icy-veins.com/fellowship/news/dungeon-curses/),
    search result, 2026-12-10); no patch note confirming a change was found.
    The tick ratio, the one-second tick and the 4 seconds are Claude's
    numbers. For the 2026-12-10 nerf the author chose lowering the ratio over
    a 3-second duration, which would also have broken stacks apart sooner.
  - **Resting does not heal while Bursting is on** (the author's choice).
    Without this, killing a whole pack turns resting on at once, and its
    100 a second would cancel most of four stacks' 160. In WoW a damage
    over time pulls a player back into combat when it next deals damage
    ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Out_of_combat)); no
    source saying outright that it stops regeneration was found.
  - Within a tick it comes after the bleed, so a monster the bleed kills
    adds its stack to that tick's damage, and a player it kills does not
    get the queued skill or the auto-attack that tick.
  - **Screen:** the pack's Explosion icon with a red outline sits right of
    the buff, toward the middle column, with the seconds left in the
    middle, the stack count in the corner and the same sweep as the buff.
    The first choice was above the health bar, but the band's height is
    fixed and an icon there would cover the map. The start screen shows
    `Raging` and `Bursting` for the tiers that carry them (Bursting from 12 since 2026-12-17).
- **Effects and sounds (2026-12-04).** The author picked each one from a
  mockup page of pixelfx drafts with the pack's sounds beside them. The
  effects are pixelfx's `exclamation`, `magic-missile` and `burning`,
  copied unchanged and recolored.
  - **Raging:** a red exclamation mark pops over the monster the moment it
    enrages and follows it, with `Alert4`. The red wash stays as the lasting
    sign; the mark says when it happened.
  - **Bursting, on a death:** an ember orb flies from the body to the hero,
    and `Explosion` plays when it lands, 0.82 s later, not at the kill. The
    orb shows where the stack comes from. The rules record a `burst` event
    for each stack, from the monster that died.
  - **Bursting, while it lasts:** orange flames burn around the hero until
    the debuff ends. Each tick plays `Fire3` instead of the usual hurt
    sound, so its damage sounds different from a monster's hit. The flames
    are off once the run is lost or cleared, since the state stops there
    with the stacks still on it.
  - Sounds keep the rule that one moment plays a sound once: a Brutal
    Swing that kills three sends three orbs and one `Explosion`.
- **Why this pair:** they push in opposite directions. Raging asks for a
  fast finish once a pack is low; Bursting punishes killing a whole pack at
  once. Where the two overlap (tier 12 and up) they collide, which is a decision the Scythe's
  area kit does not answer by itself. Raging is also the cheapest mechanic
  to build: one health check on a monster's hit. Bursting reuses the bleed
  tick code, pointed at the player.
- **Rejected pairs:** Bolstering (a death strengthens nearby monsters)
  makes even area damage the right answer, which the Scythe already
  rewards, so it adds little. Fortified and Tyrannical (flat health and
  damage) are the cheapest, but they are the same kind of change as the 8%
  scaling and would barely be felt.
- **How WoW places them** (Midnight Season 1, same source): level 2 a
  helper affix, level 5 a rotating affix, level 7 Tyrannical or Fortified,
  level 10 both, level 12 a death-penalty affix. Patch 10.1.0 spread the
  levels apart to give players time to adjust before new mechanics arrive.
  Our three bands follow the same idea, matched to the crest and
  time-limit bands.
- **Fellowship** keeps fixed difficulty modifiers ("ascensions") apart from
  two random "curses", and every curse comes with a benefit
  ([Method](https://www.method.gg/fellowship/fellowship-all-ascensions-and-curses),
  read 2026-12-03). The random part was not taken.
- **Not rotated weekly**, unlike both games. A playtest lasts days, and a
  leaderboard where conditions change mid-week no longer compares runs.
  Rotation would also need a clock in the code.
- **If time runs out, unfinished affixes are dropped** (deadline
  2026-12-09).

### Pack layout and chain pulling (2026-09-10)

- **Packs are laid out against the player's cooldowns rather than against
  a difficulty curve.** Market Price Rage runs 60 seconds and a pack cycle
  is 30 — 25 seconds of fighting and 5 of walking — so it comes up once
  every two packs. Eight cycles and a 60-second boss land exactly on the
  five-minute limit. (Corrected 2026-09-15: the first version had a pack
  at 40 seconds plus 20 of walking, which no reading fits inside five
  minutes — eight packs at 40 already make 320 seconds.)
- **Which packs get merged is the player's call.** Aggro is 5 tiles
  against a spacing of 10, so dragging one pack into the next is
  deliberate work. Merging is what fills Brutal Swing's five-target cap,
  and it stretches a fight long enough to spend a 60-second cooldown
  inside it, so the reward is throughput and cooldown uptime at once.
- The brake was already written: damage taken is `melee × monsters
  attached` and nothing is gained past five targets, so a third pack
  doubles the danger and adds no damage.
- **Eight packs, 22 monsters** (32 since 2026-12-16, see *Thirty-two monsters*).

  | # | Pack | Count | Paired with the next |
  |---|---|:--:|---|
  | 1 | 2 swarm | 2 | **5** — exact cap, no timers |
  | 2 | 3 swarm | 3 | 6 |
  | 3 | 2 swarm + elite A | 3 | **5** — spin and pools |
  | 4 | 1 swarm + elite B | 2 | **5** — pools and volley |
  | 5 | 2 swarm + ranged | 3 | **5** — one volley |
  | 6 | 2 swarm | 2 | 6 |
  | 7 | 2 swarm + elite A + ranged | 4 | 7 — **three timers** |
  | 8 | 2 swarm + elite B | 3 | — |

- **Sizes vary so that the sums mean something.** Two packs of two fall
  short of the cap; two of four waste three targets. Four of the seven
  adjacent pairs come to exactly five, and finding them is the skill.
- **Pairs can be taken off-beat.** Merging (2,3), (4,5) and (6,7) instead
  of the obvious pairs never puts both elites in one fight — at the cost
  of one extra pull and one extra walk. Note that (4,5) is one of the
  pairs that adds to five, so off-beat is not only for playing safe.
- **(7,8) is the pair §2 warned about** — two elites and a volley at once.
  It stays in the layout because it is now a choice rather than a forced
  pull: the most expensive option on the route, not an unfair one.
- The boss spawns where pack 8 dies and pack 8 carries elite B, **so a
  pool laid in its last seconds is still on the ground when the boss
  appears.** Two existing rules meeting, not a designed moment.

#### Thirty-two monsters (2026-12-16)

With the heals limited the dungeon was still easy: the author cleared tier 6 in 1:53 of its six
minutes. Every pack now holds four, the most the formation has places for.

| # | Pack | Count |
|---|---|:--:|
| 1 | 4 swarm | 4 |
| 2 | 4 swarm | 4 |
| 3 | 2 swarm + 2 elite A | 4 |
| 4 | 3 swarm + elite B | 4 |
| 5 | 3 swarm + ranged | 4 |
| 6 | 4 swarm | 4 |
| 7 | 2 swarm + elite A + ranged | 4 |
| 8 | 3 swarm + elite B | 4 |

- **This gives up the sums to five above.** Any two packs are now eight, so merging no longer has a
  pair that fits the five-target cap exactly. It buys more damage taken, not more targets hit.
- **More kills also mean more pickups**, about 8 a run instead of 5.5.
- **Runs recorded before the change were against 22.** The leaderboard does not tell them apart.
- **One lever only.** Monster health, damage and the time limits are unchanged, so the effect can be
  read by play. It has not been balanced yet.
- A running database gets the counts from `server/db/update-packs-2026-12.sql`.

### Aggro, chase and attacks (2026-11-17)

Writing the first combat code (`client/src/combat/rules.js`) forced a set of
rules the sections above left open. The rules themselves are covered by
tests, listed in `test-plan.md`; the two screen behaviors, "Try again" and
the click to target, were checked by hand in the browser instead. WoW and
Fellowship were checked first; what they gave is noted per rule, and it comes
from community wikis and guides, not official documents.

- **Aggro is per pack, and the radius is a square.** One monster inside the
  radius pulls its whole pack. Radius 5 is the larger of the horizontal and
  vertical tile difference — the same ruler as "range N" in Grid movement,
  so closing in diagonally costs the same as closing in straight. A pack is
  what the dungeon places and a pull is what the player drags, and the
  five-target arithmetic above assumes a pack arrives together. WoW's social
  aggro pulls only some mob types together; Fellowship guides describe
  pulling a whole pack with area skills.
- **Monsters chase at the player's speed and never give up.** One tile per
  four ticks (five until 2026-12-01), every chasing monster on the same beat,
  and no leash. Equal speed means monster movement adds no balance number, which is what the
  volley rule was written to avoid. A leash that ever fires has to be
  measured from the spawn, and by rough count a two-pack pull needs about
  6–8 tiles of it and a three-pack pull about 15, so a short leash would turn
  the three-pack pull from "the most expensive option" into an impossible
  one. WoW's instance trash generally has no leash; no Fellowship source on
  leashing was found. One consequence: walking away does not escape melee
  monsters, who follow at the same pace.
- **Monsters stop within range 1 and hit on contact.** Range 1 includes
  diagonals, as it does for the player. The first swing lands the tick a
  monster arrives, then one swing every two seconds, each monster on its own
  timer so a pack does not hit in one burst. The timer keeps running while a
  monster is out of range, so stepping away and back neither dodges nor
  refreshes a swing. Damage is the 10 / 20 / 20 / 10 from Tier-1 numbers.
  WoW's auto-attacks stop out of range and resume in range; whether a mob's
  first swing is immediate was not found, so landing it on contact is our
  choice.
- **Defeat stops combat.** At 0 health everything freezes and the screen
  offers "Try again", which rebuilds the corridor at full health. That is
  the Death rule above: no penalty. A Fellowship guide says death costs only
  time.
- **Targeting is a click.** The player clicks a monster to make it the primary
  target, and clicking it again clears it. Any monster can be selected at any
  distance; range matters only when swinging. The spec note treats "no target
  selected" as a real state and says targeting is not optional for the
  bleed-spreading build, so nothing is picked automatically at the start. No
  usable source on target selection was found for either game.
- **Auto-attack numbers are provisional.** It hits the target only, inside
  range 1, the tick it arrives and then every two seconds — "medium" weapon
  speed, given the value 2 s. Damage is **40 per hit**: attack power 10 (the
  placeholder scythe) times a coefficient of 4. Armor reduces it by
  `armor / (armor + 1000)` and the result is rounded to a whole number, so a
  250-armor elite takes 32. Skills will be fitted to the 100 DPS anchor later;
  with auto-attacks alone a two-rat pack takes about 100 seconds and costs
  about 750 health, so the pack-cycle time budget does not hold until skills
  exist.
- **A kill removes the monster and passes the target on.** At 0 health or
  below a monster is removed. If it was the target, the nearest monster that
  already has aggro becomes the target (square distance, ties to the lower
  id), and if none has aggro there is no target. Idle monsters are never
  picked, so finishing one pack cannot wake the next.
- **Order inside a tick:** the player moves, the monsters chase, the monsters
  hit, a remembered skill fires, then the player's auto-attack swings. A
  monster about to die still lands its last hit, and a player killed that tick
  casts and swings nothing.

### Skills, Rage and the GCD in code (2026-11-17)

The first slice of the skill kit is Furious Thrust on key 1, with the Rage bar
and the GCD. The rules are covered by tests (F1–F10 in `test-plan.md`); the
skill bar and the Rage bar were checked by hand in the browser.

- **A press in the last 3 ticks of the GCD is remembered.** It casts on the
  tick the GCD ends, the latest press wins, and an earlier press is dropped.
  Ticks are 0.1 seconds and the browser timer jitters, so without a window a
  slightly early press would be thrown away and a one-second rotation would
  feel stiff. WoW has the same idea in its spell queue window (0–400 ms,
  from a community guide); no Fellowship source on the GCD or an input queue
  was found. Three ticks, 0.3 seconds, is a placeholder to be felt out.
- **The skill slot lights up when a press would be accepted**, three ticks
  before the GCD ends, not when it is over. Lit only after the GCD, it taught
  players to press when it lit and lose their reaction time on every cast:
  measured at about 0.1–0.14 s of a 1.0 s cycle, mashing out-paced pressing
  once per GCD by 10–14%. Lit three ticks early, pressing when it lights
  gives the same pace as mashing (about 1.0 s per cast).
- **A skill that cannot be used costs nothing.** With no target, or a target
  beyond range 1, there is no damage, no Rage and no GCD. A remembered skill
  that has become unusable when the GCD ends is dropped the same way.
- **Furious Thrust hits for 80** before armor, with the same armor rule as the
  auto-attack, and adds 1c. The number is fitted to the anchor: 80 per second
  from the skill plus 20 from the auto-attack is the base DPS of 100, which
  kills a 1000-health rat in 10 seconds, matching the swarm phase in Tier-1
  numbers. It stays provisional until the spender and the area builder exist,
  since the rotation mix will move it.
- **Rage is whole units, capped at 5c, and does not decay.** The backlog has no
  rule for Rage out of combat, so it does not fall for now, and with no spender
  built it simply sits at 5c. Whether Rage should decay out of combat is open.
  (Overhead Slam now spends it, see below; the decay question is still open.)

### Overhead Slam in code (2026-11-17)

The single-target spender is on key 3 (slot 3, so slot 2 stays empty until Brutal
Swing). It is covered by tests F11–F18 and was checked by hand in the browser. The
spec said only "damage scales with the points spent on a smooth curve, numbers TBD".

- **It spends every whole point held and needs at least 1c.** That is the existing
  rule (spenders consume whole points, a leftover half point stays on the bar). With
  no target, a target beyond range 1, or under 1c, nothing happens and the GCD is not
  spent, the same as Furious Thrust. A remembered Slam reads the Rage held when it
  fires, not when the key was pressed.
- **Damage is `200 × n^0.6` before armor** for `n` points spent, rounded: 200, 303,
  387, 459, 525 for 1c to 5c. The curve is concave on purpose: each extra point adds
  less than the one before.
- **Why concave.** A cycle of `n` Furious Thrusts and one Slam takes `n + 1` GCDs, so
  what matters is damage per GCD, `(80n + slam(n)) / (n + 1)`. With this curve that is
  140, 154, **157**, 156, 154 for 1c to 5c: the best use is around 3c, and waiting for
  5c costs about 2%. The spec asks that holding for 5c should not always be the right
  call. A straight line would fail that. WoW's Eviscerate is roughly a base plus a
  fixed amount per point, and the community analyses found a 5-point finisher is the
  most efficient one, with 4 points used only to avoid wasting a builder at the cap.
  The options shown were this curve, a straight line (120 per point, 5c best at 167
  per GCD) and a square-root curve (2c best at 195, 5c clearly worse); the author
  chose this one. No Fellowship source on combo-point scaling was found, so that half
  of the comparison is missing.
- **Effect on the base DPS.** Pressing only Furious Thrust is still the anchor of 100
  DPS. A 3c cycle gives about 157 per GCD plus 20 from the auto-attack, about 177 DPS.
  The numbers are provisional placeholders (the balance numbers are the assistant's
  recommendation for the author to adjust).
- **Still open:** the 5c-rewarding talents (tier 3a refund and tier 5a always-crit)
  may tilt the choice back toward 5c. That tension was already listed under the talent
  tree and is not settled by this curve.
- **Tier 3a built (2026-12-15):** `overhead_slam_refund` gives back 2c when Slam is
  spent at the full 5c; 1c to 4c get nothing and the damage is unchanged. It is a
  fixed condition, not a chance: WoW's Ruthlessness rolls 20% per point spent for a
  combo point, and no source was found for an Eviscerate refund. At the current
  numbers (Thrust 50, Slam 700, auto-attack 20 per GCD) the cycle goes from five
  Thrusts and a Slam (178 per GCD) to three and a Slam (232), about +30%; a 1c refund
  would be +12%. The author kept 2c from the spec; the value is one constant to
  revisit in the balance pass, with all five talents owned.
- **Tier 5a built (2026-12-16):** `spender_always_crit` makes Overhead Slam at the full
  5c always crit; 1c to 4c roll as usual. Only Slam: Whirling Slash's channel ticks
  and bleed keep their own rolls (the author's choice among three scopes). The
  forced crit still draws once from the seed and overrides only the result, so the
  random sequence is the same with or without the talent; without a seed it crits
  with no draw. No WoW or Fellowship source for a guaranteed crit at max combo
  points was found: Between the Eyes and Cold Blooded Killer only raise the chance.
  A 5c Slam goes from 70 AP (about 73 on average at 5% crit) to 140 AP, about +90%,
  and the step from 4c (56 AP) to 5c goes from 1.25x to 2.5x. That breaks the smooth
  curve above, and together with 3a it makes holding to 5c close to the only
  right play. The spec note's open question (3a and 5a both reward 5c) is settled
  only as "built as written"; weigh it in the balance pass.

### Spender weight (2026-12-05)

- **The problem, from play** (the author): after four Furious Thrusts and a 4c Slam the damage
  meter showed the builder and the spender nearly level. With `200 × n^0.6` a 4c Slam was 459
  against 320 from its builders, the 4th point added only 72 (less than the 80 of the Thrust that
  made it), and 1c to 5c were within a few percent per GCD.
- **Now:** Overhead Slam is `140 × n` (140 to 700) and Furious Thrust 50 (was 80). A 4c cycle is
  200 from builders and 560 from the Slam. The 5c cycle is about 158 per GCD, close to the old
  best of 157, so monster health was not changed. This replaces the numbers and the concave curve
  in *Overhead Slam in code*.
- **Given up:** the spec note's line that holding for 5c should not always be right. 5c is now the
  best use (4c loses about 4%, 3c about 10%). With only the curve, a payoff for pooling and that
  line could not both be had. Spenders at 1c and 2c are weaker than before.
- **Compared:** WoW's Eviscerate and Fellowship's Queen's Fang (Mara) both grow by a fixed amount
  per combo point. Neither game's builder-to-spender damage share was found. Offered besides this:
  60 with 130 per point and 40 with 150 per point.
- **The area skills followed:** Brutal Swing 40 → 25, keeping "half a Furious Thrust", and Whirling
  Slash 90 → 100 per spin, so that three swings and a 5c spin on four enemies stay about level
  (405 → 408 per second, bleed included).
- **Not played yet** after the change. Auto-attack, bleed and the cooldowns are as before.

### Sharing tiles, auto-facing and Tab (2026-11-30)

Monsters no longer block each other or the player. This replaces the rules
in C7, B4 and B10 (seam M).

- **The problem.** With one monster per tile, the front row of a pack stood
  in the way and the rows behind it waited. Simulated on the real packs
  (7+8 and others, standing still and after walking away), only three
  monsters ever came within range 1, however many were pulled, so
  Whirling Slash always hit three. `SPIN_TICK_DAMAGE` 90 was tuned for four.
- **Monsters overlap freely** (the author's choice). On the same runs the
  channel went from 3 targets to between 6 and 8. Rejected:
  - *Use empty tiles first, then overlap:* after a walk, only 4 of 7 stood
    in Brutal Swing's area, against 7.
  - *Walk around to surround the player:* the channel reached 4, and Brutal
    Swing dropped from 6 to 4.
  - *Brutal Swing on all eight tiles around the player:* the cheaper
    alternative noted on 2026-11-27. Measured while monsters still blocked
    each other, it hit 3 instead of 6.
- **Piles spread out beside the player** (the author's choice, the rule
  proposed by Claude). On each chase beat, a monster at range 1 on the
  player's left or right steps one tile up or down, to a tile with at least
  two fewer monsters. A pile of 7 on one corner thins to 4 on a tile,
  and every monster of a side pile still stands in Brutal Swing's area.
  Spreading all the way around the player was rejected: in simulation the
  swing then hit only 1 of 7 in some setups. **Straight above or below the
  player, monsters stay piled**: spilling them through the corners cost
  the swing in the same way. A 2019 forum post recalls old WoW mobs fanning
  out instead of standing on one spot (a player's memory, not Blizzard); no
  current official source was found.
- **The player walks through monsters** (the author's choice). That
  takes away the old way to aim, since a direction key now walks. No source
  on WoW's collision between a player and a mob was found.
- **Brutal Swing turns the player toward the selected target** (the
  author's choice). It does not turn when the target is already in the
  area, so a chosen facing is kept. Otherwise the larger axis decides and
  a tie goes sideways. With no target the facing stays. Other skills never
  turn the player. A whiff is now mostly a target more than two tiles away.
- **Its area includes the player's own tile** (the author's choice), or a
  monster overlapping the player could not be hit. The cap of five stays.
- **Tab cycles the target** (the author's choice): the nearest first, then
  the next nearest, then around again. Range 8, the half-width of the
  screen. Aggro is ignored, and selecting a pack does not wake it.
- **What the comparison found.** WoW lets nameplates overlap, stack or
  spread, as a setting (warcraft.wiki.gg, `nameplateMotion`), so stacked
  bars are a screen feature. A 2010 Blizzard post says mobs reposition as
  soon as the tank moves, because slow repositioning would leave them
  unable to hit. WoW's Whirlwind also hits behind the player and deals
  reduced damage past five targets. For Fellowship only guides were found
  (Helena's and Meiko's grouping abilities), nothing on how its enemies
  overlap. No source for WoW mob-to-mob collision was found.
- **Effect on difficulty.** More monsters attack at once: packs 7 and 8
  together deal 45 a second, so 2000 health lasts about 44 seconds. The
  tier-1 numbers were not changed. Clear times from before this rule are
  not comparable with later ones.
- **Open:** after playing it, the author found it not bad but still missing
  something. What is missing has not been named yet.

### Brutal Swing in code (2026-11-17)

The area builder is on key 2 (slot 2). It is covered by tests F19–F26 and was checked by
hand in the browser. The screen shows the six tiles it would hit as a dashed outline, so
the player can see why facing matters.

- **Area and cap, as the spec had them** (the area changed on 2026-11-30, see below). Six tiles: three wide, two rows ahead, in the
  direction the player faces. At most 5 enemies are hit. Each enemy hit adds 0.5c.
- **One hit is 40 before armor**, half of Furious Thrust. That is the "AoE efficiency 0.5"
  from Tier-1 numbers: two enemies hit equal one Furious Thrust in damage and in Rage, which
  is the break-even point the spec asks for. Five enemies are 200 damage and 2.5c in one GCD.
- **It always fires** (the author's choice, 2026-11-17; since 2026-11-30 it also turns toward
  the target, see above). With nobody in the area it hits
  no one, adds no Rage and still spends the GCD. Every other skill costs nothing when it
  cannot be used; Brutal Swing has no unusable state, so a wrong facing is paid for with a
  GCD, which is what gives facing a cost. The alternatives shown were "fires only if at
  least one enemy is in the area" and "needs the selected target inside the area". No
  source for either was found: a WoW search on the area builder gave no rule for firing at
  nothing, so this follows the author's reasoning and not a comparison.
- **Which five, when six stand in the area** (the author's choice): the selected target
  first if it is inside the area, then the nearest to the player, then the lower id. Monsters
  can share a tile since 2026-11-30, so this matters in any merged pull. Enemies killed by the swing still count for Rage. The
  target moves on only if the target itself died; a swing with no target selected does not
  select anything.
- **WoW and Fellowship, as far as searches found:** WoW's Subtlety area builder (Shuriken
  Storm) makes 1 combo point per target, centered on the caster within 10 yards, so it has
  no facing; it had a target cap earlier, and now reduces damage past 8 targets (Wowpedia).
  WoW's cleave-type effects are directional (a community wiki lists a 70° angle centered on
  the target). A Method guide for Fellowship's Mara recommends her area builder from about 3
  targets, with the single-target builder for 1 or 2; no Fellowship source on its shape was
  found. Brutal Swing is closer to a WoW cleave in shape and breaks even at 2 targets, not 3.
- ~~Pressing a direction key toward a monster turns the player in place.~~ Replaced on
  2026-11-30: the player walks through, and the swing turns by itself.
- **Still open:** the tier-1 talent that widens the area to three rows is not built. No
  hit feedback yet: nothing on screen shows a swing that missed or how many it hit.

### Brutal Swing's reach (2026-11-30)

The author asked to bring the swing in from two rows ahead to one, plus the
player's own row: six tiles, all within range 1, instead of seven with two
rows of reach.

- **Why.** Measured with the real rules, monsters that cannot die, packs 7 and
  8, one swing per GCD at the nearest monster, 20 seconds:

  | Situation | Two rows ahead | Own row + one ahead |
  |---|---|---|
  | Standing still | 4.60 hit per swing | 4.45 |
  | Walking through, then standing | 4.55 | 4.60 |
  | Walking back and forth | 4.00 | 4.55 |
  | Retreating the whole time | 4.00 | 0.55 |

  Standing fights barely change, because monsters stop one tile away. The
  first swing at an approaching pack can now hit nobody.
- **Retreating was nearly free damage.** A chaser stays two tiles behind a
  walking player and rarely attacks, but the swing reached it. With real health
  over 33 seconds, two rows killed four of seven and the new area killed one;
  the player took 130 damage either way.
- **A target beside the player no longer turns the player**, since it is already in the area.
- **Where the numbers may mislead:** the script always targets the nearest
  monster. A player would turn toward the bigger pile.
- **WoW and Fellowship, as far as a search found:** WoW's Revenge is a
  melee-range arc at every enemy in front, with reduced damage past five
  (Warcraft Wiki). That is the same shape of idea, front only and in melee
  range. Its exact distance was not found, and nothing was found on the area
  of a Fellowship skill.
- **Alternatives shown:** own row plus two rows ahead (nine tiles; it keeps the
  retreat hole), and leaving it as it was.
- **The nine tiles came back as a talent (2026-12-15).** `brutal_swing_wide`
  gives the player that shape, so the retreat hole returns for those who buy
  it. Accepted as the talent's price; revisit in the balance pass if
  retreating chasers die too easily. The spec's "plus a damage increase" was
  left out: the playtest said the game is already too easy.
- **`whirling_slash_wide` has the same side effect (2026-12-15).** Every monster
  chases to range 1, so range 2 adds almost nothing to a standing player. It
  pays off when retreating, since a chaser trails two tiles behind. Measured
  with the real rules, four rats, 60 ticks, average number in range:

  | Player | Range 1 | Range 2 |
  |---|---|---|
  | Standing | 3.95 | 4.00 |
  | Retreating | 1.00 | 3.00 |

  The channel does not root the player, so the talent buys spinning while
  walking away. Accepted for both the channel and the bleed (the author's
  choice); with the wide swing it makes kiting strong, so revisit in the
  balance pass. Searched WoW: no talent that widens Whirlwind's radius was
  found, only damage and target-count talents; nothing was found for Fellowship.
- **`tilling_double_rage` breaks the "always two swings" arithmetic inside the
  rift (2026-12-15).** Brutal Swing's Rage per target doubles while the player's
  own tile is in Tilling's rift, so 5 targets give 5c in one swing, against 2.5c
  outside. Rage per swing for 1 to 5 targets: 0.5, 1, 1.5, 2, 2.5c outside and 1,
  2, 3, 4, 5c inside. The author chose the plain doubling with no per-swing cap
  (the alternative capped the gain at 2.5c, which made the doubling vanish from
  3 targets up). On a five-target pack a swing plus a Slam is about 412 damage
  per GCD against 317, about +30%. It overlaps with `overhead_slam_refund`: a 2c
  refund followed by a 5-target swing hits the 5c cap, so part of it is wasted.
  WoW had a close precedent and dropped it: Rapid Decomposition gave Runic Power
  only inside Death and Decay and lost it in Battle for Azeroth, while Cleaving
  Strikes (more Heart Strike targets inside Death and Decay) still exists. Revisit
  `RIFT_RAGE_MULTIPLIER` in the balance pass.

### Whirling Slash in code (2026-11-17)

The channeled area spender is on key 4 (slot 4). It is covered by tests G1–G12 and was
checked by hand in the browser. The bleed was split off and built the next day: see "Whirling
Slash bleed in code" below. This section describes the channel and the heal as they were built first.

- **As the spec had it.** It spends every whole point held (at least 1c, a half point stays),
  needs no target and starts even with nobody in range 1, channels 0.7 s per point, and hits
  every enemy within range 1 (diagonals included, no cap). The range is checked again on every
  tick, so walking out wastes the tick and walking back resumes it. The player can walk during
  the channel, the channel cannot be interrupted, and when it ends the player heals 20 if at
  least one tick connected.
- **One tick per point, every 0.7 s** (the author's choice). The tick interval was the open item
  from Non-blocking, and it equals the per-point duration, so `n` points are exactly `n` ticks.
  The alternatives shown were a tick every 0.5 s (ticks per point 1, 2, 4, 5, 7, uneven, with the
  tail of the last 0.2 s dropped) and a tick on every game tick (35 ticks at 5c). A coarser tick
  means a step out of range costs a whole point of damage, a finer one is gentler on walking.
  For the tier-2 talent that spreads the bleed to two targets per tick, this gives at most 10
  targets over a 5c channel, between the 6 to 8 of one-second ticks and the 14 of half-second ticks
  the earlier note counted.
- **WoW and Fellowship, as far as searches found:** WoW's Rupture bleed ticks every 2 s and lasts
  `points x 2 + 6` s in the Cata-era formula (a community source), and a typical channel such as
  Mind Flay ticks every 0.75 s. Ordinary WoW channels need the caster to stand still and moving
  cancels them, so letting the player walk is the opposite choice, taken from the spec. Fellowship's
  Mara has a bleed with 3 s ticks, but her area spender is not a channel, so no channeled finisher
  was found to compare with.
- **The channel holds the GCD until it ends** (the assistant's decision, stated before the cases
  were approved). The GCD becomes `max(1 s, 0.7 s x points)`, so 1c still holds the normal 1 s.
  "No other skill during the channel" then follows from the GCD with no separate rule, and a press
  in the last 3 ticks is remembered and fires after the final tick, as for any skill.
- **Within one tick:** monsters hit, the channel ticks, a remembered skill fires, the auto-attack
  swings (the bleed ticks were added after the channel on 2026-11-18). The auto-attack keeps
  swinging during the channel, because it does not use the GCD.
- **Numbers (balance, provisional):** 90 per tick per enemy since 2026-11-27 (it started at 40,
  the same as one Brutal Swing hit; see "Buff direction decided" below). The completion heal of 20
  is the figure already in the healing table, 3% of the potion's 600. A 5c channel is 450 to every
  enemy in range over 3.5 s, so four rats around the player take 1,800 in total, against one
  Overhead Slam's 525 on one enemy.
- **Still open:** whether the heal should be larger once the channel has a real cost, and
  feedback for a channel that hit nothing.

**Removed 2026-12-10:** Whirling Slash no longer heals (the author's choice). The channel,
its damage and the bleed are unchanged. Resting is now the only way health comes back; the
heals described elsewhere in this file as part of this skill are history.

### Whirling Slash bleed in code (2026-11-18)

The bleed rides on the channel and goes to the primary target, as the spec had it. It is
covered by tests H1–H15 and was checked by hand in the browser. The monster state has a
`bleed` field, `null` or `{ endTick, nextTickTick }`.

- **When it is applied** (the author's choice): on the press, if the selected target is within
  range 1. With no target, or one out of range, no bleed is applied and the channel, its area
  damage and its heal happen as before. The alternatives shown were applying it when the channel
  ends (a long channel delays the bleed by up to 3.5 s) and on the first tick that hits the target
  (it needs a state for "which tick was first"). The cost of the press rule is that range is
  checked once, so a target that walks away after the press keeps the bleed.
- **Duration** (the author's choice): 4 s plus 2 s per point spent, so 1c is 6 s and 5c is 14 s. The
  alternative was a fixed 12 s, which would make 1c and 5c equal and reward saving Rage for nothing.
  The shape is the same as WoW's Rupture and Fellowship's Mara, where the combo points lengthen the
  bleed. The 4 s and the 2 s are Claude's recommendation.
- **Tick** (Claude's recommendation, provisional): every 2 s for 50, ignoring armor (the Stats rule).
  5c is 7 ticks, 350, which on top of the 200 from the channel puts about 550 on the primary target,
  close to one Overhead Slam's 525. The area damage and the heal come on top of that.
- **Refreshing a bleeding target follows the pandemic rule** (the author's choice, and the rule
  already in Combat rules): the new end is now plus the new duration plus the smaller of the time
  left and 30% of the new duration, and the next tick time is left as it was (the author's choice,
  the WoW way). The alternative, restarting the tick timer, would cost a tick when refreshing just
  before one, which defeats the point of a refresh that loses nothing.
- **Two derived consequences:** a refresh can put the end between two ticks, and then there is no
  partial tick (ticks stay whole, as everywhere else). And once applied, the bleed ticks whether
  or not anyone is in range, which makes walking away from a bleeding monster a real option.
- **WoW and Fellowship, as far as the searches found (search results only, 2026-11-18):** WoW's
  pandemic lets a refresh in the last 30% of the duration lose nothing and caps the total at 130%
  of the base duration, with ticks keeping the old schedule ([Maxroll](https://maxroll.gg/wow/resources/pandemic),
  [Warcraft Wiki](https://warcraft.wiki.gg/wiki/Damage_of_time)). The sources word the carry-over two
  ways, "add the full new duration to what is left, capped at 130%" and "retain the smaller of 30% of
  the base or what is left"; they give the same result. Fellowship's Mara applies a bleed of 77%
  Agility every 3 s for 12 s whose duration grows with the combo points spent
  ([Icy Veins](https://www.icy-veins.com/fellowship/news/mara-hero-dps-guide/)), but
  [Method](https://www.method.gg/fellowship/heroes/mara) lists per-point durations that contradict
  each other (5 s at 1 point, 15 s at 1 point), so no Fellowship number was used. **No Fellowship
  source on how a bleed refreshes was found.** The WoW pages were read as search results, not opened.
- **Within one tick:** monsters hit, the channel ticks, the bleeds tick, a remembered skill fires,
  the auto-attack swings. A monster the channel kills is not bled that tick, and one the bleed kills
  is gone before the remembered skill or the auto-attack picks a target.
- **Screen:** see "Changed (2026-12-06)" below: the red dot (`tile-bleed`) is gone and the
  every bleeding monster shows a purple line above its health bar that shrinks with the time left.
  A bleed tick also draws drops of blood since 2026-12-01 (*Skill effects* below).
- **Still open:** the tier-2 talent that spreads the bleed to a second target per tick, and whether
  such a spread landing on a bleeding monster follows the pandemic rule (the question under
  Non-blocking). The 50 and the 2-second tick are untested balance guesses.
- **Changed (2026-12-06): the bleed goes to every enemy in range, and its tick grows with
  the points.** This supersedes "goes to the primary target", "every 2 s for 50" and the
  "Still open" talent above. Three choices, all the author's (the numbers are Claude's):
  - **Who:** on the press, every enemy within range 1 (the same distance test the channel
    tick uses), with no target needed. This is the option the 2026-11-27 note below listed
    as "compared and not taken" (WoW's Crimson Tempest bleeds every enemy it hits), so the
    tier 2a talent that would have spread the bleed to a second target has nothing left to
    do and is dropped from the plan. Searches could not confirm Crimson Tempest's numbers
    (the Wowhead page was found, its values were not), so the choice rests on the author's
    call, not on a sourced WoW figure.
  - **How much:** tick = (1 + 0.4 × points) × attack power. (The first version of this change
    used 0.5; J asked for a small nerf the same day and the per-point part went to 0.4. The
    figures below are the 0.4 ones unless a line says otherwise.) WoW's Rupture scales both its
    duration and its damage with combo points, and Fellowship's Mara scales only the
    duration in the sources found; this makes the damage scale too. Because the duration
    already grows with points, the whole bleed grows faster than the tick: with attack
    power 10 a tick is 14 / 18 / 22 / 26 / 30 and the whole bleed is 42 / 72 / 110 / 156 / 210
    for 1c to 5c (with 0.5 it was 45 / 80 / 125 / 180 / 245, and before this change 150 at 1c
    and 350 at 5c). The small nerf takes 7% off 1c and 14% off 5c.
    The alternative shown was a pure per-point tick, which makes 1c nearly worthless and 5c
    the only sensible press.
  - **How hard the nerf:** the light option (245 at 5c), then a little lower (210 at 5c). One
    enemy at 5c is now 710 (channel 500 + bleed 210) instead of 850, about 16% less (745 with
    the light option). Four enemies is 2,840 instead of 2,350, about 21% more (2,980, 27%
    more, with the light option), because the bleed lands on all four. The heavy option
    (140 at 5c) would have made four enemies about 9% more. **The figures quoted when the
    options were shown used a channel of 450, the old 90-per-tick value, so they were a
    little off (695 / 800 and 2,780 / 2,150); these are the corrected ones.** Whether the
    area gain is too much is for the next hand-played run.
  - **A refresh replaces the points** (Claude's call, not asked): pressing 1c on a 5c bleed
    keeps the pandemic time but weakens the remaining ticks to 1c's. The alternative, keeping
    the larger of the two, would need a rule about which one wins.
  - **Screen:** every bleeding monster shows a purple line just above its health bar that
    shrinks as the bleed runs out (`#B15CFF` with a black edge, the empty part left dark). It is
    on all of them, not only the selected target, because Whirling Slash bleeds everyone in
    range and the player has to see who is bleeding and for how long. The line is purple on
    purpose: a bleed is also blood, and the health bar is red, so a red line would not read as
    damage over time (J). Its full length is a 5-point bleed (14 s), so a 1-point bleed starts
    at 6/14 of the line and the lengths compare across points; a refresh that runs past 14 s is
    capped at a full line. There is no number. The line sits above the bar, not below it:
    under the bar it lay on the monster's head and could not be seen. The first version put a
    red dot in the tile corner with seconds beside it, but both sat under the monster's picture
    and the dot was too small to see. Options mocked up over three rounds: a line below the bar,
    above it, a vertical line beside it, a line inside the bar frame, a purple outline on the
    body, a ring at the feet, remaining-tick pips, a drop with a number; the line above won.
    When monsters share a tile the bars stack 2 px apart, so a line above a bar can touch the
    bar over it; this was not checked on screen.
- **Buff direction decided (2026-11-27): numbers only.** After the first hand-played run
  the channel felt weak. Its total is not small (5c on four enemies is 800 plus a 350
  bleed, over twice a 5c Overhead Slam), but the channel holds the GCD for 3.5 s, and
  against pressing Brutal Swing in that time it gains only about 170 per GCD, where the
  Slam gains about 445 over a Furious Thrust. The GCD lock is the cost the spec note
  chose, so the rule stays and the tick damage rises (around 90 would even it out on
  four enemies). Compared and not taken: a short channel that ramps up (Fellowship's
  Hammer Storm; would rewrite most of seam G), freeing the GCD during the channel (WoW's
  Slayer Bladestorm; removes the cost), and bleeding every enemy hit (WoW's Crimson
  Tempest; would empty the tier 2a talent). The number is set in the balance pass after
  the two cooldowns are in, since tuning a partial kit would be undone when they arrive.
- **Set to 90 (2026-11-27), after the first clear** (22/22 in 2:57 with 1,110 of 2,000
  health left, resting between pulls). Evening out the gain per GCD on four enemies:
  `(5 × 4 × tick + 350 − 3.5 × 160) / 3.5 = 445` gives a tick of about 88, rounded to 90
  (gain about 454 per GCD; at 40 it was about 169). On one enemy the channel gains about
  149 per GCD (`(450 + 350 − 3.5 × 80) / 3.5`), so the Slam stays the single-target
  choice. Nothing else was tuned: one run is too little to move monster health or the
  rest heal, and "resting is safe, chain pulling is fast" is the trade the leaderboard
  rewards. Second run, at 90 and chain pulling most of the way: cleared in 1:49 with 850
  health left. That meets the tier-1 aim of clearing without rest, so the numbers stay.

### Cooldowns in code (2026-11-27)

Market Price Rage (key Q, slot 5) and Tilling (key E, slot 6) from `spec-note.txt`, with its numbers:
+20% for 15 s on a 60 s cooldown, and a rift for 15 s on a 30 s cooldown that makes
enemies inside take 10% more. The rules and their reasons are in `docs/test-plan.md`
(Cooldown rules); in short:

- **"Attack power +20%" reads as all player damage +20%**, because only the auto-attack
  uses attack power and the literal reading would leave every skill untouched.
- **Off the GCD**, usable during a channel — WoW took burst cooldowns off the GCD in
  Shadowlands for the same reason: a GCD spent only to boost later presses breaks the
  rotation.
- **Bleed ticks read the multipliers when they land** (no snapshot, as in WoW since 2014).
- **The two multiply**: 1.32 with both. Rounded once, after armor.
- **The rift is fixed where it was cast**, three by three around that tile, because the
  spec says it tears the ground and talent 4b ("standing inside the rift") needs a place.
  The screen marks it with a temporary colour until there is art.

### Trash mechanics (2026-08-27)

*The boss got one mechanic on 2026-12-02 — see The boss below.*

Three of the five mechanics are written. **The two boss mechanics are left
for after the dungeon actually runs** — the boss is the last monster in the
chain, so settling it later shakes nothing structural, and fighting the
trash first is what tells us what the boss should be answering.

The three were checked against each other so no two say the same thing:

| Type | What it takes from the player |
|---|---|
| Melee elite A | *Time* — step out, step back. It comes back |
| Melee elite B | *Space* — the ground itself gets worse. It does not come back |
| Ranged | *Nothing to dodge* — the only answer is to remove the source |

**Melee elite A — the spin.** From the moment the pull starts, every ten
seconds it winds up for two seconds and releases a hit covering range 1
around itself. At **35% health it enrages**: melee damage up, and the
interval tightens from ten seconds to six.

Ten seconds is not punishing on its own — only a second or two goes to
backing off, and a five-point Whirling Slash (3.5s) started right after a
release finishes with four seconds to spare. Six is where it bites: the
same channel then lands with half a second left. That is the point. Before
the enrage a five-point channel is free; after it, *"do I have 3.5 seconds,
or do I spend at three?"* becomes a live question every cycle. The hard
constraint holds either way — the window never closes below the channel.

Tying the tightening to health rather than to a timer puts the danger where
the pull is already hardest: 35% arrives during the single-target finish,
once the swarm is gone.

**Melee elite B — the pools.** At an interval it leaves a lasting pool on
whichever tile it is standing on. Pools expire, and standing in one deals
damage over time — **enough to matter next to other damage, never enough to
kill by itself.**

Pools expire rather than lasting the pull, because permanent ones would be
a soft enrage, and this design has now rejected that three separate times.
The run timer and the 8% tier multiplier are the only clocks it gets.
Expiry still leaves real compression: pools laid faster than they expire
overlap.

Two consequences came free, neither one designed on purpose:

- The elite chases the player, so **the pools are laid along the path the
  player walked.** Standing still stacks them on one tile; moving smears
  them across the floor. The pressure is self-inflicted, which is exactly
  the kind of rule a player learns after a few runs.
- Tilling's rift is range 1 around the player, lasts 15 seconds, and
  tier-4b doubles Brutal Swing's Rage inside it. A pool landing in the rift
  asks whether the bonus is worth standing in damage. That collision was
  not invented — it is two existing rules meeting on a grid.

Damage only, no slow. A slow would collide with the ground healing pickups,
which the player has to walk to, and would reduce Sprint to a single
correct answer.

*Changed on 2026-12-16: the volley now has a cast and can be interrupted. See *Interrupting the
volley*; the rest of this entry is the earlier design.*

**Ranged — the volley.** Every eight seconds it fires for heavy damage.
**It cannot be interrupted or dodged.** The only answer is to walk over and
cut it down, or to keep paying.

No telegraph. A wind-up for something unavoidable only asks the player to
feel bad for two seconds; a fixed eight-second interval is information they
can plan around. It is also the one trash mechanic that does not touch
positioning, which is worth having when the other two both do.

Distance changes nothing about what it does: **it keeps up its ordinary
attacks like any other monster, and the volley fires every eight seconds
however close the player stands.** Closing the distance pays off only when
the kill lands, and the clock keeps running on the walk over, so the trip
is a cost paid up front.

What was deliberately *not* chosen: a stacking, ever-growing threat. That
turns "should I go?" into "I have to go eventually", which is the choice
disappearing rather than sharpening. A fixed bill keeps the trade honest —
damage per eight seconds against the cost of turning your back on the pack.

Two numbers have to hold for that trade to survive, both for the balancing
pass:

- **A full pull's worth of volleys has to be survivable.** Five of them
  across a forty-second pull must sit inside what the three healing sources
  cover, or "priority target" quietly becomes "mandatory first kill".
- **The ranged type needs low health.** A melee spec with range 1 walks
  there with its back to the pack. If it is not quick to cut down, nobody
  ever goes.

### Tier-1 numbers (2026-09-15, damage 2026-09-26)

None of this has been played. Combat code exists now (2026-11-17) but has four
skills so far (Furious Thrust, Brutal Swing, Overhead Slam and Whirling Slash with its bleed), so every value below is a starting point for the first real
fights. **What is meant to
last is the method** — which number anchors the rest and what gets worked
backwards from what. Values marked *provisional* were set to fill the
table, not argued over, and are the first to move.

**The anchor is one player number.** Base player DPS is **100**: one
target, standing still, no cooldowns. Skill coefficients will be fitted to
it later; monster health is worked backwards from it and from time.

- **Scale: damage in the tens, health in the hundreds to thousands.** A
  base value under 10 collides under the 8% tier multiplier — rounded, two
  tiers come out identical. From 10 up, none do.
- **GCD is 1 second, fixed.** Both references do the same for melee
  builders and spenders (WoW's energy users, Fellowship's melee combo
  specs). Combat rules below had already made the melee GCD fixed; this
  only gives it a value.
- **Time budget: a pack cycle of 30 seconds** — 25 fighting, 5 walking —
  and 60 for the boss. Eight cycles plus the boss is exactly 300 seconds,
  the tier-1 limit.
- **Kill times inside a pack:** the swarm phase lasts 20 seconds, an
  elite adds 10 as a single-target finish, a ranged monster adds 5. Pack
  times come to 20/20/30/30/25/20/35/30. Taken one at a time the run is
  305 seconds, a little over, and merging the four adjacent pairs that
  make five brings it to 205 — **100 seconds saved, which is what the
  damage below has to push back against.**
- **AoE efficiency is 0.5**: under AoE each target takes half the
  single-target rate, so AoE breaks even at two targets — the same point
  where Brutal Swing starts beating Furious Thrust in `spec-note.txt`.

**Health and armor.**

| Monster | Health | Armor | Effective health |
|---|--:|--:|--:|
| Swarm — Field Rat | 1000 | 0 | 1000 |
| Elite A — Thresher | 1600 | 250 | 2000 |
| Elite B — Blight Slug | 1600 | 250 | 2000 |
| Ranged — Seedspitter | 1500 | 0 | 1500 |

- **Tier 1 runs at half these values** (2026-11-27): Field Rat 500, the two
  elites 800, Seedspitter 750, in `server/db/seed.sql`. The numbers above
  assume perfect play at 100 DPS, which put even single pulls at 305
  seconds, over the 300-second limit; the first hand-played run killed at
  about 55% of that rate and died at 8 of 22. Tier 1 is meant to clear with
  steady chain pulling and no rest, so it is the entry difficulty. The
  ratios are unchanged, so the elite and armor reasoning below still holds.
  The method (work health backwards from player DPS and time) stays for the
  tiers above.
- Elites at **twice the swarm** keep "too much health to melt with AoE"
  true: when the swarm dies the elite still has half.
- **Only the elites have armor** (*provisional*). 250 armor is 20%
  reduction, and health drops to 1600 so the kill time does not move.
  What changes is that bleeds, which ignore armor, are worth more against
  the elites than anything else — the target the single-target finish is
  built around. Armor on every monster would make that edge uniform, which
  is the same as not having it.

**Damage.** Set against a single four-monster pack, as §2 required, from
one sentence: *one pack costs about a pickup, two packs cost a potion,
three packs cannot be outlasted with one.*

- **Player health is 2000** (raised from 1000 on 2026-11-27, after the first
  hand-played 22-monster run died). It stands for the total a starting tier-1
  set gives. Since 2026-12-03 it all comes from the armor pieces, 500 each
  (see "Gear in combat" under Stats).
- **A four-monster pack kills in 40 seconds with no healing and no
  armor.** 30 was harsh once health carries from pack to pack; 50 let a
  three-pack pull live on a single potion.
- **Split swarm : elite : ranged = 1 : 2 : 1.** The swarm is described as
  weak melee; the elite is worth two swarm, the same ratio as its health;
  the ranged type's threat already comes from its volley, so its ordinary
  attack stays at swarm level instead of charging for it twice.
- That gives **auto-attacks of 10 / 20 / 10 every 2 seconds.**

**Mechanics** (*provisional*):

| Mechanic | Value |
|---|---|
| Spin (elite A) | 150 per hit, every 10 s; enraged every 6 s, and auto-attack 20 → 30 |
| Pools (elite B) | One every 6 s, each lasting 12 s, 10 per second standing in it |
| Volley (ranged) | 60 every 8 s |

The pool test from §2 passes: standing in pools for a full 30-second pull
costs 420, under half of 1000.

**Healing** (*provisional*):

| Source | Value |
|---|---|
| Potion | 600 (60%), 180 s cooldown |
| Ground pickup | 150 (15%), 60 s cooldown — 2.5 per second against the potion's 3.3 |
| Whirling Slash completion | 20 |
| **Out of combat** | **5% per second** — 20 seconds from empty to full (was 20%, see below; 1% since 2026-12-16; 2% since 2026-12-17) |

- **Out-of-combat regeneration is a new rule** (2026-09-30). Nothing
  before it said whether health comes back between packs, and without it
  a solo run's damage does not fit inside the potion rule — ordinary
  attacks alone come to over 3100 across the eight packs. "Out of combat"
  means no monster is engaged.
- **Built on 2026-11-27, at 5% instead of 20%.** "Engaged" became "no
  aggroed monster is alive", since aggro never drops until a monster dies.
  Health starts rising on the next tick with no delay, because a fight
  cannot be paused to rest. The rate matches WoW's Recuperate (150% over
  30 s out of combat). 20% refilled health on the five-second walk between
  packs, so resting was never a choice. At 5% a full refill costs run time,
  which the fastest-clear leaderboard (decided 2026-11-26, after the 20%)
  turns into a trade between record and safety. No heal events are
  recorded: a +10 every tick would clutter the screen, and the health bar
  rising is enough.
- The next two bullets were worked out at 20% and 1000 health, and have not
  been redone for 5% and 2000.
- With it, **every single pack is survivable without a potion**, the
  (3,4) merge ends with 190 left, and (7,8) goes negative — the potion is
  what makes the hardest merge possible.
- **It also makes merging cost more than the damage formula says.** A
  merged pull skips the walk between the two packs, and the walk is where
  health comes back.
- It does not touch the boss rule. The boss appears the instant the last
  pack dies, with no walk in between, so arriving hurt with the potion on
  cooldown is still part of the run.
- The potion now comes up at most twice a run. That second use is a brake
  nobody designed, and it is worth watching once runs are real.

Still open: the pickup's lifetime and spawn distance. The starting gear's armor, 2 per slot until 2026-12-03,
is now 28 (see "Gear in combat" under Stats).

### How gear is obtained (2026-08-25)

- **Random drops from dungeon clears.** Chosen over guaranteed rewards
  (nothing to farm for) and over a currency shop (no drop code to write,
  and a whole extra screen).
- Reuses the server-authoritative RNG already required by gear upgrading,
  so it adds a system without adding much new to learn.
- Rates, duplicate handling, and how many items a single clear can yield
  are all **still open** — see §3.

### Gear and UI layout (2026-08-26, revised)

Redrawn after sketching the screens by hand. Several rules below replace
what was written on 2026-08-25.

- Equipment slots: **chest, head, legs, feet, weapon** (5 total).
  Accessories are deferred — they come later as a chance drop from dungeons.
- **Six screens:** main, Shelter, Smithy, Greenhouse, dungeon, ESC menu.
- **The Shelter is storage, inventory, and the gear screen at once.** It
  shows equipped gear and everything carried.
- **The Smithy holds upgrading and crafting.**
- **The Greenhouse is its own screen.** Planting and harvesting happen
  inside it. This **retires** the earlier rule that the farm is worked
  directly on the main screen — drawing it by hand showed that plots big
  enough to matter do not fit next to everything else.
- Main screen: an 18×10 grid holding a 5×5 field, the character, and four
  doors — Dungeon, Greenhouse, Smithy, Shelter.
- Bag: 10×3 = 30 slots.
- **Equipping and upgrading are drag-and-drop, and only that.** One
  interaction across both screens instead of clicking in one place and
  dragging in another.
- The upgrade screen puts before and after side by side so the stat gain is
  visible before committing. **That preview can be computed client-side** —
  the roll and the write stay on the server, so a faked preview only lies
  to the screen.
- Dungeon screen: horizontal progress, a four-direction view that follows
  the character, monsters grouped into packs, and a header with dungeon name,
  time remaining, and tier. Along the bottom: the Rage bar, the skill bar,
  and consumables.
- **Abandoning a run: no record, no reward, straight back to the main
  screen.** ESC does it too.
  - **Changed 2026-12-10:** ESC and the Abandon run button open a menu instead: Resume,
    Try again, Tiers (the tier room) and Leave (the main screen). The fight does not stop
    while it is open, because clear times are measured on the server clock (the author's
    choice). Try again asks for food, if any is held, and starts over behind the gate with
    the countdown, unlike Try again after a death, which starts at once. On the death panel
    the button still leaves at once, since that panel has no way home.
- **Key rebinding was in the DoD** — moved to §4 on 2026-11-22, see §5.
  Sound and brightness options were cut —
  neither exists to configure. Fourteen bindings: 6 rotation, 1 mobility,
  2 consumables, 4 movement, ESC.
- **The two cooldowns sit on Q and E (2026-12-02),** not 5 and 6. Both keys
  are next to WASD, so the left hand presses them while it is still walking;
  5 and 6 meant reaching across the number row mid-fight. The four rotation
  skills stay on 1–4. The slot shows the key, not the slot number.

### Art and sound assets (2026-11-22, revised 2026-11-26)

- ~~**Images generated with Google Gemini (Nano Banana) and cleaned up in
  [Pixel Snapper](https://spritefusion.com/pixel-snapper), monsters
  included; sound effects from ElevenLabs.**~~ The 2026-11-22 pick, kept for
  the record. It was chosen because the 3/4-view mockup (2026-11-19) showed
  a hero from a different source with pixels twice the size of the pixelfx
  effects, and a tool that forces one pixel grid aims at that.
- **Revised 2026-11-26** after a solo developer's breakdown of where AI art
  gives a game away ([LJ_GAMES, 2026-11-24](https://www.youtube.com/watch?v=S9cPt7E0W50)).
  The rule taken from it: anything that moves is bought, and AI fills in
  around it. Generated sprites drift between directions, and FarmDelve
  moves in four. The video speaks for someone shipping commercially; what
  follows is cut down to this project's size.

The pipeline:

- **Hero and three monsters: one pack** (four, corrected 2026-11-30) —
  top-down, four directions, with walk, attack, hit and death. Its palette is the reference everything
  else is matched to. The look the author wants (bold outlines, small
  saturated pixel characters) is a filter for picking the pack; the 3/4 view
  stays.
- **3D was considered and turned down (2026-11-26).** With a camera looking
  down at the grid, `rules.js` and its tests would survive, unlike the side
  view rejected on 2026-11-19. What 3D buys is one model turned to any
  direction instead of a drawing per direction, and buying a pack already
  solves that. What it costs is the whole rendering side: a three.js scene,
  click handling by raycasting instead of the DOM, particles instead of
  pixelfx, and a pixel UI that no longer matches. That does not fit the
  weeks left.
- **Every outside asset must allow a public repository** — CC0, or a license
  that says so in writing. This repository is public, and committing a
  pack's files to it can count as redistributing them, which many paid
  packs forbid. The alternative, keeping paid files out of the repository
  and fetching them from private storage at deploy, was turned down: a day
  of infrastructure work, in exchange for a wider choice of style.
- **UI: a pixel UI kit and a pixel font, applied with CSS `border-image`
  (9-slice).** A plain CSS interface is the most recognizable sign of an
  AI-built web game. Redrawing every screen as images is out of scope;
  skinning the existing panels and buttons changes every screen at once and
  leaves the React layout alone.
- **AI-generated: item and crop icons, and floor tiles if the pack has
  none**, matched to the pack's palette. Several drafts at once, picked by
  the author, rather than one image revised over and over.
- **Skill effects: pixelfx** (see the bleed section above) — four skills and
  the hit, recolored to the pack's palette, since its effects out of the box
  share one look.
- **Sound effects: one large pack.** Generated effects rarely match
  each other in tone; sounds from one pack do. Claude makes a first pass
  matching pack sounds to combat events, and the author replaces the ones
  that sound wrong.
- **Cut:** background music, and building art on the farm and smithy
  screens. (Music was brought back on 2026-12-01, see *Sound* below. Amended 2026-11-30: the main screen does get buildings. They come
  from the pack's tiles, baked into one 288×160 background drawn at ×3. The Shelter sits further
  right than the hand drawing, because its roof reaches the row above it.)
- **Font: Galmuri11, not the pack's (2026-11-30).** The pack font draws a
  lowercase i as a dot, so "Smithy" could not be read, and nicknames may be
  Korean. Every screen uses it since 2026-12-01.
- **Icons the pack lacks: Nano Banana, cleaned up in Pixel Snapper
  (2026-11-30).** The two are used together. Not tried yet: whether the result
  lands on a 16×16 grid.
- **Sound effects stay with the pack (2026-11-30).** ElevenLabs' terms forbid
  making output available as isolated audio files, and this repository is
  public.
- **The README credits each pack and says which parts are AI-generated.**
- **Timing:** the infrastructure finished on 2026-11-25, so this no longer
  waits for 2026-12-10.

**The pack: Ninja Adventure (chosen 2026-11-26).**
[Ninja Adventure](https://pixel-boy.itch.io/ninja-adventure-asset-pack) by
Pixel-boy and AAA, the 2026-03-29 release. It is free, and the bundled
`LICENSE.txt` is the full CC0 1.0 text. "Bought" above turned out to be the
wrong word: what the rule needs is a license that allows a public
repository, not a price.

- **Why this one.** Packs whose license forbids redistribution were dropped
  first (Tiny Swords, and most paid packs). The free CC0 candidates left were
  drawn into the same dungeon scene and compared: Ninja Adventure is the
  only one with a hero that has walk, attack, hit and death. 0x72's
  DungeonTileset II has no attack or death and draws characters facing one
  way only; Kenney's Tiny Dungeon has no animation at all.
- **One pack covers almost everything.** Characters, monsters, floor tiles,
  a wood UI theme that can be 9-sliced, life bars, 62 skill icons (each with
  a greyed-out twin), fonts,
  and over 100 sound effects (hits, slashes, menu, coins, game-over and
  success jingles), all in one style. Kenney's CC0 UI and sound packs were
  the fallback and are not needed. AI is left for whatever icons the pack
  lacks.
- **Farm theme.** The dungeon is The Fallow Deep and its monsters are field
  pests, so the cast is picked to match: the hero is `Villager3` (a plain
  farmer), Field Rat is `Mouse`, Thresher is `Larva`, Blight Slug is
  `Slime4`, and Seedspitter is `Bamboo`. The floor is the tilled-soil tile
  from `TilesetField.png` with a few sprouts and stones from
  `TilesetFloorDetail.png`, drawn at 70% brightness and 60% saturation so
  the characters stand out from it. The first floor tried, a stone tile, had
  small bricks at high contrast and read as noise across the grid.
- **What the pack does not have, and the fix.** Monsters only walk, so their
  attack is a short lunge in code, a hit is a white flash, and death is
  pixelfx's `poof`. The 16-pixel hero has no hit frame either, and gets the
  same flash. The pack has a sickle only as a 16×16 item icon, so a 9×11
  in-hand sickle was drawn from that icon's five colors, in the same form as
  the pack's other in-hand weapons.
- **Pixel size.** (Settled 2026-11-30: 48-pixel cells, sprites at ×3.) The sprites checked (the 32-pixel-frame ninja, the 16-pixel
  characters and the monsters) are drawn at the same density, so scaling the
  whole scene by one integer keeps it consistent. The mockups
  used 48-pixel cells (16 × 3); the final cell size is set with the canvas
  work below.
- **Files (2026-11-30, the author's choice):** `client/public/art/sprites/`,
  only the sheets the dungeon uses, renamed (`Mouse.png`, `Villager3Dead.png`)
  because the pack calls several of them `SpriteSheet.png`. `Idle.png` is left
  out: it is byte for byte the first row of the hero's `Walk.png`.

### Drawing sprites on the dungeon grid (2026-11-19)

- **The DOM grid stays, with one transparent canvas laid over it**
  (`pointer-events: none`). Cells, target selection, borders and range
  outlines stay in the DOM; the canvas draws only sprites and effects, which
  lets pixelfx be used as it is. Rejected: sprite sheets as CSS backgrounds
  (the grid re-renders every 0.1 s, which restarts CSS animations, and large
  effects do not fit in a cell) and drawing everything on the canvas (click
  handling rewritten for no gain).
- **Cells become a fixed whole number of pixels.** (Superseded 2026-12-01: still
  whole, no longer fixed. See Screen scale.) Today the corridor is
  fluid: 720 px across 17 cells with 2 px gaps, about 40.5 px a cell. Pixel
  art only stays sharp when scaled by a whole number (16 px drawn at ×3 is
  48 px), so the cell size is set once the pack is chosen.

**Amended 2026-11-30: two canvases, not one.** Bodies and effects were meant
to share a canvas. But the damage numbers have to sit above the HP bars and
the bodies below them, and the bars are DOM elements, so one canvas can only
be on one side of them. The author chose a second canvas
(`SpriteLayer.jsx`) between the cells and the bars. Rejected: moving the bars
onto the canvas, which means writing the click handling for stacked bars
again. Clicks still land on the DOM: each body has a transparent area, placed
by the same `bodyOffset` that places the drawing.

- ~~**Movement jumps from tile to tile** (the author's choice). Walk frames
  play, but bodies do not slide.~~ Replaced the same day: played, it stuttered,
  because the hero stays in the middle and the whole floor jumps 50 px a step.
- **Movement slides between tiles** (the author's choice). The rules still
  move a whole tile at a time; `motion.js` interpolates between the drawn place
  and the new tile over 0.43 s, a little longer than a step so a late tick does
  not show as a pause. One table of motions drives the bodies, the camera, the
  HP bars, the click areas and the damage numbers.
  - **The cost:** the rules resolve on the new tile the moment a step starts,
    so the drawing runs up to 0.43 s behind what can be hit.
  - **The hero has legs in the dungeon too (2026-12-01).** The pack's hero is a
    16×16 bust; four rows were added under the walking frames (for the village)
    and now under the four attack frames, so a frame is 16×20. The feet stand on
    the tile's bottom edge and the head rises 12 px into the tile above, and the
    HP bar moves up with it. The defeated frame keeps no legs: it lies face down
    and they would be behind the body.
  - **Tiles are no longer colored for who stands on them** (the author's
    choice). The hero's purple tile and the monsters' red ones got to the next
    tile before the body did. The target outline and the skill areas stay.
  - The floor moves with `left`, not `transform`. A transform makes the grid
    its own stacking context, and the HP bars inside it would fall below the
    sprite canvas.
- **Monsters have no facing in the rules**, so the screen works it out: toward
  the player with aggro, otherwise left, toward the entrance.
- **The hero turns toward what a single-target attack hits**, for the length of
  the swing (220 ms) and only in the drawing. The rules do not turn the player
  for these, and the sickle would cut empty air.
- **~~The floor is a CSS background on the cells (2026-11-30, the author's
  choice).~~** Replaced by the barn on 2026-12-01, see *The barn*. The grid already slides, so the floor moves with it and needs no
  motion code. The reason CSS sprite sheets were rejected above, animations
  restarting on every render, does not apply to a still picture. Rejected: a
  third canvas, which would have to be kept aligned with the grid.
  - **No gap between cells.** The 2 px gap cut the soil into separate tiles. A
    cell is now 48 px, a step moves 48 px, and the corridor is 816 px wide.
    ~~A faint line stays on each cell, because range is counted in tiles.~~ Gone
    with the soil (2026-12-01).
  - **The skill outlines are white.** The purple accent could hardly be seen on
    soil. Tilling's hatching is layered over the soil, not in place of it.
  - **Details are drawn at 50% opacity.** At full strength their black outlines
    are as thick as a monster's.
  - **Which cell gets a detail is computed from its coordinates** (`floor.js`),
    so it stays put while the view scrolls. The mockup's formula, only
    multiplication and addition, repeated every nine tiles along the corridor.
  - Brightness and saturation are baked into the two PNGs. A CSS `filter`
    would darken the HP bars inside the cell too.
  - ~~Outside the corridor stays empty.~~ It showed the forest, and since the barn
    the walls and darkness.
- **The tile flash on a hit moved to the body.** A white silhouette (120 ms)
  replaces it, for the hero too. Bleed ticks still do not flash.

### The barn (2026-12-01)

- **Three looks were chosen from mockups by the author: a barn for low tiers, a burrow for the
  middle, a night field for high tiers.** Only the barn is built. The client enters tier 1 only, and
  tiers 2–10 are outside the definition of done, so the other two wait until those are reopened.
- **Nine pictures ten tiles wide, joined end to end** (`barn.js`, `BarnLayer.jsx`): six kinds, whose
  edge columns are identical so that any two can be neighbors. They are `<img>` elements moved by one
  transform, since a still floor needs no redrawing. The order is a written table, because nine
  entries do not justify a hash; a test fails if the corridor changes length and the table does not.
- **Darkness and the hero's lantern are one canvas** (`LightLayer.jsx`) above the barn and below the
  tiles and bodies, so nothing that fights is darkened. Its pixels are art pixels, and the steps of
  light are dithered: plain ellipses showed as rings. The hero's column on screen never changes, so
  the light only moves vertically. It is painted once per window size, on a canvas longer than the
  screen by that travel, and moved with `translateY` (2026-12-05). Repainting every frame of a vertical
  step dropped frames on a throttled CPU.
- **Every body has a contact shadow** (`drawShadow`), drawn before any body.
- ~~**No lines between tiles** (the author's choice).~~ Replaced the same day, see *The plank floor*.
- **At least 18 art pixels of wall are always on screen.** Height left over goes to the wall first. Before,
  it was split above and below, and a 1920×950 window showed 4 pixels of wall. The map scale is one
  step lower in some windows because of it (1920×950: ×6 to ×5) and unchanged at 1440×707 (×4).
- **The end pictures stop the floor at the corridor's edge.** The first version drew about four tiles of
  floor beyond it, which looked walkable.
- **The light from the windows may be brighter than a character's average** (the author's choice).
  Kept below it, the light all but vanished into the boards.
- **The Field Rat is gray.** The pack's brown was the floor's. One color of its sheet changed.
- **The hero wears a straw hat**, drawn onto the pack's sheets at the same frame size.
- Measured in headless Chrome on an M1 (a production build with a fake API): 60 fps standing, walking
  and fighting at 1440×900, and standing at 1440×707, 1920×950 and 2560×1300. Not measured: other
  machines and a Retina display.

### The plank floor (2026-12-01)

Chosen by the author from two mockups; the other marked the hero's surroundings with faint crosses.

- **A row of boards is one tile tall, and every seam is on a tile's edge**, so distance can be counted
  anywhere on screen without outlining each tile. Where a long board has no seam, a short notch and a
  pair of nails mark the edge. The cost: from far away the notches read as a dotted grid (accepted).
- **Any two chunks still join.** At a chunk's edge six of the nine rows of boards run on into the next
  chunk and three end there. Ending all nine would draw a line across the floor every ten tiles.
- **The ruined wall became a broken door with moonlight.**
- **A monster away from the lantern stands in a pool of pale light and its eyes glow** (`drawPool`,
  the `*Eyes.png` sheets). The light layer lies below the bodies, so no monster was ever darkened; the
  guess is that their black outlines were lost against the dark floor. Both fade in with the darkness
  under the monster, because switching them on at one distance would blink while walking.
- **One formula for the lantern** (`darknessAt` in `light.js`). Floor and monsters read the same one, so
  a change to the lantern's size cannot leave eyes glowing on a lit floor.
- **Eyes are a second sheet, not a table of coordinates.** The frames match the body's, and a table
  would be up to 64 entries. A frame seen from behind has none.
- **The four monster sheets are drawn brighter** (×1.14 + 8 per channel, black outlines to dark violet).
  Of the four monsters placed in the mockup, the weakest contrast was the Field Rat beside the hero, in
  the middle of the lantern's light. On the new floor its brightness against the floor around it went
  from 1.12 to 1.28 with the skill outlines drawn, and from 1.25 to 1.43 without (the window chunk).
  Measured on the art with a model of the light, not on a screen capture.
- Headless Chrome on an M1 (production build, fake API, 1440×800): 60 fps standing, walking and beside five
  rats. Not checked: overlapping pools add up, so a stack of monsters far from the hero would be brighter.

### The village picture (2026-12-01)

Chosen by the author from two mockups (late afternoon; the other was dusk).

- **Only the picture changed.** The walk grid, the doors and the monument are where they were
  (`village.js`), so the new buildings had to be drawn around the same walkable tiles. An outline covers
  at most 29 of a walkable tile's 256 pixels.
- **The picture (544×352) is larger than the grid (288×160)**, so a window of another shape shows forest
  and the stream instead of a repeated tree. Beyond the picture the page is the color of its edge.
- **The building names are part of the picture**, so they grow with the scale; changing one means
  drawing again. The monument's label stays text because `E` appears in it.
- **The title is its own picture**, so that in a small window it can slide down instead of being cut.
- **The scale counts the title's 8 pixels above the grid and as many below.** Counting the grid alone, a
  1440×800 window drew at ×5 with no margin: the title covered the monument and the stream was gone.
  Some windows are one step smaller because of it (1440×800: ×5 to ×4, 2560×1300: ×8 to ×7).
  - **Since 2026-12-04 it also counts the stream: 8 above, the 160 grid and 40 below,** and that
    box is centered instead of the grid. With 8 below, a 1920 px wide window showed only the top
    edge of the stream (1920×947 at ×5) or none of it (1920×1080 at ×6). Those windows are now one
    step smaller (×4 and ×5), the author's choice.
- **No smoke in the picture.** It moves, so it is drawn on top (see *The village effects*).
- The Greenhouse still uses the picture, darkened, as its background until it is redrawn. The Smithy and the
  Shelter were redrawn on 2026-12-02.
- Headless Chrome on an M1 (production build, fake API): about 60 fps standing, and no console errors. Not
  checked: other browsers, a Retina display, and walking frame rate.

### The village effects (2026-12-02)

The stream flows, the forge fire and the four lamps flicker, both chimneys smoke and leaves fall from the
orange trees.

- **Each effect is a transparent strip laid over the picture**, stepped by CSS (`steps()`), with no JS loop.
  They are decoration, not game state, so nothing needs to know which frame is showing.
- **The strips and their positions come from the same generator as the picture.** It writes
  `client/src/villageEffects.json` (size, frame count, loop time, spots), so moving something in the
  picture moves its effect too. The stream's strip keeps only the pixels that differ from the picture, so
  its first frame is empty and lies exactly on it.
- **One strip can be placed at several spots.** The four lamps share one 4×4 strip and start at different
  points of the loop (negative `animation-delay`), so they do not flicker together.
- **Swaying trees were tried and removed.** The whole forest moving at once looked dizzy.
- **71 falling leaves, up from 12** (the author asked for many more after playing). The generator now picks
  the start points by rule instead of by hand: under the bottom of each orange canopy, never landing on a
  path or a building, and never overlapping another leaf at any moment of the loop. Small trees drop
  the same leaf two or three times a loop at different moments, so they get some too.
- **With reduced motion turned on in the system, the effects stop** on their first frame. (Dropped 2026-12-10.)
- Not measured: frame rate with the effects running.

### The smithy (2026-12-02)

Chosen by the author from two mockups (a counter facing the hearth; the other was a room seen from above).

- **One picture of the room, separate pictures for what changes.** Tags, buttons, the arrow, the level
  labels and the meter's fill are their own files, and all text is Galmuri. The picture (544×352) is
  larger than the 360×200 layout so that other window shapes show more of the room.
- **The scale counts the middle 344×172, not the 360×200 layout.** The edge of the layout is empty wall,
  and counting it drew a 1440×707 window at ×3 instead of ×4.
- **The fire is four frames and moves now**, because taking it out of a baked room later would mean drawing
  the room again. Sparks and flickering light wait for the effects.
- **A cost reads held/needed (`20/1`)**, the same order as `Rage 3/5`. It was needed/held before.
- **The result appears where the stats are** and goes away when another piece is chosen.
- **Only stats above zero are listed.** A hat used to read `Attack power 0`. None of these numbers is used
  in combat yet.
- **A success shows a pillar of light on the piece just upgraded** (the author's pick from two mockups), and
  the piece flashes and its level hops. The light is added to what is under it; drawn normally, it looked
  like fog. A failure has no effect yet.
- **At +10 the piece moves to the glowing spot** and the meter reads `Max`; the cost trays are empty.
- **The gear and the four upgrade materials have pixel icons** (`ItemIcon.jsx`). The Shelter added the other
  eight. The other screens keep the
  SVG icons until they are redrawn.
- Button text is dark: cream on the orange was below 4.5:1.
- Headless Chrome on an M1 (production build, fake API): about 60 fps, seven window sizes from 1280×650 to
  2560×1300. Not checked: other browsers, a Retina display, and a real server. In a window taller than about
  1060 px at ×3, flat color shows above and below the room.

### The shelter (2026-12-02)

Chosen by the author from mockups: a bedroom with a wardrobe on both sides of a mirror, a shelf of
materials and a chest that holds the bag.

- **Built like the Smithy:** one picture of the room (544×352), separate pictures for what changes, all text
  in Galmuri. The scale counts the middle 344×176, where everything that matters is.
- **Cells show only `+n`** (the author's choice). The name of the piece under the pointer
  appears on one paper plate under the shelf, and a rejection appears on the same plate. The plate is hidden
  when there is nothing to show.
- **The plate follows the cell, not the piece.** After equipping, a different piece slides into the cell
  under the pointer, and the plate shows that one.
- **Wardrobe cells and bag cells both get a gold border on hover**, so they behave the same. The wardrobe
  cannot unequip yet, so its cells do nothing when clicked.
- **Materials sit in the mockup's order** (seeds, crests, crops, refined ironroot), not the database's.
- **The reflection in the mirror is a baked two-frame picture**, breathing with the hero on the rug.
- **Leave reuses the Smithy's button picture.**
- Seed packets share one shape and are told apart by color first. Potato and ironroot packets are the
  closest pair.
- Checked by the author on a local server: hover borders and plate on both kinds of cell, equipping,
  the two heroes breathing together, and no text leaving its box. Not checked: other browsers, a Retina
  display, frame rate.

### The greenhouse (2026-12-02)

Chosen by the author from mockups: the layout of the rainy-evening version (field in the middle, seed
bench along the bottom) with the light of the sunny one.

- **Built like the Smithy and the Shelter:** one picture of the room (544×352), separate pictures for
  what changes, all text in Galmuri, scale counted on the middle 344×176.
- **No frame around the room** (the author's call after trying it): the dark side posts and the
  bottom band were removed, so the glass wall and the floor run off the edges of the screen. With it
  the bench under the seed cards went too: the four cards now stand apart on the floor, and the sign,
  the gold board and Leave have space between them.
- **Crops show four stages** (the author's choice): just planted, sprout, half grown, ripe. The stage
  comes from the time left and the crop's growth time, both already sent by the server, so the server
  did not change. Growth is split in thirds; ripe is the same moment the server allows a harvest.
  The calculation is `cropStage` in `crops.js`, tested on its own.
- **A planted cell gets a small stake in the crop's color** while it is a mound or a sprout. Without it,
  the four kinds looked the same right after planting.
- **Ripe cells show a sparkle instead of "Ready"** (the author's choice). Growing cells show the time
  left on a dark tag, in the same font size as the rest of the screen. The tag takes the lower half of
  the cell, so growing plants are drawn short.
- **Harvest results and rejections share one paper plate** under the field (the author's choice), as
  in the Shelter. A harvest shows crop ×n, coin +gold, seed ×n; a jackpot turns the text red.
- **The jackpot burst uses the sparkle picture instead of the ⭐ emoji** (the author's choice). The
  sparkles fly outward but stay upright, so the pixels do not blur.
- **A seed card with 0 seeds is grey and cannot be picked.** The picked card has a gold frame.
- Seed cards name the crop, not the seed: the packet icon already says it is a seed.
- Leave reuses the Smithy's button picture. The old greenhouse styles and the soil picture were
  removed, since nothing else used them.
- Checked by Claude Code on a local server in headless Chrome at 1280×650, 1440×800 and 1920×950:
  planting, the stages and stakes, the hover outline, ripe sparkles, a harvest line, a jackpot line, a
  rejection, and no text leaving its box. Not checked: the jackpot burst in motion, other browsers, a
  Retina display, frame rate.

### The door transition (2026-12-02)

Every change of screen closes a round hole in a black sheet and opens it again on the new screen (the
author's pick from two mockups; the other was a sideways wipe).

- **All changes of screen, one rule:** entering a door, Leave, the hall to the corridor and back, and a
  failed retry. They all go through one function in `App.jsx`, so no screen can skip it.
- **The hole closes on the middle of the screen**, not on the hero. The building screens have no hero,
  and the middle needs nothing passed up to `App.jsx`.
- **0.2 s to close, 0.25 s to open.** The mockup took 0.7 s; it was cut because the change is seen at
  every door. The dungeon's run timer starts after the corridor countdown, so the transition costs no run time.
- **The hole is a transparent circle with a very wide black shadow**, and it shrinks by width and height.
  Scaling it would shrink the shadow too and uncover the edges of the screen.
- **The sheet covers the whole page while it turns**, so a second click cannot start another change. A
  second call during a transition is ignored.
- **With reduced motion turned on in the system, the screen changes at once.** (Dropped 2026-12-10.)
- The edge of the hole is smooth, not pixelated; at this speed it is hard to see.
- Checked by Claude Code in headless Chrome at 1440×800: the hole closing on the Smithy, the village
  under the opening hole, about 60 fps during the change, and an instant change with reduced motion.
  Not checked: other browsers, a Retina display.

### Room loop effects (2026-12-02)

The four lit lanterns in the hall flicker, embers drift at the edges of the smithy fire, and dust motes
float in the greenhouse sunbeams.

- **One component for every looping effect.** `VillageEffects` became `LoopEffects`, which takes the
  effect list and the art folder as props. The village, the hall, the smithy and the greenhouse use it.
  Four users is enough to justify sharing it; a copy per screen would mean four places to fix.
- **One JSON per screen** (`hallEffects.json`, `smithyEffects.json`, `greenhouseEffects.json`), in the same
  shape as `villageEffects.json`. The effects generator writes the strips and the JSON in the same run, so
  moving an effect in the picture moves its position too.
- **Positions use each screen's own picture**: Hall.png for the hall, the 360×200 window for the smithy and
  the greenhouse. The screen passes where that picture's top-left sits.
- **Drawn behind the hero and the text** by coming first in the DOM, the same rule as the village.
- **The lanterns change only the 5×5 glass**, using its own colours. A wider sway would have to paint over
  the light baked around each lantern.
- **One-shot effects are not in this change** (upgrade fail, button glint, harvest, plant, footstep dust).
  They are tied to game events, so they come in separate changes.
- Checked by Claude Code in headless Chrome at 1440×800: each effect sits in its place (lantern glass,
  the dark arch under the tags, the sunbeams behind the field and cards), and no console errors. Not
  checked: the motion itself, other window sizes, frame rate.

### Upgrade fail and button glint (2026-12-02)

A failed upgrade plays cracks, smoke and falling ash over the item. The Upgrade button glints at its
corners whenever a result comes back.

- **One state for the result**: `outcome` is `{ count, upgraded }`. `count` is the effect's `key`, so
  the same result twice in a row still replays from the first frame. The two values always change
  together, so they live in one state; two separate states could disagree for a moment.
  `upgraded` means the same as `data.upgraded` in the server response.
- **The fail strip uses the same 48×52 box as the success pillar**, with a normal blend. The ash is
  dark and would vanish under the `plus-lighter` blend the pillar uses.
- **The item does not shake on a fail.** The cracks are drawn at fixed spots in the strip, so a
  shaking item would drift away from them.
- **The glint plays when the response arrives, on success and on fail.** The button turns grey while
  the request is in flight, so this is the moment it comes back. If the materials run out, it glints
  over the grey button.
- **No JSON for these effects.** They are tied to a game event, so the screen decides when and where;
  the positions are written in `Smithy.jsx`, like the success pillar's. The effects generator copies
  only the strips.
- Checked by the author on the local dev server: a fail, two fails in a row, a success, the glint, and
  the effects clearing when another item is picked.

### Harvest and plant effects (2026-12-02)

Harvesting lifts the grown crop out of the soil with a puff and a few stars. Planting drops seeds and
raises the stake into the first stage.

- **One effect per plot, not one for the screen.** `plotEffects` is `{ [plot number]: { kind, cropName } }`.
  Harvesting a row of grown plots in quick succession is the normal way to play, and the harvest strip
  runs 0.63 s; remembering only the last event would cut the previous plot's strip short.
- **Each entry is removed when its strip ends** (`onAnimationEnd`). The plant strip has to be cleared
  because the crop picture is hidden while it plays; otherwise the stake would rise over a stage 0 crop
  that is already there.
- **The key is the plot number plus the kind, with no counter.** The same event cannot reach one plot
  twice in a row: a harvested plot must be planted again, and a planted plot must grow before it can be
  harvested.
- **The strips draw in their own layer after the 25 plots**, before the result plate. They are bigger
  than a plot (the harvest strip is 43×42), and the plots drawn later would otherwise cover the part that
  sticks out. The cost: a harvest in a lower row covers the timer of the plot above for 0.6 s.
- **The last frame is held** (`steps(n, jump-none)`). The plant strip ends on the stage 0 picture, so
  nothing flickers between the end of the strip and React removing it.
- **Two sheets, one row per crop**, in the same row order as `Crops.png`, so the screen picks the row
  the same way it does for the crops. The effects generator stacks the per-crop strips byte for byte to
  keep the harvest shadow's partial alpha.
- Checked by the author on the local dev server: all four crops harvested, a fast run along a row,
  planting, and the top row.

### Footstep dust (2026-12-02)

Every step in the village and the dungeon hall kicks up a small puff on the tile the hero leaves.

- **The walk hook makes the puffs, not the screens.** `useWalk` returns `puffs`
  (`{ id, x, y, direction }`) and `clearPuff(id)`; each screen only draws `<FootDust>`. Both walking
  screens use the hook, so neither can forget the dust, and the loop inside the hook is the only place
  that knows which tile was left. The cost: the walk hook now holds a list that exists only for drawing.
- **A list, not one value.** A puff runs 0.48 s and a step takes 0.18 s, so up to three are on screen at
  once (four for a frame or two, measured).
- **The key is a counter.** Walking back and forth puts a new puff on the same tile in the same
  direction before the last one has ended, so the tile and direction cannot tell them apart.
- **Drawn before the avatar**, so the body and its shadow cover the dust.
- **Reduced motion makes no puffs at all.** Turning the animation off in CSS would stop
  `onAnimationEnd` from firing, and the list would never shrink.
- **One sheet, one row per direction**, in the same order as the hero sheet's columns
  (down, up, left, right). It lives in `art/sprites/` because both screens use it.
- Checked in headless Chrome at 1440×800: walking right, left and back and forth in the village, left
  and up in the hall, the list empty again after stopping, no console errors, and no puffs with reduced
  motion.
- Checked by the author on the local dev server: a long walk in the village, walking down (the body
  covers the puff), and cancelling at a hall door (no puff on the way back).

### Floor pickups (2026-12-15)

A regular monster that dies sometimes leaves a sprout on its tile. Standing on it heals 10% of
maximum health (changed 2026-12-16, see *Healing limits*). This came out of the first playtest, whose report said waiting to refill health is dull.

- **25% per kill, 10% of maximum health, boss excluded.** The numbers are starting values to tune. The
  boss is left out because its death ends the run.
- **Both kills roll.** A monster dies in two places (a hit and a bleed tick), and both call `dropPickup`.
- **State is `pickups` (`{ id, x, y, readyTick }`).** `id` is the dead monster's id, which is already unique.
  They never expire: a timer would punish a fight that moved on, and the sprout costs nothing to leave.
- **The hero has to stand on its tile.** It was the next tile until 2026-12-16. One pickup is taken per
  tick, and nothing is taken at full health, so it waits instead of being wasted.
- **A new drop cannot be taken for half a second.** In the first browser run, ten kills rolled four drops
  and none was ever seen: melee monsters die next to the hero, so the sprout was eaten within a tick.
  The delay also covers the gather light, so a drop reads as something that appeared.
- **Drops have their own random sequence (`dropRngState`).** If they shared the crit sequence, a kill that
  rolled a drop would shift every later crit roll. The seed is XORed with a constant so the two sequences
  do not start from the same number, and without a seed nothing drops, which keeps older tests unchanged.
- **Comparison.** Fellowship has no pickup like this that I could find. WoW's closest are the Demon Hunter's
  Soul Fragments (consumed by moving near them, gone after 20 seconds) and the Monk's Gift of the Ox
  spheres (walk through to take). Here the sprout does not expire and is taken by walking onto it.
- **The sprout is drawn on the effect layer**, above the kill smoke. On the sprite layer a group kill
  (Whirling Slash) hid it behind the smoke for the whole half second.
- **Events.** `drop` (`x`, `y`) when it appears and `heal` with ability `pickup` (`x`, `y`, `amount`) when
  it is taken. The amount is what was really healed, so the green number is true after a small wound.
- **Art and sound.** The sprout and the gather light were drawn for the game; the burst is pixelfx's
  `collect-burst`. The two sounds, `Bounce4` and `Bonus2`, are from the CC0 pack.
- Checked in headless Chrome at 1440×800 on the local dev server: two natural drops, the sprout above the
  smoke, taken from the next tile (the reach at the time), and the green number. The sounds were not
  listened to.

### The boss (2026-12-02)

**Rootmaw.** The boss was cut on 2026-11-22 and came back with a limit: one
boss, one mechanic.

- It stands where the last monster died, pulled inside the walls. It arrives
  with aggro, so resting stops on that tick, and its first swing is one
  interval later.
- It covers 3×3 tiles (`reach` 1). Distances are measured to its nearest edge,
  so melee reaches it from two tiles off its centre. Area skills hit it once
  however many of its tiles they cover.
- **The charge.** It picks a direction toward the player (across or down),
  stands still for 2 seconds, then runs 8 tiles in a lane 3 wide and hits once
  for 300. The first wind-up starts 6 seconds after it appears, then every 10.
- **Roots, from tier 5 (2026-12-06).** Three 3×3 circles are marked on the
  ground for 2 seconds and then go off: one is on the tile the player stood on
  when the wind-up started, the other two are within 4 tiles across and 3
  down of it, picked from the run's seed (without a seed, tests put them three
  tiles to either side). A player inside any circle takes **200 × the tier
  scale once** (about 10% of 2000 health), however many circles cover them. The
  first cast is 11 seconds after the boss appears and then every 12, so the
  wind-ups never overlap the charge's (6–8, 16–18, 26–28 s against 11–13, 23–25,
  35–37 s): the player never has two places to leave at once. The circles are
  fixed when the wind-up starts, like the charge. It is the author's pick over
  summoning rats (which would cross with Bursting at tier 9 and needs new
  aggro rules) and a cross-shaped second charge (a variant, not a new
  mechanic). The 2-second warning is deliberate: a WoW forum thread complains
  that a final boss's ground circles go off almost at once and cause a lot of
  deaths in high keys. Which tiers get it is `bossMechanicsFor(tier)`, shaped
  like `affixesFor`. The screen paints the circles the same red as the charge
  lane (`tile-roots`, drawn with the rules' own `inRoots`), so one red means
  "leave". Two small pictures sit on top of the red: cracked ground while the
  circle is marked, and a six-frame strip of roots shooting up when it goes
  off (`client/public/art/roots/`, drawn by script with Claude Code). Each is
  cut into the nine tiles of its circle, as the fence gate is, so it slides
  with the grid; the burst frame is counted in game ticks, not milliseconds,
  because a tile that changes circles while the camera walks would restart a
  CSS animation.
- The direction is fixed when the wind-up starts: one that kept turning could
  not be walked out of. Stepping aside or walking through to its back is safe,
  and Whirling Slash does not root the player, so a spin does not cost the dodge.
- The numbers (4800 health, 250 armor, a 20 swing every 2 seconds) are
  provisional. The 60-second budget times 100 DPS gives 6000 effective health.
  It was halved to 2400 health like the other tier-1 monsters, then **put back
  to 4800 on 2026-12-06** (the author found it died too fast): trash was
  halved so a run does not demand perfect chain-pulling, but the boss is the
  last monster and has to last long enough for its mechanics to show. Armor
  covers the rest.
- The kill count stays 22/22. The boss is not in it and has its own bar.
- Times recorded before the boss came from a run without it.

On screen:

- The art is the pack's `GiantBamboo`, which faces the camera only. The feet
  sit on the bottom edge of the 3×3 tiles, so the body covers what can be hit.
- **Drawn one step larger since 2026-12-02:** each art pixel is one screen
  pixel wider than everyone else's (5 px on a ×4 screen, so 1.25×). At the
  pack's size it read as one more monster rather than the end of the run.
  The step is a whole pixel, so the pixels stay even; the cost is that the
  boss's pixels are coarser than the hero's. The hit area stays 3×3, so the
  body now spills a little past it. Redrawing the sheets at the same pixel
  size was the alternative — about 25 frames — and was not worth it.
- The lane is a red fill that darkens as the charge gets closer. It is drawn
  with the rules' own `inChargeLane`, like the rift. It uses the background
  colour only, so hatching and outlines stay visible on top of it.
- A click on any of the nine tiles selects it, and one outline goes around the
  body. The small bar over its head is left out because the big one replaces it.
- A hero inside its body is drawn in front, or the player would lose track of
  where they stand.
- **The kill slows down.** When the last monster dies (the boss, now), the
  picture runs at 0.3× for 1.5 seconds, then the clear window fades in over
  0.6 seconds and the win jingle plays. Only the drawing slows: the rules and
  the clock stopped at the kill, and the server is told at once, so recorded
  times do not change. The four drawing layers read one clock,
  `slowedNow` in `slowMotion.js`, or the bodies and the effects would drift
  apart. A defeat still shows its window at once.

### Controls guide (2026-12-06)

A `Controls` button in the top right corner of the tier room opens a window of
short rows: `Move WASD / Arrows`, `Target Tab / Click`, `Skills 1 2 3 4 Q E`,
`Interact E`, `Reset R (Training)`. It opens by itself the first time the
player reaches the room and is remembered in the browser (`farmdelve.controlsSeen`
in `localStorage`; with storage blocked it is remembered for the visit only). The
tier room was chosen because it is the last place before a run, and the player
has already walked there. Rows are labels, not sentences (the rules for each
skill stay in the tooltips and this document). The rows are in `controls.js`
and a test checks that the movement row matches the keys `moveKeys.js` accepts.
The button text went from 12px to 24px on 2026-12-10 because it was easy to miss.

### Standing still (2026-12-02)

A body that was not walking was one frozen frame.

- **Each kind of monster moves its own way** (the author's pick over one shared motion): the rat twitches
  twice, the larva and the slug swell, the bamboo sways. The hero breathes once every 1.2 s.
- **The resting poses are extra rows on the walking sheets** (row 4; the bamboo also has row 5), so a body
  still reads one file. The rows and their beats are `IDLE_STEPS` in `sprites.js`.
- **The beat comes from the clock, shifted by monster id.** A pack that moved in step read as one lump. No
  timer or state per body.
- **A lunging monster does not mix in the resting pose**, so a hit looks the same every time.
- **The hero wears a blue scarf**, the author's color, inside the 16-pixel frame. A longer one would have
  needed a wider frame and new offsets. From the front its 2-pixel tail reads more like a knot.
- The village and the tier-door room repeat the hero's beat in CSS, because the hero there is a DOM element.
  The two must be changed together. The Shelter's hero on the rug uses the village's CSS, and its reflection
  (`shelter.css`) flips between the same two rows on the same 1.2 s beat, so it changes with them too.
- Headless Chrome on an M1 (dev server, throwaway database): 60 fps waiting and in a fight with rats, no
  errors from the page. The other three monsters were checked in a preview page and by unit tests only. Not
  checked: other browsers.

### Starting a run (2026-12-01)

Stepping on the dungeon's door used to open the run at once, so the clock was already running on arrival.

- **A room with one door per tier, then a confirmation** (the author's design). Walking into an open
  door shows its time limit and rewards with Start and Cancel. Tiers 2–10 were closed until 2026-12-03,
  while combat did not apply the 8% tier scaling.
- **Open doors come from the server (2026-12-03).** `/api/player` sends `openTiers`: the highest tier
  cleared in time plus `ENTRY_MARGIN` (2), capped at the top of the tier table. That is the same rule the
  server uses to refuse a run, kept in one place: if the client held its own "+2", changing one side
  would open a door the server then refuses. A clear that raises the record returns the new `openTiers`;
  an overtime or failed clear returns null and the client keeps what it had.
- **Start leads to the corridor, behind a fence, for a count of three.** WoW works the same way: the
  keystone is activated inside the dungeon, a wall stands for ten seconds, and the timer starts when it
  falls. Ten seconds is for a party to get ready; three is enough to move a hand to the keys.
  How Fellowship starts a run was searched for and not found.
- **The run is opened on the server after the count, not before.** The leaderboard times a run from the
  server's `start_time`, so opening first would put the three seconds into every record. The fence
  falls and the timer starts when the response arrives.
- **Behind the fence the player only walks** (`gateOpen`, `GATE_X`). Were skills allowed, pressing a
  cooldown early so that it is ready sooner would be the best opening.
- **Try again and Run again start at once.** Pressing them is the confirmation.
- **`Tiers` on both result screens returns to the tier room** (2026-12-03): `Run again · Tiers · Leave`
  after a clear, `Try again · Tiers` after a defeat. Before it, choosing another tier meant the village and
  the walk back. It is the same `onBack` as `Leave` before the start, so the player stands at the door of
  the tier just played. The clear response has already updated `openTiers`, so a newly opened door is open
  without a reload. On the clear screen it waits for the response, like `Leave`. It is on the defeat screen
  because losing at a newly opened tier is when a player wants to step down.
- **A run that cannot be opened returns to the room with the reason**, instead of to the village.
- **Accepted: waiting at the fence starts up to 0.8 seconds ahead** (two steps). Earlier leaderboard
  times were kept.
- **React's key is the attempt, not the run id.** The first run has no id until the fence falls, and a
  key that changed then would put the player back at the start. On a retry the run and the attempt
  change together; otherwise the cleared screen would hold the new run and report it cleared.
- **The walking loop of the village moved to `useWalk`**, which both rooms use.
- **The room is one picture (`Hall.png`, 400×176) and the doors are separate sprites**, because a door
  changes with `OPEN_TIERS` and a picture cannot. The picture's border is the dungeon's background
  color, so a larger window shows no seam; a smaller one cuts off part of the side walls.
- **The light is drawn into the room**, unlike the dungeon's: its lanterns hang on the posts, so no light
  moves. Door 1, the only open one, is the brightest.
- **The room shows the three tier bands (2026-12-10).** Tiers 1-4 are the plain barn; behind
  tiers 5-8 (Raging, Roots) the lanterns turn red and roots break in from the beam and under
  the posts; behind tiers 9-10 (Bursting) the lanterns turn lime and ooze and spores cover the
  wall and floor. Lime rather than the orange of the Bursting effect, which read as one with the
  warm and red lanterns. The author picked this from three mockups: changing the floor and wall
  material per band was the most art for the least difference, and changing only the door
  frames was hard to see at game size. The doors are the same sprite in every band. The red and
  lime lantern strips are the warm one recolored.
- **The fence (`barn/gate.png`) is one image cut per row**, so it scrolls with the grid.
- **Known weak points:** every locked door is the same sprite, so doors 8–10 are as bright as door 2
  while the wall around them darkens; the hero's dark hair and legs blend into the open door. The light
  is baked into the picture for door 1 only, so doors opened later look no brighter than locked ones.
- **A lectern opens a placeholder for the talent tree (2026-12-02)** (`TALENT_STAND`, beside the
  starting tile). The tree is outside the DoD, but a player should see that it exists before the
  playtest. It sits in this room because talents are chosen before a run, like the tier. It opens like
  the village monument: stand on a tile next to it and press E; E, Esc or Close shuts it. The lectern
  blocks its tile. The window shows the five tiers from `spec-note.txt` as rows of locked slots
  (2, 2, 3, 3, 3) and "Coming soon". The slots are empty because the thirteen talents have no names
  yet, and talent points are not shown because nothing can spend them. A button in the shelter was
  built first and dropped the same day for this.
- **The lectern sells the five talents (2026-12-16).** *(Replaces the placeholder above.)* One row
  per tier: `Tier n`, the talent name, the same short number its skill tooltip shows (`3×3`,
  `5×5`, `Refund 2`, `In rift +1`, `Crit`), then the price and a Buy button. A row is owned, locked
  (`Clear tier n`), short of gold (price in red) or buyable, judged in `talentRows.js` in the same
  order the server checks (owned, tier, gold). One click buys, with no confirmation: each tier has
  one talent, so there is no wrong pick, and a bought talent stays. The screen's block is only
  a hint; the server checks again. The names (Wide Swing, Wide Spin, Slam Refund, Rift Fury, Sure
  Crit) are the assistant's first draft for the author to change.

### The second floor (2026-12-17)

- **One room, two floors.** Floor 1 holds doors 1–10 and floor 2 doors 11–20, on the same ten tiles,
  so a door's column does not change and `hall.js` only needs the floor to say which tier a tile
  is. The home exit, the lectern and the training ladder exist on floor 1 only; floor 2's bottom
  row is a wall.
- **The stairs are a ladder tile in the floor, not an object.** A 16×32 stairs sprite was drawn
  first and the author found it crude and badly placed, so it became a walkable tile at (4, 3), the
  same pattern as the training ladder: stand on it and press E. You arrive on the same tile facing
  down, as when coming back from the training room. After a run you return to the floor of the tier
  you were in (`floorOfTier`).
- **Floor 2 is a recolour of floor 1 (`Hall2.png`).** The warm colours (brick, wood, lantern
  light) are rotated 225° on the colour wheel to navy; the dark background and the green moss are
  left alone, and the home exit is painted over. Rotating by a relative amount rather than painting
  an absolute colour keeps the gold and red band differences of the lanterns. The script is
  `mockups/gfx/hall2/make.py` (not in git), so a change to `Hall.png` means running it again.
- **The plates use the crest colours.** Door numbers 11–15 take the Heirloom colour and 16–20 the
  Prize colour, the same bands as the crests that drop there.
- **Known and left as is:** the doors on floor 2 are the same brown wood as floor 1, which the
  author looked at and kept. The light beam on the floor stays, so it reads as light from a
  skylight rather than an exit. The green moss and slime are still gathered near the right-hand
  doors; placing them by difficulty is not designed yet.
- **Checked:** `hall.test.js` (FL1–FL8, GT1 in `grades.test.js`), and by hand in headless Chrome:
  floor 1 → floor 2 by E, starting tier 11, Esc menu → Tiers back to floor 2, returning to floor 1,
  no console errors.

### Training room (2026-12-05)

- **A ladder in the floor of the dungeon hall leads down to a training room** with one dummy and
  a cluster of five. The dummies do not die, attack or move. There is no run, timer, reward or
  server request. WoW puts its dummies in cities and class halls, Fellowship in the
  Stronghold: outside the dungeon.
- **The ladder is two tiles left of the exit, mirroring the talent lectern, and needs E.** Walking
  across it does nothing, because it lies on the way from the start to the low tier doors.
- **A side door on the leftmost tile was built first and dropped the same day:** on screen it read
  as part of the wall (the author). A door in the side wall itself was ruled out earlier, since
  the walls are outside the grid and are cut off at common window sizes.
- **It is the dungeon screen with a flag** (`training`), over the same combat rules. The
  first state comes from `training.js`; a dummy is a monster body with `dummy: true`.
- **Nothing resets by itself.** R or the Reset button clears the meter, Rage, GCD, cooldowns
  and bleeds, and drops the target; position stays. Keeping the target let the auto-attack
  hit on the next tick, so the meter never showed empty. An automatic end after a few seconds without damage
  (AzerothCore, an unofficial WoW server, uses 5) was designed and then dropped by the author
  as unnecessary for practice.
- **Meter time runs from the first hit to the last hit.** A dummy never dies, so the
  dungeon's rule (count while a monster is aggroed) would keep counting after the player
  stops. A pause in the middle still counts once the player hits again.
- **Known and left as is:** after a single hit the time is one tick, so DPS reads ten times
  the hit until a second one lands. The room is the full 90-tile corridor with nothing past the
  cluster, and the dummies have no armor, so the numbers match the tooltips and are higher
  than against an armored monster.

### Reduced motion ignored (2026-12-10)

- **The game no longer reads `prefers-reduced-motion`.** Every effect plays on every computer.
  The entries below that say otherwise are superseded.
- **Why:** turning off "Animation effects" in Windows sends that preference to the browser. On a
  friend's PC the stream, leaves and smoke stood still and read as a broken page, and the rift
  effect had already gone missing the same way.
- **Rejected:** keeping only the small background loops running (shake and flashes still off), and an
  in-game toggle (needs a settings screen and a stored value).
- **Cost:** a player who needs less motion has no way to turn shake or flashes off.

### Hit feel (2026-12-06)

Five small effects for the moment a hit lands, picked from a frame-by-frame look at the
Sanabi trailer. All five are drawn from the same combat events as the rest, with no change to the
rules or the server.

- **Knockback** (`knockback.js`): a monster the hero hits slides 2 art pixels away from the hero
  and back in 140 ms; a critical hit pushes 1.75 times as far. Bleed ticks and the boss do not
  push (the boss is too big for two pixels to read). A hit that lands inside the 140 ms of the
  last one restarts the slide from zero, so fast hits can make a monster jump.
- **Shake** (`shake.js`, `useShake.js`): a critical hit, Overhead Slam or the boss dying shakes the
  corridor frame for 200 ms, strongest on the boss (1, 1.5 and 2). The direction changes every 40 ms
  and the power fades out. The backdrop and the dark layer do not shake, so a gap or parallax at the
  edges is possible.
- **Debris** (`debris.js`): a dying monster throws 5 pieces in its own colours, which fly for about
  300 ms, lie on the floor, and fade out between 1.0 and 1.15 s. The training dummy and the boss
  throw none. **Not yet checked on screen by the author.**
- **White crescent** (`whiteFlash.js`): Brutal Swing's arc and Overhead Slam's new arc are pure white
  for their first 0.06 s, then turn to their own colours. This is a second copy of the effect with an
  all-white palette, swapped in for those 0.06 s, so pixelfx is left untouched. Overhead Slam's
  sparks wait 0.03 s for the arc.
- **Hit stop** (`hitStop.js`, `useHitStops.js`): a hero critical hit or Overhead Slam freezes the
  pictures for 60 ms (monsters, hero, effects, numbers), then they run 1.5 times as fast until real
  time is caught up, never lagging more than 120 ms. Combat ticks and sounds keep real time. Bleed
  and damage the hero takes do not stop. The clock sits under slow motion: the stop is in real time.
- **Reduced motion:** all five follow `prefers-reduced-motion` (`reducedMotion.js`) and do not play
  at all. Shake was written with it; the other four were missed at first and fixed before merge.
  (Dropped 2026-12-10.)
- **Numbers were chosen while building, not tuned by play.** Every constant above is a guess to
  adjust on screen.

### Warning rule, crit and boss sounds (2026-12-07)

**The rule for any new threat** (a boss pattern, an elite ability, an affix):

1. Damage that can be avoided shows a visible signal before it lands.
2. The player can answer it with what they already have.
3. A sound is added on top of the picture and is never the only signal.

Unavoidable damage needs no wind-up, so the ranged volley under *Trash mechanics* stayed as designed
until it became interruptible on 2026-12-16.
Not adopted: naming a new boss pattern in the start window. The window lists affixes, and Roots,
which starts at tier 5, is learned by meeting it.

Why: the trigger was a video analysis of Sanabi, where an enemy that broke the player's usual answer,
under a time limit, was received badly. WoW also ships boss warning sounds with the game since
Midnight.

- **Crit sound** (`Hit8`): plays on top of the hit sound, so a critical Furious Thrust and a critical
  Overhead Slam still sound different. Only hits that have a sound get it (auto attack, Brutal Swing,
  Furious Thrust, Overhead Slam). Bleed and Whirling Slash crits stay silent, which keeps the sound
  rare. Several crits in one tick play it once.
- **Boss warnings**: one sound per pattern, at the start of the 2-second wind-up (`Alert` for the
  charge, `Magic1` for Roots). One shared sound was the alternative; separate ones tell the two apart
  without looking.
- **Overhead Slam keeps `Impact`**, picked again over five heavier sounds.
- All three new files come from the same pack, picked by ear on a local mockup board.

### The rift effects (2026-12-06)

- **Tilling now plays a cast effect and a lasting one**, so the orange hatching is no longer all there
  is to see. When the rift turns on, the ground splits once at the tile the hero stood on (pixelfx
  Quake, in field-soil browns with the orange of the hatching glowing inside); while it lasts, a ring
  of gold runes turns on the 3×3 floor (Rune circle). Both are drawn at the rift's own tile, so they
  stay put when the hero walks away. The sound is the existing `till`.
- **Picked from a mockup board** (the same way as Market Price Rage). Cast: split ground, dirt clods
  and a landing thump were shown. Lasting: the rune ring, a mud puddle and both together were shown.
  Dirt clods throw dust over the hero's body and the thump is too faint to read; the puddle is a strip at
  the hero's feet and does not mark the 3×3.
- **State, not event.** `EffectLayer` takes a `rift` prop (`state.tilling` while it is on, `null`
  when it is over, the run is lost or cleared) and starts both effects when `endTick` changes, the way
  the rage aura follows the buff. Using the cast event would have put the quake and the ring on two
  different sources for the same tile. `endTick` also seeds the quake, so each cast differs.
- **Sizes:** the quake opens `reach` 40 in the original's units, which the usual 0.6 shrink turns into
  about 3 tiles on screen; the ring is scaled to 0.4 so it is also about 3 tiles wide. At 0.6 the
  ring would run about 4.5 tiles and reach the next ones.
- **Reduced motion draws neither**, the hatching stays.
- **Seen and left as is:** the gold sparkles of the ring cover much of the hero's body while the
  rift is on, and when the rift is cut by the corridor's edge the glow spills onto the dark side of the
  wall. Checked in headless Chrome at 1440×800 against the real dev server, with the player and run
  requests faked: a cast mid-corridor and at the wall, 9 rift tiles, none after 15 s, none under
  reduced motion. Not checked in Safari or Firefox.

### Skill effects (2026-12-01)

- **pixelfx's own effects at 60% of their shape, with pixels the size of a monster's**
  (`skillEffects.js`, `EFFECT_SCALE`). They are drawn for a character 38 pixels tall, so at full
  size the slam's ring was about five tiles wide. Rejected after mockups: full size; effects
  rewritten for this grid from pixelfx's parts (simpler drawing, seven effects to maintain); and
  effects at half the monsters' pixel size (chosen first, then dropped by the author).
- **The hero keeps a monster's scale.** Drawing the hero at 1.5 times was tried to match bigger
  effects and undone the same day: played, it was too big (the author). It also hid monsters on the tile
  above.
- **Copied into the repository, not installed** (`client/src/pixelfx`, MIT, with its license and
  notices). Only the files used, at commit 5294518; changed lines are marked `FarmDelve`. Rejected:
  a git dependency (CI and Docker builds would need another repository) and baked sprite sheets
  (eight directions to bake again after every change). It is excluded from lint.
- **Two effects were redrawn to match the rules.** The sword slash is a half circle centered on the
  hero's tile (Brutal Swing's 2×3) and the spin's ring stands up to cover 3×3; in pixelfx both are
  seen from the side.
- **What draws what:** Furious Thrust and Overhead Slam when they deal damage, Brutal Swing when
  cast (so a miss shows), a spark for auto-attacks, area hits and the player being hit, blood for a bleed
  tick, a puff for a death. Monsters hit on one tile in the same update share one spark.
- **Whirling Slash's ring reads the channel, not an event**, because a tick that hits nobody leaves
  no event. It starts 2 ticks early so it closes as the damage lands.
- Brutal Swing's purple tiles and the square burst at a death are gone. The dashed area, the damage
  numbers and the red flash of a defeat stay.

### Sound (2026-12-01)

- **Every sound is from the pack and was picked by ear by the author**, from candidates
  shortlisted by length, loudness and brightness. The names are in `audio.js`.
- **Two files: `sounds.js` turns events into sound names, `audio.js` plays them.** The first is
  a pure function, like `skillEffects.js`. Combat sounds start in `EffectLayer.jsx`, which already
  tracks which events were drawn. Other screens have no event list, so they call `playSound`
  where the server's answer arrives. The clear is a state, not an event, so the dungeon screen
  plays it.
- **One sound of a kind per update.** Five copies of one waveform at the same moment add no
  information, only volume. Brutal Swing plays its swing once and one hit, however many it hits.
- **Silent on purpose:** bleed ticks (every monster, every two seconds) and Whirling Slash's
  damage. The spin has its own sound, on the same cue as its ring, so a tick that hits nobody
  still sounds.
- **Effects are decoded up front with Web Audio; music streams through `<audio>`.** Effects must
  start at once and overlap. A decoded 52-second track would take about 18 MB of memory.
- **Nothing is fetched before the first input.** Browsers block sound until then anyway
  (autoplay policy). A sound that is blocked or not loaded yet is dropped, not queued: a queue
  would burst out all at once.
- **Music (the 2026-11-22 cut, reversed by the author):** one track each for the main screen,
  the Greenhouse, the Smithy, the Shelter and the dungeon. A track resumes where it
  stopped, and pauses while the tab is hidden. The originals range from -16 to -23 LUFS, so each has its own
  volume, matched to the main screen's.
- **The dungeon track follows the run, not only the screen.** It stops when the run ends, so the
  clear or defeat jingle plays alone, and a new run starts it from the beginning. It plays about
  3 dB below the matched level, so that hits stay audible. `App` picks music by screen; a run ends and restarts
  without leaving the screen, so `Dungeon.jsx` also calls `playMusic`.
- **One mute button, bottom left on every screen, kept in localStorage.** The 2026-08-26 cut of
  sound options assumed there was no sound.
- **Music and effects volume (added 2026-12-10):** a gear beside the mute button opens two
  sliders, kept in localStorage. This reverses the earlier call that a slider needs a settings
  screen: a small panel is enough. The setting multiplies the tuned level, so 100% is how the
  game already sounded and the balance between tracks stays. The game does not pause while the
  panel is open. Arrow keys on a focused slider stop there; WASD still walks.
- **MP3 from the pack's WAV and OGG**: effects mono at 96 kbps, music at 128 kbps. In Chrome the
  decoded length and start matched the originals for the effect and the track compared; Safari
  and Firefox have not been checked.

### Screen scale (2026-12-01)

- **Art is drawn at the largest whole multiple that fits the window, never below
  ×3** (`fitScale` in `scale.js`). A fraction would make pixels uneven. There
  is no upper limit (the author's choice): stopping at ×5 would show 32 columns on
  a 2560 px monitor, so a bigger monitor would see the next pack far earlier.
- **The dungeon fills the window.** A scale must fit 17 × 9 tiles, 18 art pixels
  of wall (until the barn: the four the hero's head rises), and a 120 px band below. Width left over shows
  more tiles (22.5 at 1440 px and ×4), height left over goes to the wall. Aggro radius and
  ranges did not change.
  - The band was a 58 px row until 2026-12-03. At 120 px, windows 706–767, 868–929 and
    1030–1091 px tall get one step less than before (1440 × 707 went from ×4 to ×3).
- **The fight is in a band under the map (2026-12-03):** one column in the middle stacks
  Rage, health, the six skills and the GCD bar; the hero's buff is to its left, the
  damage meter to its right. Nothing covers the map. Chosen by the author from
  four WeakAuras-style mockups; the others put parts on or beside the hero. Before this
  it was one row: health and Rage left, skills in the middle, target and bleed right.
  The run panel is at the top right and ends of runs open over the map. The first
  layout came from mockups after WarpDeplete and WeakAuras in WoW. The default layouts
  of WoW and Fellowship could not be confirmed by searching.
  - The buff icon is drawn at a whole multiple of the 24 px art, 48 px like a skill. Its
    sweep shows the time left.
  - **The target frame was removed on 2026-12-04** (the author's choice) to give the
    meter the right side. It held the target's health bar and a 24 px bleed icon with
    the seconds left. The target is still shown by its bar above the tile and the blue
    outline; the bleed's seconds are no longer shown anywhere.
  - Health in the middle column shows only the number; the column is too narrow for the
    percentage as well.
  - The skill icons stay 48 px, so on a large monitor they look small next to the map.
  - The run panel was 160 px and covered none of the 17 columns. The author found it too
    small; at 260 px it covers about a column and a half of the top right corner.
  - **Abandon run moved under the run panel on 2026-12-04** (the author's choice). It sat
    at the bottom right of the band, which kept 120 px free on each side; the band now
    keeps 16 px, so the meter runs to the right edge. Leave, shown before the gate opens,
    sits in the same place.
- **Hovering a skill shows its numbers (2026-12-03).** The dungeon hall has the same band
  with only the six skills, at the same height, so the numbers can be read before a run.
  A tooltip is labels and numbers, no sentences, in the order of a WoW spell tooltip:
  Rage, cooldown and duration first, effects below. The numbers come from the combat
  rules (`SKILL_NUMBERS` in `rules.js`), so a balance change shows up without editing
  the tooltip. Fellowship's tooltip layout could not be found by searching.
  - Overhead Slam lists its damage for each point spent (200, 303, 387, 459, 525),
    because the curve gives less for each extra point.
  - Whirling Slash shows damage per spin and the total for 1–5 points (90–450), per
    enemy. The bleed is on its own line and not in the total, since it hits one target.
  - Known and left as is: in the dungeon an open tooltip covers Rage and health; the
    hero's buff sits 2 px higher than the skills; the row for 1 point is
    3 px left of the others because "1" is narrower in the pixel font.
- **A damage meter fills the right side of the band (2026-12-04).** It shows DPS, total
  damage and one bar per skill, sorted, the longest bar full (after Details!; WoW has
  shipped a built-in meter since Midnight). Damage counts what each event took off,
  crits and bleed ticks included. DPS divides by combat time only: a tick counts when an
  aggroed monster is alive at its start or its end, the same test that stops resting
  regeneration, so the killing tick is in and resting is out (the author's choice). Bursting
  also stops regeneration but is not combat time here: the player deals no damage to it. The
  meter is added up in a wrapper around the combat reducer (`meteredReducer` in
  `meter.js`), not in the rules and not in an effect: events are cleared every tick, and
  an effect can miss the ones between two renders.
- **Meter rows read "total (DPS, share)" and bars are colored by damage type
  (2026-12-10).** The author's choice; the row layout follows damage meter add-ons for
  WoW such as Details!. Every row divides by the same combat time as the header, so the
  rows' DPS adds up to the total's, apart from rounding. Physical damage is yellow, as
  in WoW's combat log, and bleed is purple, like its floating numbers. Bleed is the
  only damage that is not physical, so the meter has two colors by type.
- **Crits are red, and the meter has a Crit row (2026-12-10).** Direct crit numbers and
  their burst picture were gold; bleed crits stay purple, so purple still means bleed.
  The Crit row is sorted with the skills like one of them, but crit damage also stays in
  its skill's row so that skills can still be compared, which makes the shares add up to
  more than 100% (the author's choice). A row appears once it has dealt damage (changed
  later on 2026-12-10; at first all seven showed from the start at zero). The rows went
  from 15 px to 13 px so all seven fit the 120 px band.
- **A cast tracker shows the last five skills used (2026-12-10).** Five icons, newest on
  the right, after the cast history add-ons used with WoW. In windows 1280 px or wider it
  sits at the bottom left beside the settings button, at 48 px; narrower windows have no
  room there, so it is above the buffs at 24 px. Only skills that fired are listed, Q and
  E included: no auto-attack, and no press that was refused. A queued press appears when
  it fires, not when it was pressed, and icons stay until newer ones push them out. The
  author chose the row over five lines of icon and name, which would have used the whole
  left side. Reset in the training room empties it. The list is built from `cast` events
  in `meteredReducer` (`casts.js`), for the same reason as the meter.
- **A cooldown sweeps off the icon.** The GCD sweep ends when a press starts being
  remembered (`QUEUE_WINDOW_TICKS`), the moment the icon used to brighten.
- **Market Price Rage draws a gold outline on the hero that pulses.** A glow around the
  body was tried first and hid the hero.
  - **Since 2026-12-04 it also bursts and seethes** (the author's choice from three live
    mockups, to make the cooldown feel switched on). On the cast, a gold and red burst
    with a ring (pixelfx `arcane/mana-burst`, its 0.18 s gather skipped so it goes off on
    the key press). For the 15 s, a rage aura stays under the hero (pixelfx `status/rage`,
    recolored): cracks glowing at the feet, an anger mark at the head, orange steam and
    stress lines on a heartbeat. The other mockups were a short sunburst and a ground
    shock wave; the shock wave read as area damage, which this skill does not do.
  - The aura's own body shake, flushed face and burning eyes were dropped: they redraw
    the character's pixels, and the hero here is drawn on another canvas in four
    directions and many poses. Its glow is doubled because the lit dungeon floor hid it.
  - The cast sound changed from Fx to Fire, the author's pick from eleven pack sounds.
- **The target outline is blue**, like the target's bar in a stack. Red sank into the soil.
- **The village and the three buildings follow the same look:** the village at a whole
  multiple with forest around it (redrawn the same day, see *The village picture*), the buildings in wooden panels over a darkened village
  (the Smithy has its own room since 2026-12-02, see *The smithy*).
- **Shelter: left click equips** (the author's choice). Right click needed a sentence on
  screen to be found.

### Deployment (2026-08-25, replaced 2026-11-20)

- ~~**Render or Railway.**~~ The 2026-08-25 pick, kept for the record: both
  run a normal always-on Express server with PostgreSQL alongside, which
  suits this project better than a serverless host.
- **Replaced by AWS on 2026-11-20**, as the last step of the infrastructure
  plan below. A managed host would have deployed sooner; AWS was chosen
  because deploying there is itself part of what this portfolio shows.

### Infrastructure (2026-11-20)

The plan that replaced "keep adding game features" as the next priority.
One branch and one pull request per step, merged only when CI is green.

1. **CI (GitHub Actions)** — done 2026-11-20. One job builds, lints and
   tests the client; the other starts a PostgreSQL service container, loads
   `schema.sql` and `seed.sql`, and runs the server tests. A ruleset blocks
   merging into `main` unless both pass.
2. **TypeScript on the server** — done 2026-11-22. `strict` from the start;
   files converted one at a time with `allowJs` on, and it was switched off
   once every file was `.ts`. `tsconfig.json` type-checks everything including
   the tests (vitest strips types without checking them), and
   `tsconfig.build.json` extends it without the tests to emit. CI runs both. `tsc` builds to `dist/`, and that is what runs
   (Node can run `.ts` directly but does not type-check it, so CI runs the
   build). Query results are typed with a generic per query
   (`pool.query<{ slot: string }>`) — a promise about the row's shape, not a
   runtime check; runtime validation was judged too much for this size.
   **The client stays JavaScript.**
3. **Docker** — done 2026-11-22. A three-stage `Dockerfile` (client build,
   server build, run on `node:26-slim` as the `node` user with production
   dependencies only) and `compose.yaml` with PostgreSQL 17. The schema and
   seed load through the image's `/docker-entrypoint-initdb.d` on the first
   start; the health check asks over TCP because the image's init server
   listens on the Unix socket only and would report ready too early. The
   database port is not published. Express now serves the built client from
   `client/dist` — moved up from the AWS step so that the image is the whole
   app. No catch-all route: the client has no URL routing.
4. **AWS** — done 2026-11-25, live at
   https://d3vo9j7lhnrych.cloudfront.net. A billing alarm went up before
   anything else; secrets stay out of the repo; the database port is not
   public. Decided 2026-11-23: one EC2 `t4g.micro` in Sydney running the
   existing `compose.yaml` (app and PostgreSQL containers), about $13 a
   month, so the $120 credit lasts roughly nine months. HTTPS through
   CloudFront on its default `*.cloudfront.net` domain, with caching off
   for `/api` — a Free plan account could use it after all, so the plain
   HTTP fallback was not needed. CI pushes an arm64 image to GHCR and the
   server pulls it. **Not done: automated deploys.** The plan said deploys
   would use OIDC rather than stored keys; there is no deploy job at all
   yet, so no AWS key exists anywhere, and a new version is pulled onto the
   server by hand. Settings and teardown: `docs/deploy.md`.

Out of scope for this plan: an ORM, migrations, login, monitoring.

### Guest players (2026-11-23)

Every browser gets its own player without signing up. Needed before the
deployment: with every request running as player 1, strangers on the public
URL would share one save and overwrite each other, and the leaderboard in
§5 would rank a single player.

- **Rejected: one shared save, reset daily.** Cheaper, but it leaves the
  leaderboard meaningless and visitors still collide.
- **Identity:** a random UUID in `player.guest_token`, not the player id.
  An id counts up, so the next cookie would be guessable.
- **Transport:** an `HttpOnly`, `SameSite=Lax` cookie, `Secure` in
  production. Page scripts cannot read it, so an XSS bug cannot leak it;
  `Lax` keeps it off POSTs started from other sites. Chosen over a token
  in `localStorage`, which scripts can read. This identifies a browser, it
  does not authenticate a person.
- **Creation:** `POST /api/guest`, called by the client when a game route
  answers 401. Limited to five per IP address per hour. **Rejected: one per
  IP**, because homes, offices and mobile carriers share one public IP,
  and the second person in a house would be locked out. An attacker who
  keeps changing IP is not stopped; accepted.
- **Cleanup:** once a month, delete guests whose `last_seen_at` is more
  than 30 days old. Every request that passes the cookie check moves
  `last_seen_at` forward. Runs as a cron job on the instance since
  2026-11-25 (`docs/deploy.md`).
- **Starting state:** the database function `create_player()`, so the seed
  and the server cannot drift apart.

### Leaderboard (2026-11-27, revised 2026-12-03)

One board: highest tier cleared first, then the fastest clear at that tier.
Read from `dungeon_run` (`services/leaderboard.ts`). Nothing new is stored:
the time is `end_time - start_time`, both stamped by the server.

- **Why one board (2026-12-03):** it was "fastest tier 1 clear" while only
  tier 1 existed. Once tiers 2–10 opened, a board per tier was the other
  option, but three to five playtesters would leave most of ten boards
  empty. One board is also the original design from before the scope cut.
- **Which runs count:** any tier, `cleared`, and inside that tier's time
  limit. The limit check is the same boundary `completeDungeon` uses for
  overtime, so a run that was paid the full reward is always on the board.
  An overtime clear does not raise the best tier, so it does not rank
  either.
- **One row per player:** their highest tier, with their fastest run at
  that tier (`DISTINCT ON`). Taking the highest tier and the fastest time
  separately would pair a tier 2 record with a tier 1 time. Ranking every
  run would let one player fill the top ten alone. Each row carries
  `bestTier`, shown as `T3`.
- **`(You)` never gets cut off (2026-12-03):** the `T3` column narrowed the
  name, and a long name cut off its own ` (You)`. The name and the tag are
  separate, and only the name shrinks to `…`. Dropping the tag and keeping
  only the highlight was the other option, rejected because color alone
  should not be the only way to find your own row.
- **Rank:** `RANK()` over tier, then time, so equal records share a place
  and the next one skips (1, 1, 3). Top 10, plus the viewer's own rank even
  when it is lower.
- **Names:** a nickname set on the clear screen, otherwise `Guest #<id>`.
  Showing the id is safe because the cookie secret is `guest_token`, not
  the id.
  - 2–16 characters: English letters, digits, complete Hangul syllables,
    space, `_` and `-`. Lone Korean consonants and vowels (`ㅋ`) are left
    out, because splitting a word into them is a common way past a filter.
  - Trimmed and NFC-normalized before the check, so a decomposed `한` is
    not rejected as jamo.
  - English profanity is rejected with the `obscenity` library.
    **Korean profanity is not filtered** — accepted as a known limitation.
  - Duplicates are allowed. Without accounts, copying someone's name cannot
    be stopped anyway, and `UNIQUE` would add a 409 and the screen for it.
  - The same rule is a `CHECK` on `player.nickname`, as a last line for
    writes that skip the service.
- **Cleanup:** deleting a guest after 30 days removes their runs, so their
  record leaves the board. Accepted.
- **Rejected:** random farm names (more code, no backend value), hiding a
  record until a name is set (a player who skips the box would not know
  why they are missing).

### Persistence (2026-08-25)

- Crop growth is stored as a `planted_at` timestamp. "Grown or not" is
  **computed on read, never stored**, so the database cannot hold a
  contradictory state.
- Time comes from the **server clock** (`NOW()`), never the browser.
- Timestamp columns use `timestamptz`.
- A `TIME_SCALE` env var speeds up growth for demos and development.
  Per-crop growth durations live in the database, not in env.

### Scythe resource (2026-08-25)

- **Combo-point model** — basic skills build points, a finisher spends them.
  No separate resource pool on top of it.
- Named **Rage**, borrowed straight from WoW, and shown as a **red bar**.
- Planned minimum: one single-target builder and one AoE builder, mirroring
  WoW Subtlety rogue's Backstab / Shuriken Storm split.
- **Max 5 combo points.** Spenders always consume every point held, and
  their effect scales with how many were spent.
- **Spenders consume whole combo points only.** Holding 2.5 and pressing a
  spender uses 2 and leaves the half point on the bar, where the next
  builder tops it up. Keeps spender power defined on integer steps and
  makes the leftover read as carry-over rather than waste.
- **The AoE builder generates 0.5 per target hit**, deliberately making it
  a waste on a single target: it only beats the ST builder from two targets
  up. Stored internally as integer units (see below), never as a float.
- **The AoE builder caps at 5 targets** (2026-08-26). Five targets is 2.5
  combo points, so a single swing can never fill the bar however big the
  pack is — it takes two. This closes the open worry noted in
  `spec-note.txt`. The cap belongs to the base skill, not to a talent.
- A **mobility skill is in**, on top of the four skills and the cooldowns.
- Bleed starts single-target only; spreading it to nearby enemies is a
  **talent tree** entry, not a baseline effect.
- **The bleed rides on the AoE spender**, applied to the primary target.
  That deliberately gives the AoE spender a reason to be pressed in single
  target, and gives the talent tree somewhere to grow.
- Button budget restated: **6 rotation buttons plus a mobility skill.**
- Full skill list lives in `spec-note.txt`.
- Crossbow and Watering Can resources are intentionally **not decided** —
  the DoD only covers the Scythe, and WoW itself gives each spec a
  different resource.

### Combat rules (2026-08-24)

- Melee and ranged: fixed GCD.
- **Auto-attacks generate no Rage** (2026-08-27). They hit the primary
  target only, inside range 1. Attack speed — hits per second — is a
  property of the weapon, not a stat gear rolls.
- That single rule is what settles haste for good. If a faster auto-attack
  cannot change the rotation, haste is arithmetic, and arithmetic has one
  right answer. See Stats below, which reached the same place from the
  fixed GCD.
- Control spec: haste reduces the GCD, and DPS rises with it. No
  auto-attack, so its base haste starts higher than the other two.
- Haste affects the GCD only. Faster DoT ticks are a control-spec talent,
  not a base effect of haste.
- Skill budget: 4 skills plus 1–2 cooldowns per spec, 6 buttons max.
- DoT refresh follows WoW's pandemic rule.
- Stat system is deliberately small — see below. The 2026-08-24 wording
  ("primary stats only, no secondary stats") was **too strong**: critical
  strike is in, everything else stayed out.

### Stats (2026-08-26)

- Four stats: **attack power** on the weapon, **health** and **armor** on
  the four armor slots, and **critical strike as a secondary stat on every
  slot**. Critical strike is what makes two items of the same slot worth
  comparing.
- **Haste is out of scope.** Melee runs a fixed GCD and the DoD covers the
  Scythe only, so haste would be a dead stat on the one spec being built.
  It stays in the design for the Watering Can, which exists on paper.
- **Percent stats share one formula:** `value / (value + K)`.
  - Armor: `armor / (armor + 1000)`. Being a division it cannot reach
    100%, so no separate cap rule is needed.
  - Critical strike: same shape with K = 1000, plus a flat 5% base
    (settled 2026-12-03, see "Critical strike" below).
  - WoW and Fellowship both use banded diminishing returns instead. WoW
    takes no penalty to 30% and then 10/20/30/40/50% by band
    ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Combat_rating_system),
    patch 9.0.1 table; the page is marked outdated). Fellowship gives full
    value to 10% and less past it, but its sources disagree on the floor
    past 25%: 0.8× on [Fextralife](https://fellowship.wiki.fextralife.com/Stats),
    58.2% on [FellowBIS](https://fellowbis.com/stats-guide). Both checked
    2026-11-03. The division curve is
    diminishing returns as well, smooth rather than stepped. It was chosen
    because one formula covers every percent stat and there is no band
    table to maintain. What it gives up is the "linear until the
    threshold" feel; revisit here if scaling ever reads as flat.
- **Gear in combat (2026-12-03).** The five equipped pieces, upgrades
  included, are summed by `gearStats` in `client/src/stats.js`. The smithy
  shows the same numbers and the run reads them once at the start, so the
  two cannot disagree. Bag gear does not count. Critical strike followed
  the same day (below).
  - **Every source of player damage is attack power × a coefficient**:
    auto-attack 4, Furious Thrust 8, Brutal Swing 4, Overhead Slam
    20 × n^0.6, the spin tick 9 and the bleed tick 5. At the starting
    scythe's 10 these give the earlier fixed numbers, so tier 1 did not
    move. WoW computes melee ability damage from attack power the same way
    ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Attack_power); since
    Battle for Azeroth every non-caster ability uses it,
    [Wowhead](https://www.wowhead.com/news/battle-for-azeroth-new-formula-for-calculating-ability-damage-281913)),
    and Fellowship's guides rank the main stat from item level first for
    damage, healing and survival
    ([method.gg](https://method.gg/fellowship/heroes/vigour/gear-stats-and-gems)).
    All checked 2026-12-03. With fixed skill damage, a +10 scythe would
    only have doubled the auto-attack, about 20 of the 100 base DPS.
    Heals stay fixed.
  - **All health comes from the four armor pieces**, 500 each, so a +0 set
    is the earlier 2000 and a +10 set is 4000. WoW has derived all health
    from level and stamina since Warlords of Draenor
    ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Stamina), checked
    2026-12-03). The other option was a base of 1000 plus 250 per piece,
    which would cap a full +10 set at 3000. Since monsters reach 2.0× at
    tier 10 and +10 is also 2.0×, a full +10 set at tier 10 meets roughly
    what a +0 set meets at tier 1. Side effect, accepted: fixed heals such
    as the 600 potion are worth less as health grows.
  - **Armor is 28 per piece**, 112 for a set: about 10% less damage at +0
    and about 18% at +10 (224). It was kept small because the tier 1
    numbers were tuned by hand with no player armor.
  - **Player armor cuts every monster hit** — auto-attacks, the charge,
    pools and volleys — with the same `armor / (armor + 1000)`, rounded per
    hit. WoW's armor reduces physical damage only, but nothing here is
    marked physical or magic, so there is nothing to split on.
  - Tooltips show the computed damage for the current attack power, not
    the coefficient, as WoW's do.
- **Critical strike (2026-12-03).** Chance = 5% + `crit / (crit + 1000)`,
  a crit deals double damage, and only the player crits.
  - **The 5% base and the 2× hit match both games.** WoW gives every class
    5% since patch 6.0.2 and describes a crit as "twice your normal
    damage" ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Critical_strike)).
    Fellowship gives every hero 5.00% and calls a crit "doubling their
    effectiveness" ([Fextralife](https://fellowship.wiki.fextralife.com/Stats));
    [FellowBIS](https://fellowbis.com/stats-guide) adds that the 5% sits
    outside the diminishing returns, as it does here. Both checked
    2026-12-03; the Warcraft Wiki page is marked outdated.
  - **Every player hit rolls on its own**: auto-attacks, each target of an
    area skill, each spin tick and each bleed tick. WoW has let all DoTs
    crit since patch 4.0.1
    ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Damage_over_Time)). The
    options not taken were "direct damage only" and "roll once when the
    bleed lands", which swings a whole bleed at once.
  - **Monsters never crit.** Neither game's sources settled whether enemies
    crit players, and a monster crit would make deaths and leaderboard
    times depend more on luck.
  - **Every slot carries 10 crit**, the weapon included, upgraded like the
    other stats: about 9.8% at +0 and 14.1% with all five at +10. Expected
    damage at tier 1 rises by about 10%, the same size as the 10% the armor
    took off incoming damage. Provisional, like the other balance numbers.
  - **The fight stays reproducible.** The combat reducer never calls
    `Math.random`. The dungeon screen picks a seed once per run and the
    state carries a seeded generator (mulberry32) forward, so the same seed
    and the same inputs give the same fight. A state with no seed rolls no
    crits, which keeps every combat test written before crits unchanged.
  - Crit hits float up bigger than the plain size (direct 24 → 48 px, bleed
    24 → 36 px at scale 4) with a 13×12 pixel burst on their left. A
    direct crit and its burst turn gold (the game's highlight color); a
    bleed crit and its burst are purple, so the two still read apart
    by color. The burst was picked over a scythe-cut and a three-ray
    mark; drawn behind the number, every mark blurred the digit "1".
  - **Bleed numbers are purple and plain-hit size (changed 2026-12-06, J).**
    They were dark blood red at half size (12 px), which sank into the red
    health bars and did not say "damage over time". They now share the
    purple of the bleed line over the health bar (`#B15CFF`), and the
    burst picture (`CritBurstBleed.png`) was repainted from red to purple, the
    same five shades with the outline kept. The size is the same as a plain hit, so color alone
    tells the two apart; with several monsters bleeding at once the
    numbers may crowd, which has not been looked at on screen.
  - When several numbers land on one tile, the grid is spaced by the
    largest number in the group, and widens from 2× to 3× the font size
    if any of them carries a burst, so a crit does not cover its
    neighbors.
  - **The smithy does not show crit yet.** At 1280×720 the armor line
    would become "Health 1000 / Armor 56 / Crit 20", 406 px on a 324 px
    paper (measured 2026-12-03); shorter labels and narrower gaps still
    leave it 10 px over. All five pieces carry the same 10 for now, so
    there is nothing to compare. It comes back when the paper is redone for
    the postponed "now → next" display.
- **Bleeds ignore armor**, as in WoW
  ([Warcraft Wiki](https://warcraft.wiki.gg/wiki/Bleed), checked
  2026-11-03). Monster armor does not scale with
  tier (see Dungeon loop and rewards), so the bleed's edge over direct
  damage is the same at every depth — it grows with the target's armor,
  not with the tier.

### Character progression (2026-08-26)

- **No character level, no XP — gear is the only growth axis.**
  Growth comes from drops, upgrading, and set bonuses. Two axes would split
  the headline feature's weight and force monsters to be tuned against tier
  *and* level.
- Monster scaling therefore rides on the tier multiplier alone.
- **Talent points: one per dungeon tier cleared for the first time, ten in
  total.** *(Replaced 2026-12-15: talents are bought once with gold and need
  their tier cleared; there are no points and no reset. See Playtest 1.)* The count is simply `highest_tier_cleared` — clearing tier 5
  having skipped 4 still gives five, and going back for 4 later gives
  nothing extra.
- **Dungeon entry: highest cleared + 2**, capped at tier 10. Cleared tiers
  stay open for farming. Entry costs nothing.
- ~~**Talents reset for free, any time outside a dungeon.**~~ *(Dropped 2026-12-15: a bought talent stays.)* Changing them
  mid-fight is blocked so cooldowns and running effects cannot desync.
- **Starting gear: one lowest-rarity scythe at +0.** The four armor slots
  start empty and fill from drops.
- Talent points are **not stored**: the total derives from
  `highest_tier_cleared`, the spend from `player_talent` rows. That is the
  second derived value in this project, after crop growth.
  **The server still has to verify that talents taken never exceed points
  earned** — deriving prevents a contradictory database, not a lying
  client.

### Survivability (2026-08-26)

WoW and Fellowship both design damage dealers on the assumption that a tank
holds aggro and a healer exists. **We have neither, so every monster is
always hitting the player.** Before this was addressed the only answers
were a potion on a 180-second cooldown, a small heal on one spender, and a
talent not everyone takes — nothing to press the moment a fight goes wrong.

- **Healing potions drop on the ground during a fight and are picked up by
  walking over them.** Modeled on Brann's *Dwarven Medicine* from WoW's
  Delves: thrown near an injured player, restoring health on contact.
- **They appear only while the player is below full health**, on a
  cooldown. Nothing is wasted while unhurt, and it works the same in a
  single-target fight as in a pack — unlike a drop tied to kills.
- Stepping on one heals instantly and consumes it.
- **The pickup heal must stay well below the potion per unit of time.**
  Roughly 15–20% against the potion's 60%. If ground pickups outheal
  potions, Potato loses its only purpose and one of the four crops dies.
- Why this over adding a defensive cooldown skill: **it costs no button.**
  The rotation budget stays at six, and recovery becomes a matter of
  *moving* — which finally gives the grid something to do outside of one
  talent.
- It also pays off an earlier decision: Whirling Slash cannot be
  interrupted but **movement during the channel stays free**, so a player
  can walk onto a pickup mid-channel. Two rules that were set separately
  turn out to combine.
- Remaining numbers — cooldown, heal amount, how long a pickup lingers, and
  how far from the player it lands — are open (see §2).

### Damage events (2026-08-26)

Seven fields per damage instance: timestamp, source skill id, target,
amount, whether it crit, direct hit or DoT tick, and **whether armor
applied**. That last field is not the same as direct-vs-tick, because
bleeds bypass armor. Storing combat logs server-side remains out of scope —
this lives in client memory, and only the shape had to be settled early.

### Scythe talent tree (2026-08-26)

- **Five tiers, one pick per tier, two points each** — exactly the ten
  points available.
- **Thirteen talents.** Having more talents than points is the whole point:
  with ten of each, every player ends up with the same build and the tree
  is just an unlock list.
- Selection rule: **a talent has to change the rotation.** Flat number
  increases are arithmetic rather than a choice, and arithmetic has one
  right answer.
- Full list lives in `spec-note.txt`.

### Seed jackpot (2026-12-10)

A jackpot did not read as one: the harvest strip drew over the sparkles, and 3 seeds changed little
besides the text color.

- **The chance of 3 or more seeds went from 5% to 10%** (the author's choice). The second roll
  is now 10%, so the odds are 72 / 18 / 8 / 2 for 1 to 4 seeds, 1.4 on average.
- **The odds are shown beside the field.** The server computes them from the same rolls it
  harvests with and sends them in `/api/templates`, so the sign cannot fall behind a change.
- **2, 3 and 4 seeds each have a sound.** 2 seeds shows ×2 over the cell; 3 and 4 add a banner, a
  flash and a short shake. Reduced motion keeps the banner and drops the movement.
- The sparkles and ×n are drawn after the harvest strips, and the banner has its own state so the
  next harvest does not cut it off.
- **One key press or click closes the banner** (the author's choice). The click is not swallowed, so
  clicking the next ripe cell closes it and harvests that cell.

### Packed Lunch: Rage into health (2026-12-10)

Playtest feedback: standing still to refill health was dull.

- **Key F. It spends every whole Rage point held and heals 6% of max health per point**, on the
  global cooldown, with no target. Five points are 30%, which stands in for 6 s of resting.
- **The cost is the damage that Rage would have dealt**, as with WoW's Death Strike and Impending
  Victory. Rage is kept between packs, so a saved bar can be eaten after a fight.
- **Rest healing stays at 5% per second.** It is the way back when there is no Rage. (1% since
  2026-12-16, 2% since 2026-12-17.)
- **Healing past max health is lost** and the points are still spent: one rule is easier to read
  than a partial spend.
- Rejected: healing from kills (an orb to step on, a chance, or a fixed share) and healing on a
  critical hit, since neither gives the player a decision. A chance heal on kill was also small: 25% for 10%
  over the 22 regular monsters is about 11 s of resting per run. The healing potion is still
  unbuilt; at one per 180 s it would not remove the waiting.
- The 6% is a first value and has not been balanced by play.

### Playtest 1 (2026-12-15)

The first outside playtest, one player ("Tester 1"). Seven reports and what was
decided. A row says "planned" until it ships.

| Report | Decision |
|---|---|
| Upgrading is too fast when it starts at 100% | +1 to +4 now 90 / 85 / 80 / 75%; the starting grant cut to 5 Seed Crests and 10 Refined Ironroot |
| Waiting to refill health is dull; recover by chance instead | Regular monsters sometimes leave a healing pickup. This reverses the 2026-12-10 rejection under Packed Lunch |
| Cooking needs more dishes, mixed ingredients and several stats | Three two-ingredient dishes |
| Gear should be discardable and have more variety | Discard from the bag is in (a Trash toggle in the Shelter, two clicks to confirm). Variety waits, since it needs drops first |
| More ways to spend gold, such as a shop | Talents are bought with gold: five talents, 100 to 500 gold, each needing its dungeon tier cleared. Shops stay deferred |
| Talents that strengthen skills, such as a wider 4th skill | One talent per tier, bought through `POST /api/talents/:id/buy` (`talent_template`, `player_talent`). Replaced 2026-12-20, see Talent renewal |
| Mounted characters | Not planned: new art with nothing behind it |

### Healing limits (2026-12-16)

The two heals added after playtest feedback made the dungeon too easy (the author's call). Worked out
from the rule numbers, not measured in play: Packed Lunch had no cooldown and could restore about 5%
of maximum health a second on a single target, while a tier-1 pack of four deals at most 1.25% a
second before armor. Pickups added about 110% of maximum health over a run.

- **Packed Lunch has a 25 s cooldown.** A press that fails (full health, under one point) does not
  start it, and kills do not reset it: with 22 monsters a run, a reset would cancel the limit.
- **State is `packedLunch: { readyTick }`**, the same shape as the two cooldown skills, without an
  `endTick` since nothing lasts.
- **A pickup heals 10%, down from 20%, and only on its own tile.** At reach 1 a hero in melee took it
  without wanting to. Walking over it while wounded still takes it.
- **Comparison.** WoW's [Impending Victory](https://warcraft.wiki.gg/wiki/Impending_Victory) is a 30%
  self-heal on a 25 s cooldown that a kill resets, and the
  [Healthstone](https://warcraft.wiki.gg/wiki/Healthstone) cooldown starts only out of combat. Both
  limit how often a heal can be used. Nothing on Fellowship's limits could be checked.
- Rejected: a smaller heal per point (at 3% it still outruns a pack) and harder-hitting monsters (it
  would take over four times the damage and change the conditions of recorded runs).
- The numbers are first values and have not been balanced by play.

### Interrupting the volley (2026-12-16)

Every trash monster played the same: walk in and hit. The Seedspitter now casts, and the answer is an
interrupt (the author's decisions; the numbers are first values, not balanced by play).

- **Volley:** starts 2 s after aggro and again 8 s after each start. After a 0.5 s wind-up it fires
  25 damage (tier 1) every 0.3 s for the rest of 3 s: nine shots, about 11% of base health. Once
  started it keeps firing wherever the player is. Two versions were played and dropped the same day:
  a 2.5 s cast for 200 did not feel like a threat, and a channel that ran until interrupted left no
  choice of when to interrupt.
- **The Seedspitter holds 8 tiles away** and shoots from there, so interrupting it means walking to it.
- **Cork It (F):** melee range, 10 s cooldown, no global cooldown or Rage, usable during Whirling
  Slash. It takes the target if the target is casting, else the adjacent caster that has been casting
  longest. Pressed with nothing to stop, it still goes on cooldown. Packed Lunch moved to C.
- **No lockout:** an interrupted volley only ends early. The next one keeps the 8 s beat.
- **Comparison.** WoW's [Pummel](https://warcraft.wiki.gg/wiki/Pummel) has a 15 s cooldown, and [an
  interrupt used on a target that is not casting is
  wasted](https://warcraft.wiki.gg/wiki/Interruption). Fellowship's
  [Disrupt](https://fellowship.wiki.fextralife.com/Disrupt) has a 20 s cooldown. WoW's interrupts take
  the current target; picking the adjacent caster is a shortcut for a game with one rotation hand.
- **`is_ranged` is a column** on `monster_template`, so the client does not match on the name.
- Not built: a death-cause line.

### Root Drain and less resting (2026-12-16)

- **Root Drain (tier 3+):** the boss channels for 4 s, first 13 s after it appears and then every
  20 s. Each second it heals 3% of its health and adds a stack: every boss hit deals 6% more,
  sixteen stacks at most. Cork It stops the channel; stacks already gained stay, so a late interrupt
  still costs something. A full cast is worth about what one stack was before the per-tick change.
- **The stacks show on the body:** a red tint and a crimson aura that both grow every four stacks, so
  the danger reads without looking at the number.
- **The patterns take turns.** The boss stands still while draining. The charge and Roots wait for it,
  it waits for their warnings, and Roots also waits for a charge warning.
- **The beat is longer than Cork It's cooldown,** so every drain can be stopped.
- **Comparison.** Fellowship guides treat boss casts as ones to interrupt every time, with
  [healing](https://www.method.gg/fellowship/dungeons/the-heart-of-tuzari) among the things a missed
  one does. The author picked this over a damage barrage, a shield and a root.
- **Resting heals 1% per second, down from 5%** (the author's decision): pickups and Packed Lunch
  carry a run now. Potions were considered and left unbuilt, with two heals already there.
- **Resting heals 2% per second, up from 1% (2026-12-17, the author's decision).** Playtest: 1% was too slow,
  and a Bursting pack hurt more than a walk between packs could win back. 2% fills health in 50 s; a pickup
  is worth 5 s of rest and Packed Lunch at five points 15 s. Bursting still stops resting while it is on.
  3% and the old 5% were offered and passed over: they make waiting the easy answer again.

### Talent renewal (2026-12-20)

*(Replaces the five talents sold one per tier, 2026-12-15 and 16.)* Those were bought once with gold,
one per tier, so there was nothing to choose: every player ended with the same five.

- **Points are bought, talents are switched on.** A point costs gold and three crops; bought points
  can be moved between talents at any time for free. Ten points at most; the twelve talents cost 21.
- **Price of point n:** 100×n gold, 3×n each of Wheat, Potato and Chili Pepper, after clearing tier
  2n. The numbers are a first draft. The three crops are the ones that pile up: an upgrade spends
  Ironroot every try, while a dish uses three of a crop once. The sink ends when all ten are bought.
- **Three branches by fight situation:** single target, area, survival. No rows or prerequisites; the
  cost (1 to 3) is what makes a strong talent compete with several small ones.

| Branch | Talent | Cost | Effect |
|---|---|---|---|
| Single | Finishing Thrust | 1 | Furious Thrust on a target at 30% health or less: double Rage |
| Single | Vital Spot | 1 | A Furious Thrust crit gives +0.5 Rage |
| Single | Blood Scent | 2 | Overhead Slam +25% on a bleeding target |
| Single | Peak Season | 3 | During Market Price Rage, a Slam from 2 Rage up costs 1 less, same damage |
| Area | Open Wounds | 1 | Brutal Swing adds 1 s to a bleed, up to its full duration |
| Area | Turned Soil | 1 | Tilling puts a 2-point bleed on monsters that are not bleeding |
| Area | Momentum | 2 | After a full Whirling Slash, the next Brutal Swing that hits makes double Rage |
| Area | Spreading Harvest | 3 | When a bleeding monster dies, its bleed jumps to monsters 1 tile away |
| Survival | Scavenge | 1 | A health pickup also gives 1 Rage |
| Survival | Hearty Lunch | 1 | Packed Lunch healing past full health becomes a shield |
| Survival | Braced Spin | 2 | 30% less damage taken while Whirling Slash channels |
| Survival | Quick Bite | 3 | A successful Cork It interrupt resets Packed Lunch |

- **Comparison.** WoW's Mists of Pandaria rows (pick one of three) were [criticised as having one
  right answer per fight](https://www.engadget.com/2012/09/07/talent-exclusivity-and-the-new-talent-system/);
  the current trees are larger, with
  [choice nodes and capstones](https://www.warcrafttavern.com/wow/news/apex-talents-talent-tree-changes-coming-in-world-of-warcraft-midnight/).
  Fellowship gives a [small point budget to spend on talents of different weight](https://www.method.gg/fellowship/heroes/gunde/talents),
  [changeable for free between runs](https://www.icy-veins.com/fellowship/news/fellowship-beginner-guide-everything-you-need-to-know/).
  The budget and free respec come from Fellowship; the tree is left out, too big for twelve talents.
- **Saving sends the whole list** (`PUT /api/talents`), so switching one off and another on is one
  request and the server checks a single total.
- **Effects live in the combat rules**, looked up by `effect_key`; the server only knows the cost.
- **Talents bought under the old system are deleted without a refund** (the author's decision).

### Call the Swarm (2026-12-20)

- **Call the Swarm (tier 12+):** once, when the boss is at half health, it casts for 2 s and then
  2 Seedspitters and 5 Field Rats join. Cork It cannot stop it (the author's decision, with the tier and
  the monsters). The boss stands still while casting, and takes turns with its other patterns.
- **The swarm is regular monsters** (the author's decision): Raging, Bursting and health pickups apply.
  Seven dying together under Bursting is 7 stacks, 42% of max health over 4 s, so killing order matters.
- **It is a clear condition.** A dead boss does not remove the swarm. Dying during the cast does.
  They are not part of the kill count.
- **Where they land:** rats around the boss, Seedspitters behind it, seen from the player, so they have
  to be walked to. Their volleys can be interrupted like any other.
- **Picture and sound:** a grey cast bar under the boss bar (the reading of an uninterruptible cast),
  the Raging sound, and a puff of smoke under each arrival.
- **Weight:** their base health together is 4000, 83% of the boss's. Time limits are unchanged; both
  numbers and the 2 s cast are first drafts.
- **Comparison.** WoW's [King Dazar calls pets at fixed health marks](https://warcraft.wiki.gg/wiki/Dazar,_The_First_King);
  a Fellowship boss, [Noor, calls a squad now and then](https://www.method.gg/fellowship/dungeons/cithrels-fall).
  A single health mark was picked over a timer: it happens once and at a known point.

---

## 2. Open questions

**Nothing in the design blocks code any more** (2026-08-27). The upgrade
slice has its seven tables named — see `data-model.md` — and gold is a
column on `player`. Scaffolding landed 2026-08-28, and the upgrade and
equipping slices are built on it.

Blocking the dungeon, not the code:

- ~~The two boss mechanics~~ — **one was built on 2026-12-02** (The boss),
  the second is cut. The hard constraint carries over:
  Whirling Slash cannot be interrupted, so anything dodge-or-die has to
  leave a window wider than a 3.5-second channel.
- ~~**Dungeon grid size**~~ — **settled 2026-09-10.** A corridor nine
  tiles tall that scrolls horizontally, sixteen tiles on screen, and a
  volley range of 8 that lands on the screen edge. See Dungeon space
  above.
- ~~**Pack composition**~~ — **settled 2026-09-10.** Eight packs, 22
  monsters, laid out so that four adjacent pairs add to exactly five. See
  Pack layout and chain pulling above. **The counts stay provisional until
  tier-1 numbers exist** — whether 22 fits inside five minutes depends on
  what dies how fast.
- ~~**Tier-1 monster numbers**~~ — **settled 2026-09-15 and 2026-09-26,
  values provisional.** See Tier-1 numbers above. The reasoning that set
  them is kept below. Health, armor, damage, plus the intervals
  and damage for the three mechanics now written (spin, pools, volley).
  Two things to work backwards from:
  - **Time.** Tier 1 allows five minutes, and eight packs plus a boss have
    to fit inside it. The target: **taken one pack at a time the run
    should be tight or a little over, and merging is what buys the
    margin.** Otherwise chain pulling is a convenience rather than the
    skill the layout is built around. That is what sets trash health.
  - **Damage.** Per-monster melee has to stay low, because what the player
    actually absorbs is `melee × monsters attached`, and a merged pair runs
    five to seven deep.
    Difficulty should come from pack size and composition, not from any one
    monster hitting hard — the same shape WoW Mythic+ uses, where a single
    trash mob is trivial and the pull is what kills. It also ties damage to
    survival: clearing a pack faster means taking less, so AoE throughput
    doubles as a defensive stat.
    **The numbers are set against a single pack, not a merged pair** — up
    to four attached rather than seven. Balancing for seven would leave
    one-at-a-time pulling so safe that merging costs nothing, and the
    choice collapses. Setting them at four is what puts the two pressures
    in opposition: **the clock pushes toward merging and the damage
    formula pushes away from it**, and every adjacent pair asks which one
    wins.
  *Blocks: any real balancing.*
  Two constraints are already fixed by the mechanics: the pools may not
  kill on their own — a rough test is surviving a full pull standing in
  them without dropping past half health — and a pull's worth of volleys
  has to sit inside what the healing sources cover.
  **Both survive chain pulling.** The layout never puts two ranged types
  or two elite Bs in adjacent packs, so no merge doubles either source —
  reaching two would take a three-pack pull, which the five-target cap
  already discourages.

Non-blocking:

- **Whirling Slash tick interval.** *Settled 2026-11-17: one tick per
  0.7 s, one per combo point; see "Whirling Slash in code".* It was open
  because the tier-2 talent (bleed spreads to two targets per tick) had
  no defined strength without it. Half-second ticks would reach ~14
  targets over a five-point channel and one-second ticks 6–8; the chosen
  tick reaches 10.
- Whether a spread bleed landing on an already-bleeding target follows the
  pandemic rule.
- **The three healing sources have to be balanced against each other** —
  *provisional values set 2026-09-26, plus a fourth source, out-of-combat
  regeneration; see Tier-1 numbers above.* Still open: the pickup's
  lifetime and spawn distance. The original question:
  the potion (60%, 180s shared cooldown), ground pickups (~15–20%, on a
  cooldown, only while injured), and Whirling Slash's completion heal.
  Open numbers: the pickup's cooldown, heal, lifetime, and spawn distance;
  and the channel heal's amount. **The constraint on all of them is the
  same — none may outheal the potion per unit of time, or Potato has no
  reason to exist.** The channel heal's *condition* is settled (2026-08-27):
  it lands only if at least one tick connected, so walking away from
  everything and finishing the channel heals nothing. Without that, backing
  out of the elite's spin would have been rewarded rather than paid for.
- ~~Whether attack speed varies by scythe~~ — **settled 2026-08-27: fixed
  for the weapon type.** The scythe is medium because its kit is channelled
  AoE — a slow swing would make that rotation sluggish; an axe would be
  slow. Speed follows the role the weapon is built around, not how heavy it
  looks. Speed belongs to the weapon type, not the item, so it is a code
  constant and
  `gear_template` gets no column. Both references point the same way — WoW
  had to invent normalization precisely because per-weapon speed distorted
  ability damage, and its fix was to treat speed as a property of the
  weapon *type*; Fellowship drops per-weapon damage entirely and makes
  attack speed a stat. The decisive argument is ours though: skills scale
  off attack power rather than weapon damage, and auto-attacks generate no
  Rage, so speed would only move auto-attack DPS — a job attack power
  already has. Two knobs doing one job means one of them is dead.
- Tier-3 A and tier-5 A both reward holding to five combo points, which
  cuts against Overhead Slam's deliberately smooth curve. Intended synergy,
  or move one of them?
- Names for the thirteen talents.
- ~~Critical strike's K value~~ — **settled 2026-12-03:** 1000, plus a 5%
  base. See "Critical strike" under Stats. (Base GCD settled 2026-09-15: 1 second.)
- ~~Starting scythe's base stats~~ — **settled 2026-12-03.** The 10 attack
  power placeholder stays: skill coefficients were set so that 10 gives the
  damage tier 1 was tuned with. See "Gear in combat" under Stats.
- ~~Save timing during a dungeon run~~ — **settled 2026-09-14.** The server
  writes twice, at entry and at completion, and takes nothing in between, so
  there is no frame to save. A run whose browser closed stays `ongoing` until
  the next entry closes it as `failed`, timed at `LEAST(now(), start_time +
  time_limit)` so neither a three-day run nor a future `end_time` can be
  recorded. **Resuming was considered and dropped**: keeping pack progress is
  cheap, but closing the cheese it opens — quit at a bad pull, return at full
  health — would require health, cooldowns and positions, which is the mid-run
  saving already rejected. See `api-note.md`.
- Drop details — per-tier rates, duplicate handling, how many items one
  clear can yield.
- Greenhouse screen contents. The grid size itself is settled — 25 plots.
- ~~Pandemic formula specifics.~~ Settled for the single-target bleed on 2026-11-18, see
  "Whirling Slash bleed in code". Only the spread talent's case is still open.
- In-game calendar (days, seasons) or real elapsed time only?
- ~~Farm-themed monster roster~~ — **named 2026-09-30**: Field Rat,
  Thresher, Blight Slug, Seedspitter. Each name hints at its mechanic. The
  boss is Rootmaw (2026-12-02).

---

## 3. Backlog

### Farm

- [x] Crop growth times
- [x] **Field grid size** — 5×5, settled 2026-09-03
- [x] **Planting and harvesting interactions** — per-plot, one POST each
- [x] **Where seeds come from** — harvesting returns them
- [ ] The Greenhouse screen's contents

### Combat

- [x] Scythe skill list — see `spec-note.txt`
- [x] Skill resource system — Rage, combo-point model
- [x] Scythe talent tree — thirteen talents, five tiers
- [x] Skill shapes and ranges in tiles — meters dropped
- [x] Auto-attack rules — primary target only, generates no Rage
- [x] **Aggro, chase, monster attacks and defeat** — built and tested
      2026-11-17, see "Aggro, chase and attacks"
- [x] **Player auto-attack and click targeting** — built and tested
      2026-11-17, numbers provisional
- [ ] Skills, Rage and the trash mechanics in code — Furious Thrust, Brutal
      Swing, Overhead Slam, Whirling Slash (channel, heal and bleed), the
      Rage bar and the GCD are built (2026-11-17 and 2026-11-18), and the
      volley with its interrupt (2026-12-16); the bleed spread talent, Sprint,
      spin and pools are not
- [x] **Trash mechanics** — spin, pools, volley
- [ ] Names for the thirteen talents (owner: Jihwan) — *outside the DoD
      since 2026-11-22*
- [x] The boss, with one mechanic (2026-12-02). The second is cut
- [x] **Monster base numbers and roster** — trash only, provisional,
      2026-09-30. The boss waits on its mechanics
- [ ] Crossbow skill list *(outside the DoD — paper only)*
- [ ] Watering Can skill list *(outside the DoD — paper only)*

### Data model

Table list is settled — see `data-model.md`. What is left:

- [x] **Column names for the upgrade slice** — seven tables, 2026-08-27
- [x] **Where gold lives** — a column on `player`
- [ ] Column names for the remaining three tables, slice by slice. Fifteen
      of eighteen are built: seven from upgrading, three from the farm, five
      from the dungeon
- [x] **Save timing strategy** — settled 2026-09-14, see §2 above
- [ ] **Drop details** — per-tier drop rates, duplicate handling, how many
      items one clear can yield. Recommendation on the table: roll once and
      pick a single winner by weight, rather than rolling each item
      independently, so reward volume stays predictable.

### Progression

- [x] Character growth model — gear only, no character level
- [x] Talent points — one per first tier clear, ten total
- [x] Dungeon entry rules — highest cleared + 2
- [x] **Gear upgrade system design** — specified 2026-08-26

### Systems

- [x] Definition of Done (see §5)
- [x] UI wireframes — hand-drawn on paper 2026-08-26
- [x] Project scaffolding — Express, React, PostgreSQL wired together. Not
      a design item, but it is the other thing standing between here and
      the first line of code
- [ ] REST API endpoint list — the upgrade endpoint first, since it carries
      the server-authoritative roll
- [ ] Accounts and login (see §4 — deferred)
- [x] **Walking into buildings on the main screen** — added 2026-09-08,
      built 2026-11-30. Standing on a door tile enters, coming out stands one
      tile below it, and a step takes 0.18 seconds (0.4 in the dungeon, where
      speed is a rule; 0.25 was tried first and felt slow). The rules are in `client/src/village.js`. The mouse and
      the Tab key no longer enter anything, so phones cannot play.
      The leaderboard moved off the screen's edge to a monument, opened with E
      from a tile beside it: Fellowship shows its leaderboard at a monument in
      the hub, the Monument of Legends.
      Zones are entered by clicking them; walking a character into a door
      reads better. Parked deliberately: the dungeon needs tile movement
      anyway (see Grid movement above), and building it there first means
      building it once. Ours stays four-directional and tile-based, so it is
      Stardew's shape but not its pixel-smooth motion — that was settled for
      the dungeon's sake and the main screen inherits it. Outside the DoD on
      its own.
- [ ] **Key rebinding** — added back on 2026-12-10, after the volume
      sliders; not started (see §4 for why it was deferred). Keys are
      hard-coded in `moveKeys.js`, `Dungeon.jsx` (`KEY_SKILLS`, Tab, R) and
      the `E` handlers in the village screens, while the on-screen key labels
      are written separately in `SkillBar.jsx`, `SignFace.jsx` and
      `controls.js`. First step: one table that both read. Still open: whether
      `E` for Tilling and `E` for interact split.
- [x] **Stat board in the shelter** — added and built 2026-12-10, from a
      player's feedback. Always visible under the wardrobe: Power, Attack,
      Crit, HP and Armor. Power is the average hit with crits counted,
      `attack × (1 + crit chance)`; it ignores HP and armor, and food is not
      included because food is picked at the dungeon door.

---

## 4. Deferred / out of scope

- **Farm plot expansion** — good idea, add later.
- **Shops, all of them** (2026-09-03). A seed shop came up first, since gold
  has no sink and buying seeds would have given it one. Equipment and
  cosmetic wardrobe skins are the same shape and are parked with it. Each
  costs a screen plus a purchase API, and none of them unblocks anything
  else — the farm slice needed a seed supply, and harvesting returning seeds
  answers that for nothing. Note this is a scope call, not the rejection in
  §1 *How gear is obtained*: that one turned down a shop as the way to
  **obtain gear**, and its reasoning ("nothing to farm for") does not carry
  over to seeds. Gold gets its sink from upgrade costs instead (see §1).
- **Accessory gear slots** — added later as a chance drop from dungeons.
- **Accounts and login** — **Google OAuth, confirmed as the approach, but
  deferred.** Since 2026-11-23 each browser is a guest player instead (see
  §1 *Guest players*); before that, every request ran as player 1. Auth
  is nearly independent of game logic, so swapping in real login later
  costs little.
- **Durability, entirely** (2026-08-25). Repair costs were cut first, and
  with nothing to pay for repairs, durability itself was cut too. Item
  instances carry no durability column. The rules written on 2026-08-24
  are parked here for whenever it comes back:
  - armor loses durability on taking damage; weapons on skill use, with
    melee and ranged auto-attacks counting too
  - the Watering Can spec pays no weapon repair cost at all
  - **Note:** cutting this removes one of the Watering Can's three
    differentiators. Its identity now rests on no auto-attack and on haste
    scaling the GCD.
- **Combat meter UI** — the meter itself can wait. Only the damage event
  shape has to be settled early.
- **Legendary items** — per-item unique effects, too large a scope.
- **Co-op dungeons / tank-healer-dps roles** — possible future expansion.
- **Cut from the Definition of Done on 2026-11-22** (see §5 for why):
  - **Dungeon tiers 2 through 10.** The tier rules in §1 stay as designed;
    only tier 1 gets built. **Reopened by the author on 2026-12-02**, with a
    2026-12-09 deadline: the doors, tier scaling, gear stats in combat,
    rewards by tier, the leaderboard and affixes.
  - **New monster kinds and a second boss at higher tiers** (2026-12-03).
    Each needs new art and a new mechanic, about two days apiece, and would
    push the reopened tiers past their deadline.
  - **The Scythe talent tree.** Its thirteen talents stay designed in §1. The lectern in the
    tier-door room sells the twelve talents of the 2026-12-20 renewal instead (see §1).
  - **The boss's second mechanic.** The boss was cut here too, and came back
    with one mechanic on 2026-12-02. A second one, Roots, was added from tier 5
    on 2026-12-06 (see The boss).
  - **Key rebinding.** It was added for fourteen bindings; four skills and
    movement do not need it yet.
- **A commercial (Steam) release** (2026-11-22). The project is built to
  show backend work: an Express server, PostgreSQL, and server-decided
  upgrade rolls. A paid single-player game would want none of that — it
  would mean either paying for a server indefinitely or reworking storage
  for a desktop build — and the content gap to a sellable game is months of
  full-time work. The portfolio version gets finished as designed; a
  release would be a separate project built on top of it. Playtesting the
  public URL with a few friends is in scope.
- **Axe** — dropped as the melee weapon, kept as a candidate for a fourth
  weapon or a talent.
- **Storing combat logs server-side** alongside dungeon records — would
  create real backend work, but expands scope.
- **Sound and brightness options** (2026-08-26; a mute button was added on 2026-12-01). The ESC menu exists for key
  rebinding, which the game genuinely needs with fourteen bindings. Volume
  and brightness were cut the moment it became clear there is no sound
  system to configure and nothing brightness would act on.
- **Interrupting monster casts** (2026-08-26). Deferred because it is three
  features wearing one name: an interrupt skill for every specialization, a
  cast bar UI, and monsters that cast in the first place. Monsters can
  still have telegraphed abilities — they simply resolve, and the answer is
  to move rather than to interrupt. If it comes back, the interrupt should
  not cost a rotation button. *It came back on 2026-12-16 for the one
  specialization that is built: see Interrupting the volley.*
- **Haste as an equipment stat** — see §1 Stats. Kept in the design for the
  Watering Can, which is paper-only.
- **Item level** (2026-08-31). Cut the day the upgrade screen first showed
  it. With every `base_item_level` at 1 the number was the upgrade level
  times five and nothing more, so the screen stated one fact twice and left
  the player to work out how `+3` and `16` were related. Nothing computed
  from it either: stats scale off `upgrade_level` directly, dungeon entry
  off `highest_tier_cleared`. It starts earning its place the day drops
  carry different base levels — and with no migrations, `gear_template` can
  take the column back for the cost of one line.
- **English comments outside the core files** (2026-12-09). Only the files a
  reviewer is most likely to open were rewritten (see §5). The rest stay in
  Korean: most of the client, the server entry files and the SQL scripts
  would cost several times as much again, and the reasoning in them is not
  what an interviewer reads first. README Known limitations says so.

---

## 5. Definition of Done

Agreed 2026-08-25, **re-scoped 2026-11-22.** The point is to fix the
stopping line before building, so scope stops growing. When this list is
full, the project is done. Anything after it is a separate update, not
"still finishing up."

**Why it was re-scoped:** the 2026-08-25 list was drawn before anything
was built and assumed open-ended time. Two fixed dates now bound it — the
infrastructure deadline (2026-12-10) and a move to Canada in January 2027 —
and the priority since 2026-11-20 is infrastructure over new game features.
The cut keeps one complete loop rather than a wide, unfinished game: a
single tier played end to end shows every system working together, while
nine more tiers would mostly be numbers. Everything cut is listed in §4.

**Game**

- [x] Farm home screen: plots, crops, currency
- [x] **The Greenhouse as its own screen** — added 2026-08-26. Planting and
      harvesting moved off the main screen once the layout was drawn.
- [x] **Gear upgrading** — the headline feature
- [x] **Inventory and equipping gear** — added 2026-08-25. Upgrading means
      nothing without somewhere to equip the result.
- [x] **Persistence** — the farm, stacks and gear live in PostgreSQL, so
      closing the browser loses nothing
- [x] Skill resource system — Rage
- [x] **Scythe specialization only** — four skills, Rage and the GCD are
      built (2026-11-17/18). Crossbow and Watering Can stay on paper. One
      working spec is enough to prove the skill; building three triples the
      schedule. The talent tree was cut on 2026-11-22.
- [x] Monster data — the trash roster (2026-09-30). The boss was added on
      2026-12-02.
- [x] **A complete dungeon loop, tier 1 only** — enter -> fight -> clear ->
      rewards (gold and crests) -> spend them on an upgrade. Death shows
      "try again" with no penalty. Narrowed from tiers 1 through 10 on
      2026-11-22. The server pays the clear reward since 2026-11-27. Since the
      same day the client opens and completes runs, shows the timer, kills and
      a clear line with the rewards, and the crests reach the smithy. The
      first full 22-monster run played by hand cleared in 2:57, inside the
      5-minute limit (2026-11-27).
- [x] **Leaderboard** — fastest tier 1 clear, built 2026-11-27, live 2026-11-30. Small, and it is a ranking
      query on the server rather than more screen work. The server stamps
      the start and end times, so the time is its own clock; only "cleared"
      is self-reported.

**Infrastructure** (added 2026-11-22; see §1 *Infrastructure*)

- [x] **CI** — GitHub Actions, merging blocked unless green
- [x] **TypeScript on the server**
- [x] **Docker**
- [x] **Deployed and reachable at a URL, on AWS.** Project 1 was never
      deployed; this one ships.

**Finish** (art and playtesting added 2026-11-22)

- [ ] **Minimum art and sound** — today the screens are icons and plain
      CSS, and that is the first thing an interviewer sees. Split into
      parts on 2026-11-26; the pipeline is in §1 *Art and sound assets*,
      the rendering in §1 *Drawing sprites on the dungeon grid*.
  - [x] A canvas over the dungeon grid, with cells at a fixed pixel size
  - [x] The hero and four monsters from one pack (Ninja Adventure, CC0) —
        this said three until 2026-11-30; the dungeon has four kinds
  - [ ] A pixel UI kit and font across every screen
  - [ ] Icons, generated to match the pack
  - [x] Four skill effects and the hit, from pixelfx
  - [x] Sound effects from the same pack, matched to combat events
  - [ ] Pack credits and an AI disclosure in the README
- [ ] **Playtested** — the public URL played by three to five people
      (friends, family), and what they reported written down along with
      what changed because of it.

- [ ] **Every string the player sees is in English** — fixed 2026-08-31.
      This is a portfolio piece for a job search in Canada, so the screens
      an interviewer opens cannot be in Korean. Written in English from the
      first screen rather than translated at the end: strings sit inline in
      JSX, and the cost of finding them all only grows with the screen
      count. Code comments are a separate question — see below.

- [x] **Core code comments rewritten in English** — added 2026-09-07,
      narrowed to 14 files and done 2026-12-09: `server/services/*.ts`,
      `server/db/schema.sql`, `client/src/combat/rules.js` and the
      `Dockerfile`. Comments were written in Korean while building, because
      they double as the author's own notes on a first real pass through
      this stack. But the reasoning they carry is the most valuable thing in
      this repository, and the people it is written for cannot read Korean.
      **Not a translation.** What survives is why a choice was made, what
      was rejected, and what constraint it leaves behind; history and
      explanations of language features came out. Checked by comparing the
      parsed code of each file before and after, so only comments changed.
      The remaining files stay in Korean — see §4.
