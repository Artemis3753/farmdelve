# Game rules

How the game plays as built. The reasoning and the numbers still on trial are in
[`design-backlog.md`](design-backlog.md); the test cases are in
[`test-plan.md`](test-plan.md).

## Farm, smithy and shelter

The smithy's Craft window refines Ironroot into the upgrade material. The
shelter's Cook window turns the other three crops into food that boosts max
health, attack power or crit chance for one dungeon run. Upgraded gear, up to
`+20`, raises the attack, health, armor and crit chance the hero fights with.

## Combat

The dungeon screen runs combat in the browser. Arrow keys or WASD move one tile
at a time, Esc opens the run menu, monster packs aggro and chase, and both sides
auto-attack.

- **Skills.** Five skills share a global cooldown: two build Rage, three spend
  it. One of the spenders leaves a bleed and one turns Rage into health. Two
  more are cooldowns off the global cooldown: one raises all damage, the other
  marks a patch of ground where enemies take more.
- **Interrupts.** The seed-spitting monster stays eight tiles back and fires
  volleys of seeds, which Cork It, a melee interrupt on its own cooldown, can
  stop. From tier 3 the boss also channels a heal to interrupt; every second it
  gets off makes it hit harder, turn redder and burn with a fiercer aura.
- **Feedback.** A damage meter breaks the damage down by skill. Hits have some
  weight: a monster slides back when struck, and a critical hit shakes the
  corridor and freezes the picture for a moment.

## Talents

A lectern in the room with the tier doors holds twelve talents in three
branches: single target, area and survival. A talent costs one to three points
and switching them is free. Points are bought with gold, Wheat, Potato and Chili
Pepper, ten at most; point n costs 100×n gold and 3×n of each crop, after
clearing tier 2n.

## Tiers and runs

The dungeon's door leads to a room with a door for each of twenty tiers, ten to
a floor; stairs lead between the floors. Doors open up to two tiers above your
best in-time clear.

- **Scaling.** Monsters gain 8% health and damage per tier up to tier 4, 12%
  from tier 5 and 5% from tier 11, so the early tiers can be cleared on skill
  alone and the later ones need upgraded gear.
- **Affixes.** Two affixes, named after retired World of Warcraft Mythic+ ones,
  come in by band. From tier 5 Raging makes a monster hit for double at low
  health, and from tier 12 Bursting leaves a stacking damage-over-time on the
  player each time a monster dies.
- **A run.** A start is confirmed at the door, and after a three-second count
  behind a fence the server opens a run. A panel counts down the time limit
  (five to seven minutes by tier) and the kills.
- **The boss.** The last pack's death brings out a boss with a charge attack.
  From tier 3 it also drinks from its roots, healing and hitting harder unless
  it is interrupted, and from tier 5 it marks circles on the ground that go off
  after two seconds. From tier 12, once at half health, it calls 2 Seedspitters
  and 5 Field Rats. Cork It cannot stop the call, and the run clears only when
  they are dead too.
- **Rewards.** Killing the boss reports the clear, and the server pays gold and
  crests that the smithy can spend. The crest changes with the tier band, ending
  in Heirloom Crests on tiers 11–15 and Prize Crests on 16–20. An overtime clear
  pays half the gold and no crests.

## Training room

A ladder in the room with the tier doors leads down to a training room (press E
on it): one dummy and a cluster of five that never die, move or attack. The
damage meter there counts from the first hit to the last, and R resets it along
with Rage and the cooldowns. It runs in the browser only, with no run on the
server.

## Leaderboard

A leaderboard on the main screen and the clear screen ranks players by their
highest tier cleared in time, then by the fastest time at it. A nickname can be
set on the clear screen.
