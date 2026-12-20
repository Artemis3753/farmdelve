// Combat rules. Plain JS with no React, so it can be tested in node without a
// browser — the reason it is kept apart from the screen (Dungeon.jsx).
//
// Every change goes through combatReducer. A key press records the held
// direction and steps continue each tick; pressing also takes one step at once so
// a tap still moves. MOVE_TICKS spaces the steps, so mashing cannot go faster.
// The same inputs in the same order always give the same result.
//
// Time is counted in integer ticks, not seconds, because adding 0.1 repeatedly
// accumulates float error. Numbers marked provisional are tuned in
// docs/design-backlog.md.

// One tick = 0.1 s. Every design time is a multiple of 0.1, so ticks fit exactly.
export const TICKS_PER_SECOND = 10;

// Corridor size. The height is from the backlog; the length is a loose margin
// past the last pack.
export const CORRIDOR_HEIGHT = 9;
export const CORRIDOR_LENGTH = 90;

// The tile (x) a closed gate blocks. It is left of pack 1's aggro radius, so
// waiting at the gate does not pull the pack.
export const GATE_X = 3;

// Pack n stands at x = n × 10.
const PACK_SPACING = 10;

// Move speed 2.5 tiles/s (provisional). Chasing monsters use it too; if only the
// player were faster, backing away would be free.
export const MOVE_TICKS = 4;

// Aggro radius in tiles. Distance is the larger of the x and y differences, so
// diagonal and straight approaches are the same 5.
const AGGRO_RADIUS = 5;

// Melee range: 1 tile, diagonals included. A chasing monster stops here.
export const MELEE_RANGE = 1;

// How far Tab can select. The screen is 17 tiles wide with the player in the
// middle, so 8 keeps off-screen monsters unselectable.
const TAB_RANGE = 8;

// Used when no stats are passed; only tests do that. The values match the
// constants from before gear was wired in, so the old hand-calculated test
// answers hold. Crit is 0 here, but the base 5% still applies: tests stay stable
// by passing no seed (see createInitialState).
const DEFAULT_STATS = { attackPower: 10, maxHp: 2000, armor: 0, crit: 0 };

// Recovery with no aggroed monster alive: 2% of max health per second. Without any,
// solo damage only piled up. 20% filled during one walk between packs, and at 5%
// pickups and Packed Lunch hardly mattered. 1% was too slow in play: a Bursting
// pack cost more than a whole walk could win back. Resting trades record against safety.
const REST_HEAL_PER_SECOND = 0.02;

// Floor pickups: waiting out the rest heal was the playtest complaint, so a kill
// sometimes leaves health behind. 32 regular monsters give about 8 of them. The
// player has to stand on the tile: at range 1 a melee kill was eaten on the spot,
// whether wanted or not. The delay lets the drop be seen before it can be taken.
const PICKUP_DROP_CHANCE = 0.25;
const PICKUP_HEAL_RATIO = 0.1;
const PICKUP_RANGE = 0;
export const PICKUP_ARM_TICKS = TICKS_PER_SECOND / 2;
// Offsets the drop sequence from the crit one (see createInitialState).
const DROP_SEED_SALT = 0x5bd1e995;

// Auto-attack damage = attack power × coefficient (provisional). All player
// damage has that shape, so upgrading the scythe strengthens every skill equally.
const AUTO_ATTACK_COEFFICIENT = 4;
const PLAYER_ATTACK_TICKS = 2 * TICKS_PER_SECOND;

// Damage reduction = armor / (armor + ARMOR_K); it never reaches 100%.
const ARMOR_K = 1000;

export function armorReduction(armor) {
  return armor / (armor + ARMOR_K);
}

// Crit chance = base 5% + crit / (crit + CRIT_K), the same division shape as
// armor. The base is added outside the diminishing curve, as in WoW and
// Fellowship. Crit damage is 2x, as in both.
const CRIT_K = 1000;
const BASE_CRIT_CHANCE = 0.05;
export const CRIT_MULTIPLIER = 2;

// Gear crit rating → chance. A huge rating exceeds 1 and always crits, which
// tests use to force a crit.
export function critChance(crit) {
  return BASE_CRIT_CHANCE + crit / (crit + CRIT_K);
}

// Seeded pseudo-random generator (mulberry32). Math.random() would break
// "same input, same result". Its position (rngState, a 32-bit integer) lives in
// state and each draw returns the next one. Chosen because it is under ten lines
// and its state is one integer; not cryptographic, which a crit roll does not
// need. Math.imul is 32-bit multiplication; plain * loses low digits.
function nextRandom(rngState) {
  const next = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, rngState: next };
}

// Rolls whether this damage is a crit and returns the state after the draw. With
// no seed (null) it never rolls, so seedless tests keep their exact numbers.
function rollCrit(state) {
  if (state.rngState === null) return { crit: false, state };
  const { value, rngState } = nextRandom(state.rngState);
  // Food's crit bonus is already a probability, so it is added after converting
  // the rating.
  const chance = critChance(state.playerCrit) + (state.playerCritBonus ?? 0);
  return { crit: value < chance, state: { ...state, rngState } };
}

// Rage in integer units: 1c = 10, max 5c = 50. A skill that gives 0.5c then needs
// no decimals.
const RAGE_MAX = 50;

// Global cooldown fixed at 1 s. Auto-attack and consumables do not use it.
export const GCD_TICKS = TICKS_PER_SECOND;

// A skill key pressed this many ticks before the GCD ends is remembered and used
// when it ends, like WoW's spell queue window. Without it a slightly early press
// is dropped and the rotation feels sluggish. The screen uses it to light a slot
// when a press would be accepted.
export const QUEUE_WINDOW_TICKS = 3;

// Skill table. coefficient multiplies attack power (before armor) and rageGain is
// in rage units. A spender has no coefficient: it spends all whole points held
// and spenderDamage works out the damage. An area builder's coefficient and rage
// are per target.
const SKILLS = {
  furiousThrust: { coefficient: 5, rageGain: 10 },
  overheadSlam: { spender: true },
  brutalSwing: { area: true, coefficient: 2.5, rageGain: 5 },
  whirlingSlash: { channel: true },
  packedLunch: { heal: true },
};

// Packed Lunch: each rage point held becomes this share of max health. Waiting out
// the rest heal was dull, and 5 points (30%) stand in for 6 s of standing still, at
// the price of the damage that rage would have dealt. That price alone was too small:
// without a cooldown it healed about 5% a second, four times what a pack deals.
// Kills do not reset it, or 32 of them would cancel the limit.
const LUNCH_HEAL_PER_POINT = 0.06;
export const LUNCH_COOLDOWN_TICKS = secondsToTicks(25);

// Brutal Swing's area: my row plus one row ahead, 3 wide. Two rows ahead reached
// monsters behind the player, so backing off while swinging hit everything.
// Monsters overlap on a tile, so more than 5 can stand in the area and the cap
// matters. 25 per target is half of Furious Thrust, so hitting 2 equals a
// single-target builder.
const SWING_ROWS = 1;
const SWING_HALF_WIDTH = 1;
const SWING_MAX_TARGETS = 5;

// Whirling Slash: a channeled spender. It spins 0.7 s per point, one tick per
// point, hitting every enemy within range 1 for attack power ×
// SPIN_TICK_COEFFICIENT. The coefficient is set so that
// against 4 enemies a GCD of channeling earns as much as Overhead Slam; with one
// target Slam is still better. The math is in the backlog.
const SPIN_TICK_INTERVAL = secondsToTicks(0.7);
const SPIN_TICK_COEFFICIENT = 10;

// Whirling Slash's bleed hits every enemy within melee range when the channel starts.
// Duration is 4 s + 2 s per point, a multiple of the 2 s tick so ticks fit
// exactly. Tick damage ignores armor.
const BLEED_BASE_TICKS = secondsToTicks(4);
const BLEED_TICKS_PER_POINT = secondsToTicks(2);
const BLEED_TICK_INTERVAL = secondsToTicks(2);
// Tick damage = (base + per-point × points) × attack power. Only bleedTickDamage
// turns points into damage, so the tooltip and the real tick share one formula.
const BLEED_BASE_COEFFICIENT = 1;
const BLEED_COEFFICIENT_PER_POINT = 0.4;

// Damage of one bleed tick (before armor, multipliers and crit). The points are
// the value when it was applied, kept in state (bleed.points).
function bleedTickDamage(points, attackPower) {
  return (BLEED_BASE_COEFFICIENT + BLEED_COEFFICIENT_PER_POINT * points) * attackPower;
}

// Pandemic, from WoW: reapplying a bleed carries the remaining time into the new
// duration, up to 30% of it. Refreshing late loses nothing; refreshing early
// discards only the excess.
const BLEED_CARRY_RATIO = 0.3;

export const RAGE_PER_POINT = 10;

// The two cooldowns. Neither uses the GCD: a button that only strengthens the next
// one would break the rotation by eating a GCD, which is why WoW took burst
// cooldowns off it. So they work during a channel too. State is
// { endTick, readyTick }, named like the skill id (Tilling also holds the rift's
// x, y).
export const COOLDOWN_SKILLS = {
  marketPriceRage: { durationTicks: secondsToTicks(15), cooldownTicks: secondsToTicks(60) },
  tilling: { durationTicks: secondsToTicks(15), cooldownTicks: secondsToTicks(30) },
};

// The spec says "+20% attack power", but skills are fixed damage, so read
// literally it would only strengthen auto-attack. It is taken as +20% of all
// damage the player deals.
const MARKET_PRICE_RAGE_MULTIPLIER = 1.2;

// Tilling's rift is fixed where it was cast (the spec assumes a
// position), 1 tile around it; enemies inside take 10% more damage.
const TILLING_MULTIPLIER = 1.1;
const RIFT_RADIUS = 1;

// Overhead Slam damage = 140 × points at attack power 10 (coefficient 14). It
// grows evenly per point, like WoW's Eviscerate, so saving to 5c is strongest. A
// concave curve made the 4th point worth less than the thrust that earned it.
const SPENDER_COEFFICIENT_PER_POINT = 14;

function spenderDamage(points, attackPower) {
  return SPENDER_COEFFICIENT_PER_POINT * points * attackPower;
}

// Talents. state.talents holds the effect keys that are switched on, and each
// number below is paired with the one helper or branch that reads it, so the
// tooltip and the fight share the value. Names and costs are in seed.sql; the
// reasoning is in the backlog ("Talent renewal").
const has = (state, key) => state.talents.includes(key);

// thrust_execute: Furious Thrust builds double Rage on a target this low.
const EXECUTE_HEALTH_RATIO = 0.3;
const EXECUTE_RAGE_MULTIPLIER = 2;
// thrust_crit_rage: extra Rage when Furious Thrust crits.
const CRIT_RAGE_BONUS = 5;

// slam_vs_bleed: Overhead Slam hits a bleeding target harder.
const SLAM_BLEED_MULTIPLIER = 1.25;

// rage_cheap_slam: during Market Price Rage a Slam costs one point less and hits
// as if it did not. From two points only: a free 1-point Slam every GCD would
// beat every builder. With a discount of one, saving to 5 is still the best.
const SLAM_DISCOUNT_MIN_POINTS = 2;

function slamCost(state, points) {
  const discounted = has(state, 'rage_cheap_slam')
    && state.tick < state.marketPriceRage.endTick
    && points >= SLAM_DISCOUNT_MIN_POINTS;
  return discounted ? points - 1 : points;
}

// swing_extends_bleed: each Brutal Swing adds this to a bleed it hits, never past
// the full duration from now, or swinging would keep a bleed up forever.
const SWING_BLEED_EXTEND_TICKS = secondsToTicks(1);
// tilling_bleed: Tilling bleeds what stands in the new rift, as if with this many points.
const TILLING_BLEED_POINTS = 2;
// spin_momentum: the Brutal Swing after a finished Whirling Slash builds more.
const MOMENTUM_RAGE_MULTIPLIER = 2;
// bleed_spread: how far a dead enemy's bleed jumps.
const BLEED_SPREAD_RANGE = 1;

// pickup_rage: Rage for stepping on a pickup.
const PICKUP_RAGE_BONUS = 10;
// channel_guard: share of damage removed while Whirling Slash channels.
const CHANNEL_GUARD_RATIO = 0.3;

function guardMultiplier(state) {
  return state.channel && has(state, 'channel_guard') ? 1 - CHANNEL_GUARD_RATIO : 1;
}

// lunch_shield: what a shield can soak of one hit. The shield has no timer: it is
// at most one Packed Lunch and stays until hit.
function absorb(shield, amount) {
  const absorbed = Math.min(shield, amount);
  return { shield: shield - absorbed, amount: amount - absorbed, absorbed };
}

// The numbers the skill tooltip shows. They point at the constants above, since
// separate tooltip values could drift and make it lie. Units are the rules' own
// (ticks, rage units, factors); turning them into text is the screen's job
// (skills.js). A function because damage needs the attack power: the tooltip
// shows what the current gear really deals, as WoW tooltips do.
const MAX_POINTS = RAGE_MAX / RAGE_PER_POINT;

export function skillNumbers(attackPower, talents = []) {
  const on = (key) => talents.includes(key);
  return {
    furiousThrust: {
      damage: SKILLS.furiousThrust.coefficient * attackPower,
      rageGain: SKILLS.furiousThrust.rageGain,
      // 0 without the talents.
      executeRageGain: on('thrust_execute') ? SKILLS.furiousThrust.rageGain * EXECUTE_RAGE_MULTIPLIER : 0,
      executeRatio: EXECUTE_HEALTH_RATIO,
      critRageBonus: on('thrust_crit_rage') ? CRIT_RAGE_BONUS : 0,
    },
    brutalSwing: {
      // 2.5 leaves a .5 for odd attack power; rounded like the real damage.
      damage: Math.round(SKILLS.brutalSwing.coefficient * attackPower),
      rageGain: SKILLS.brutalSwing.rageGain,
      maxTargets: SWING_MAX_TARGETS,
      // Area = width × depth (my row + SWING_ROWS ahead).
      width: SWING_HALF_WIDTH * 2 + 1,
      depth: SWING_ROWS + 1,
      bleedExtendTicks: on('swing_extends_bleed') ? SWING_BLEED_EXTEND_TICKS : 0,
      momentumRageGain: on('spin_momentum') ? SKILLS.brutalSwing.rageGain * MOMENTUM_RAGE_MULTIPLIER : 0,
    },
    overheadSlam: {
      minPoints: 1,
      maxPoints: MAX_POINTS,
      // Damage by points; [0] is 1 point.
      damageByPoints: Array.from({ length: MAX_POINTS }, (_, i) => spenderDamage(i + 1, attackPower)),
      // Damage factor on a bleeding target, 1 without the talent.
      bleedMultiplier: on('slam_vs_bleed') ? SLAM_BLEED_MULTIPLIER : 1,
      // Rage saved during Market Price Rage, and the fewest points it needs.
      discount: on('rage_cheap_slam') ? RAGE_PER_POINT : 0,
      discountMinPoints: SLAM_DISCOUNT_MIN_POINTS,
    },
    whirlingSlash: {
      minPoints: 1,
      maxPoints: MAX_POINTS,
      // One point is one channel tick, so the interval is the time per point.
      tickTicks: SPIN_TICK_INTERVAL,
      tickDamage: SPIN_TICK_COEFFICIENT * attackPower,
      // Bleed tick damage = base + per-point × points.
      bleedDamage: bleedTickDamage(0, attackPower),
      bleedDamagePerPoint: bleedTickDamage(1, attackPower) - bleedTickDamage(0, attackPower),
      bleedIntervalTicks: BLEED_TICK_INTERVAL,
      bleedBaseTicks: BLEED_BASE_TICKS,
      bleedTicksPerPoint: BLEED_TICKS_PER_POINT,
      // The area is a square centered on the player, like Tilling's rift.
      size: MELEE_RANGE * 2 + 1,
      spreadRange: on('bleed_spread') ? BLEED_SPREAD_RANGE : 0,
      guardRatio: on('channel_guard') ? CHANNEL_GUARD_RATIO : 0,
    },
    corkIt: {
      cooldownTicks: CORK_IT_COOLDOWN_TICKS,
      resetsLunch: on('interrupt_lunch_reset'),
    },
    packedLunch: {
      minPoints: 1,
      maxPoints: MAX_POINTS,
      healRatioPerPoint: LUNCH_HEAL_PER_POINT,
      cooldownTicks: LUNCH_COOLDOWN_TICKS,
      shields: on('lunch_shield'),
    },
    // Not a skill: the health a kill leaves on the floor.
    pickup: {
      rageGain: on('pickup_rage') ? PICKUP_RAGE_BONUS : 0,
    },
    marketPriceRage: {
      ...COOLDOWN_SKILLS.marketPriceRage,
      multiplier: MARKET_PRICE_RAGE_MULTIPLIER,
    },
    tilling: {
      ...COOLDOWN_SKILLS.tilling,
      multiplier: TILLING_MULTIPLIER,
      // The rift is a square centered on where it was cast.
      size: RIFT_RADIUS * 2 + 1,
      bleedPoints: on('tilling_bleed') ? TILLING_BLEED_POINTS : 0,
      bleedTicks: on('tilling_bleed') ? BLEED_BASE_TICKS + TILLING_BLEED_POINTS * BLEED_TICKS_PER_POINT : 0,
    },
  };
}

// The boss (Rootmaw)'s radius: 1 tile from the center, so a 3×3 body close to the
// art's size.
const BOSS_REACH = 1;

// The boss's charge (provisional): a 2 s warning, then it runs that way and hits 3
// tiles wide. It starts every 10 s, the first 6 s after the boss appears so the
// player can read it with the health left from the last pack. 300 damage is 15%
// of max health, so one hit does not kill.
const CHARGE_FIRST_TICKS = secondsToTicks(6);
const CHARGE_INTERVAL_TICKS = secondsToTicks(10);
export const CHARGE_WINDUP_TICKS = secondsToTicks(2);
const CHARGE_LENGTH = 8;
const CHARGE_DAMAGE = 300;

// The boss's second pattern, Roots (provisional), on from tier 5
// (bossMechanicsFor). Three 3×3 circles are marked for 2 s and then burst: one on
// the player's tile at cast, two on nearby tiles. Overlap still deals damage once.
// First at 11 s, then every 12, and it waits while a charge warning is up, so
// patterns held back by the drain do not all start together. 200 damage is 10% of max health,
// lighter than the charge because there are three circles and they come more
// often.
const ROOTS_FIRST_TICKS = secondsToTicks(11);
const ROOTS_INTERVAL_TICKS = secondsToTicks(12);
export const ROOTS_WINDUP_TICKS = secondsToTicks(2);
const ROOTS_COUNT = 3;
export const ROOTS_RADIUS = 1;
const ROOTS_DAMAGE = 200;
// Farthest distance from the player's tile to the other circles: ±4 across, ±3
// down, since the corridor is 9 tall.
const ROOTS_SPREAD_X = 4;
const ROOTS_SPREAD_Y = 3;
// With no seed (tests) the other circles stand 3 tiles left and right of the
// player: not overlapping each other, touching the player's circle.
const ROOTS_FALLBACK_OFFSETS = [{ dx: 3, dy: 0 }, { dx: -3, dy: 0 }];

// Direction is held as a string and the offset looked up only when moving. An
// object in state would make { dx: 1, dy: 0 } === { dx: 1, dy: 0 } false. y grows
// downward, like screen coordinates.
const DIRECTIONS = {
  up:    { dx:  0, dy: -1 },
  down:  { dx:  0, dy:  1 },
  left:  { dx: -1, dy:  0 },
  right: { dx:  1, dy:  0 },
};

// Formation inside a pack: offsets from the pack anchor, filled in order from the
// front. A pack has at most 4 monsters. templates arrives in monster id order, so
// swarms take the front and elites and ranged the back; what melts first to area
// damage stands in front.
const FORMATION = [
  { dx: 0, dy:  0 },
  { dx: 1, dy: -1 },
  { dx: 1, dy:  1 },
  { dx: 2, dy:  0 },
];


// Ranged trash (the Seedspitter) holds this far, and both its auto-attack and its
// volley reach it: the edge of the narrowest view.
export const RANGED_RANGE = 8;

// The volley is a short channel on a fixed beat: after a wind-up it fires for the
// rest of its 3 s, and the next starts 8 s after this one started. It first ran
// until interrupted, which the author traded for something to time Cork It against.
// Damage is per shot at tier 1: nine shots, about 11% of base health.
const VOLLEY_FIRST_TICKS = secondsToTicks(2);
const VOLLEY_INTERVAL_TICKS = secondsToTicks(8);
export const VOLLEY_DURATION_TICKS = secondsToTicks(3);
const VOLLEY_WINDUP_TICKS = secondsToTicks(0.5);
const VOLLEY_SHOT_TICKS = secondsToTicks(0.3);
const VOLLEY_DAMAGE = 25;

// Root Drain, the boss's cast from tier 3: every second it heals and every boss
// hit gets stronger for the rest of the fight, so a late interrupt still costs
// the stacks already gained. Four ticks of 6% keep a missed cast near +25%. The 20 s
// beat is longer than Cork It's cooldown, so every cast can be stopped, and the
// first leaves time for a Cork It spent on the last pack to come back.
const DRAIN_MIN_TIER = 3;
const DRAIN_FIRST_TICKS = secondsToTicks(13);
const DRAIN_INTERVAL_TICKS = secondsToTicks(20);
export const DRAIN_DURATION_TICKS = secondsToTicks(4);
const DRAIN_HEAL_TICKS = secondsToTicks(1);
const DRAIN_HEAL_RATIO = 0.03;
export const EMPOWER_PER_STACK = 0.06;
export const EMPOWER_MAX_STACKS = 16;

// Call the Swarm, from tier 12: once, when the boss is at half health, it casts
// for 2 s and monsters join the fight. Cork It cannot stop it. They are regular
// monsters (Raging, Bursting and pickups apply), so how to kill them is the
// question; their health together is about 83% of the boss's. Matched by name
// because the server sends no role for a monster.
const SUMMON_MIN_TIER = 12;
const SUMMON_HEALTH_RATIO = 0.5;
export const SUMMON_WINDUP_TICKS = secondsToTicks(2);
// Offsets from the boss. toward the player is negative dx, so the Seedspitters
// land behind the boss and have to be walked to.
const SUMMON_ADDS = [
  { name: 'Seedspitter', dx: 6, dy: -3 },
  { name: 'Seedspitter', dx: 6, dy: 3 },
  { name: 'Field Rat', dx: -2, dy: -2 },
  { name: 'Field Rat', dx: -2, dy: 2 },
  { name: 'Field Rat', dx: 2, dy: -2 },
  { name: 'Field Rat', dx: 2, dy: 2 },
  { name: 'Field Rat', dx: 3, dy: 0 },
];

// Cork It, the interrupt. WoW's Pummel is 15 s; 10 s here so it can stop every
// other volley and every drain.
export const CORK_IT_COOLDOWN_TICKS = secondsToTicks(10);

// Turns a seconds value from the server (autoAttackSeconds and so on) into ticks.
export function secondsToTicks(seconds) {
  return Math.round(seconds * TICKS_PER_SECOND);
}

// Monster health and damage compound per tier: 8% for tiers 1–4, 12% for 5–10,
// 5% from tier 11. A flat 8% let +0 gear reach about tier 6 on skill alone; the
// bend at 5 makes upgrades necessary while tiers 1–4 stay unchanged. Past 10 the
// rate drops because +20 gear is only 3x: keeping 12% would put tier 20 at 7.7x.
//
// The server sends tier 1 values and this code, which runs the combat, does the
// multiplying (templates.ts). Armor is not multiplied: it feeds damage
// reduction, and stacking it with the health multiplier would scale too steeply.
const TIER_GROWTH = 0.08;
const HARD_TIER_START = 5;
const HARD_TIER_GROWTH = 0.12;
const DEEP_TIER_START = 11;
const DEEP_TIER_GROWTH = 0.05;

export function tierScale(tier) {
  // Each band only counts its own steps, so the bands join without a break.
  const easySteps = Math.min(tier, HARD_TIER_START - 1) - 1;
  const hardSteps = Math.max(Math.min(tier, DEEP_TIER_START - 1) - (HARD_TIER_START - 1), 0);
  const deepSteps = Math.max(tier - (DEEP_TIER_START - 1), 0);
  return (
    Math.pow(1 + TIER_GROWTH, easySteps) *
    Math.pow(1 + HARD_TIER_GROWTH, hardSteps) *
    Math.pow(1 + DEEP_TIER_GROWTH, deepSteps)
  );
}

// Raging, from WoW keystones: a regular monster at 30% health or less deals double
// damage until it dies. The boss is excluded, as in WoW. "At 30% remaining" is
// measured as at-or-below.
const RAGING_THRESHOLD = 0.3;
const RAGING_MULTIPLIER = 2;

// Bursting, from WoW keystones: each regular monster that dies adds a stack of a
// 4 s damage-over-time on the player. Damage is a share of max health, not a fixed
// value, so the threat stays as gear improves (WoW's old version and Fellowship's
// similar curse do the same). One stack is 6%, so killing a pack of 4 at once
// takes 24% of health over 4 s. 2% per tick hurt too much in play.
const BURSTING_TICK_RATIO = 0.015;
const BURSTING_TICK_INTERVAL = secondsToTicks(1);
// The screen reads this to draw the debuff's sweep. Each stack resets the expiry
// to now + this, so the full length is always this.
export const BURSTING_DURATION = secondsToTicks(4);

// The affixes a tier carries. They are fixed by tier band, not rotated weekly,
// because rotating would make records at the same tier incomparable.
export function affixesFor(tier) {
  // Bursting starts at 12, the second floor's second tier: at 9 the author found it
  // too punishing. WoW also moved it later (keystone 7 to 14, Dragonflight season 2).
  if (tier >= 12) return ['raging', 'bursting'];
  return tier >= 5 ? ['raging'] : [];
}

// The boss patterns for a tier, fixed by band like affixes: the charge always,
// Root Drain from tier 3, Roots from tier 5 (the same boundary as Raging), Call
// the Swarm from tier 12.
export function bossMechanicsFor(tier) {
  const roots = tier >= 5 ? ['roots'] : [];
  const drain = tier >= DRAIN_MIN_TIER ? ['drain'] : [];
  const summon = tier >= SUMMON_MIN_TIER ? ['summon'] : [];
  return ['charge', ...roots, ...drain, ...summon];
}

// Whether this monster is enraged after its health becomes hp. Once enraged it
// stays so; the flag keeps "until death" true regardless of health. The boss is
// the only body with no pack, so packNumber excludes it. Two places lower health
// (damageMonster and bleedStep), so this is collected here.
function enragedAfter(state, monster, hp) {
  if (monster.enraged) return true;
  if (!state.affixes.includes('raging') || monster.packNumber === null) return false;
  return hp <= monster.maxHp * RAGING_THRESHOLD;
}


// Builds one monster's starting values from a template. The caller adds position
// and id.
//
// Scaled values are rounded: health and damage are integers.
function createBody(template, scale) {
  const hp = Math.round(template.hp * scale);
  return {
    monsterTemplateId: template.monsterTemplateId,
    hp,
    // Starting health. A health bar based on the template's hp would pass 100%
    // from tier 2.
    maxHp: hp,
    armor: template.armor,
    // Once aggroed it stays so (no leash).
    aggro: false,
    // Copied from the template like hp. nextAttackTick 0 means it can hit at once,
    // so the first attack lands as soon as it is in range.
    attackDamage: Math.round(template.autoAttack * scale),
    attackTicks: secondsToTicks(template.autoAttackSeconds),
    nextAttackTick: 0,
    // Active bleed: null, or { endTick, nextTickTick }.
    bleed: null,
    // Doubled by Raging (enragedAfter); the screen paints the body red from it.
    enraged: false,
    // Training dummy (src/training.js): never moves or attacks, health does not
    // drop. Only dummies get this field, so dungeon monsters keep their shape.
    ...(template.dummy ? { dummy: true } : {}),
    // Only ranged monsters get these. nextVolleyTick (when a cast may start) is
    // null until aggro, volley is null or { startTick, nextShotTick, endTick }.
    ...(template.isRanged
      ? {
          ranged: true,
          volleyDamage: Math.round(VOLLEY_DAMAGE * scale),
          nextVolleyTick: null,
          volley: null,
        }
      : {}),
  };
}


function summonBodies(monsters, scale, firstId) {
  return SUMMON_ADDS.flatMap(({ name, dx, dy }, i) => {
    const template = monsters.find((m) => m.name === name);
    if (!template) return [];
    // packNumber 0 is no pack of the corridor; it only says "not the boss".
    return [{ ...createBody(template, scale), id: firstId + i, packNumber: 0, summoned: true, offset: { dx, dy } }];
  });
}

// Builds the first state: the pack monsters placed in the corridor from the server's
// monsters and packs. Passed to useReducer as its init argument.
//
// tier scales health and damage once at setup; it does not change mid-fight. The
// default 1 is scale 1.0, so tests that ignore tier fight at template values.
// gateOpen false starts the player waiting in the three entrance tiles. It
// defaults to open because Try again starts at once.
// stats is { attackPower, maxHp, armor, crit } from gearStats (stats.js). Gear
// cannot change mid-run, so it is taken once. Without it DEFAULT_STATS is used,
// which only tests do.
// seed starts the random sequences (32-bit integer); the game passes a fresh one
// per run. Without it neither crits nor drops are rolled, a test-only default.
// talents is the effect keys of the talents the player owns (stats.js talentKeys).
// Like gear they cannot change mid-run, so they are kept as given and the skills
// ask state.talents whether a key is there.
export function createInitialState(monsters, packs, gateOpen = true, tier = 1, stats = DEFAULT_STATS, seed = null, talents = []) {
  const scale = tierScale(tier);
  const placed = [];

  // Slots already filled per pack, so a pack with several rows (swarm + elite)
  // continues from the next formation slot.
  const filled = {};

  for (const row of packs) {
    const template = monsters.find((m) => m.monsterTemplateId === row.monsterTemplateId);

    // A row means "this many of this monster", so expand it by amount.
    for (let i = 0; i < row.amount; i++) {
      const slot = filled[row.packNumber] ?? 0;
      filled[row.packNumber] = slot + 1;

      placed.push({
        ...createBody(template, scale),
        // Array order tells apart two of the same monster.
        id: placed.length,
        packNumber: row.packNumber,
        x: row.packNumber * PACK_SPACING + FORMATION[slot].dx,
        y: Math.floor(CORRIDOR_HEIGHT / 2) + FORMATION[slot].dy,
      });
    }
  }

  // The boss is in no pack. It is only defined here and stands where the last
  // monster died (settleKills).
  const bossTemplate = monsters.find((m) => m.isBoss);
  const boss = bossTemplate
    ? {
        ...createBody(bossTemplate, scale),
        id: placed.length,
        packNumber: null,
        reach: BOSS_REACH,
        // Charge and Roots damage are constants, not template values, so the
        // scaled amount is stored here. hasRoots says whether this tier has Roots,
        // which decides if spawnBoss schedules its first cast.
        chargeDamage: Math.round(CHARGE_DAMAGE * scale),
        rootsDamage: Math.round(ROOTS_DAMAGE * scale),
        hasRoots: bossMechanicsFor(tier).includes('roots'),
        hasDrain: bossMechanicsFor(tier).includes('drain'),
        // The waiting swarm, scaled now like every other body; empty below tier
        // 12 or without those templates. Ids follow the boss's.
        adds: bossMechanicsFor(tier).includes('summon') ? summonBodies(monsters, scale, placed.length + 1) : [],
      }
    : null;

  return {
    tick: 0,
    // The boss body before it appears (no position yet); null after, or in a
    // dungeon without one.
    boss,
    gateOpen,
    // The player's health and stats. `player` holds position only. Health starts
    // full.
    playerHp: stats.maxHp,
    playerMaxHp: stats.maxHp,
    playerAttackPower: stats.attackPower,
    playerArmor: stats.armor,
    // The raw crit rating from gear; converted to a chance on use (critChance).
    playerCrit: stats.crit,
    // Chance added directly by food (0–1); 0 if none or another food.
    playerCritBonus: stats.critBonus ?? 0,
    // Effect keys of the talents switched on; checked with has().
    talents,
    // Current position in the crit random sequence; null means no rolls.
    rngState: seed,
    // Drops draw from their own sequence: sharing one would let each drop roll
    // shift every later crit.
    dropRngState: seed === null ? null : seed ^ DROP_SEED_SALT,
    // Health lying on the floor: { id, x, y, readyTick }, id being the dead
    // monster's. It can be taken from readyTick and never expires.
    pickups: [],
    // This run's affixes (affixesFor). The tier itself is not kept; this is all
    // the rules need mid-fight.
    affixes: affixesFor(tier),
    // Bursting on the player: null, or { stacks, endTick, nextTickTick }. Shaped
    // like bleed. One entry for all stacks: each death adds 1 and resets the expiry.
    bursting: null,
    // True at 0 health; combat then stops.
    defeated: false,
    // True when the last monster (the boss, if any) dies; combat stops like
    // defeated, and the screen reports the clear to the server. An empty corridor
    // is not cleared; movement tests use one.
    cleared: false,
    // Auto-attack target (monster id), or null. The player clicks one; when it
    // dies the rules pick the next.
    targetId: null,
    // Next player attack time; 0 means it can attack at once.
    nextPlayerAttackTick: 0,
    // Rage (integer units, 0–50), the tick the GCD ends (0 = not running), and the
    // skill queued during the GCD (or null).
    rage: 0,
    gcdReadyTick: 0,
    queuedSkill: null,
    // Running channel (Whirling Slash): null, or { ticksLeft, nextTickTick }.
    channel: null,
    // The two cooldowns. endTick: the effect is on while the tick is below it.
    // readyTick: usable again from then (0 = from the start). The rift's position
    // is the player's tile when cast.
    marketPriceRage: { endTick: 0, readyTick: 0 },
    tilling: { endTick: 0, readyTick: 0, x: 0, y: 0 },
    // Packed Lunch has a cooldown but no lasting effect, so no endTick.
    packedLunch: { readyTick: 0 },
    corkIt: { readyTick: 0 },
    // lunch_shield: health that absorbs damage first. spin_momentum: true from a
    // finished channel until the next Brutal Swing that hits.
    shield: 0,
    momentum: false,
    // Left end of the corridor, vertically centered. With pack 1 at x = 10 and the
    // aggro radius 5, it takes five steps to start the first fight.
    player: { x: 0, y: Math.floor(CORRIDOR_HEIGHT / 2), facing: 'right' },
    monsters: placed,
    // Held directions, latest last. The player walks the last; on release it falls
    // back to the one before.
    heldDirections: [],
    nextMoveTick: 0,
    // Combat events this tick (who hit whom, with what, who died). State only holds
    // "now", so the screen cannot pick effects from it; this follows WoW's combat
    // log. It is cleared only at tick start so a skill from a key press is not
    // wiped before the screen draws it.
    events: [],
    // Sequence number for the next event. It is never reset, so the screen draws
    // only events above the last number it drew and never repeats one.
    nextEventSeq: 0,
  };
}


// Appends an event to this tick's list and bumps the number. Returns a new array
// rather than editing the old.
function record(state, event) {
  return {
    ...state,
    events: [...state.events, { seq: state.nextEventSeq, ...event }],
    nextEventSeq: state.nextEventSeq + 1,
  };
}


// Whether the player can stand there. Only the corridor edge and a closed gate
// block; monsters do not.
function canStand(state, x, y) {
  return isInsideCorridor(x, y) && (state.gateOpen || x < GATE_X);
}


function isInsideCorridor(x, y) {
  return x >= 0 && x < CORRIDOR_LENGTH && y >= 0 && y < CORRIDOR_HEIGHT;
}


// Takes one step if a direction is held and the step interval has passed. Used by
// both tick and moveStart; the current time is state.tick.
function stepIfReady(state) {
  const direction = state.heldDirections.at(-1)
  // Nothing held, or MOVE_TICKS have not passed since the last step.
  if (!direction || state.tick < state.nextMoveTick) {
    return state
  }

  const { dx, dy } = DIRECTIONS[direction]
  const x = state.player.x + dx
  const y = state.player.y + dy

  // When blocked, still turn that way. The step is not spent, so it is retried.
  if (!canStand(state, x, y)) {
    return {
      ...state,
      player: { ...state.player, facing: direction },
    }
  }

  return {
    ...state,
    player: { x, y, facing: direction },
    nextMoveTick: state.tick + MOVE_TICKS,
  }
}


// Distance between two spots: the larger of the x and y differences (square
// distance). A multi-tile monster (a boss with reach) is measured to its nearest
// edge. It can go below 0 inside the body, which is fine since every caller asks
// only "within?" or "closer?". WoW widens melee range by body size the same way.
export function distanceBetween(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) - (a.reach ?? 0) - (b.reach ?? 0);
}


// Direction from `from` to `to`: the axis with the larger difference, horizontal
// on a tie.
function directionTo(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}


// Pulls a spot to where a body of this reach fits entirely inside the corridor.
function clampInside({ x, y }, reach) {
  return {
    x: Math.min(Math.max(x, reach), CORRIDOR_LENGTH - 1 - reach),
    y: Math.min(Math.max(y, reach), CORRIDOR_HEIGHT - 1 - reach),
  };
}


// Aggros the whole pack of any monster the player is within radius of.
//
// A whole pack, because a pack is what the dungeon places and what the player
// pulls; one monster alone would blur "a pack is one fight", which the 5-target
// cap math relies on.
function pullPacks(state) {
  const pulled = new Set(
    state.monsters
      .filter((m) => !m.aggro && distanceBetween(m, state.player) <= AGGRO_RADIUS)
      .map((m) => m.packNumber),
  );
  if (pulled.size === 0) return state;

  return {
    ...state,
    monsters: state.monsters.map((m) =>
      pulled.has(m.packNumber) ? { ...m, aggro: true } : m,
    ),
  };
}


// Aggroed monsters each step one tile toward the player.
//
// No pathfinding: the corridor has no walls and monsters do not block each other.
// They step along the longer axis (horizontal on a tie). They move only at
// distance 2 or more, so that axis' difference is never 0, and moving toward the
// player cannot leave the corridor.
//
// Overlap is allowed because with one monster per tile the front three blocked the
// way, so only three ever reached distance 1 and Whirling Slash always hit three.
// Clumping, as WoW monsters do, fixes that.
function chaseStep(state) {
  const { player } = state;

  return {
    ...state,
    monsters: state.monsters.map((m) => {
      // A boss winding up stands still; chasing would put the painted tiles and
      // the real ones apart. A caster stands still too.
      if (!m.aggro || m.dummy || m.charge || m.summon || isCasting(m) || distanceBetween(m, player) <= attackRange(m)) return m;

      const dx = player.x - m.x;
      const dy = player.y - m.y;
      return Math.abs(dx) >= Math.abs(dy)
        ? { ...m, x: m.x + Math.sign(dx) }
        : { ...m, y: m.y + Math.sign(dy) };
    }),
  };
}


// A monster stacked beside the player (distance 1) sidesteps one tile to a less
// crowded neighbor. With free overlap, everything clumps onto one tile and no body
// is visible.
//
// It moves only to a tile with two or more fewer monsters. Moving for a
// one-monster gap makes the destination crowded and two swap places forever. If up
// and down both qualify, it takes the emptier, up on a tie.
//
// Only monsters left or right of the player (corners included) move, and only up
// or down; spreading in all directions made Brutal Swing (the area ahead) hit only
// some. A clump directly above or below has no distance-1 tile up or down, so it
// stays; leaking sideways through a corner left a single target hit.
//
// One monster at a time in id order, each seeing earlier moves, so several do not
// rush into the same empty tile. Aggro is not checked: at distance 1 it is already
// set this tick. It never leaves distance 1, so attack range and Whirling Slash
// are unaffected.
function spreadStep(state) {
  const { player } = state;
  let monsters = state.monsters;
  const crowd = (x, y) => monsters.filter((m) => m.x === x && m.y === y).length;

  for (const { id } of state.monsters) {
    const monster = monsters.find((m) => m.id === id);
    const { x, y } = monster;
    if (distanceBetween(monster, player) !== 1) continue;

    let best = null;
    for (const c of [{ x, y: y - 1 }, { x, y: y + 1 }]) {
      if (!isInsideCorridor(c.x, c.y) || distanceBetween(c, player) !== 1) continue;
      if (crowd(c.x, c.y) > crowd(x, y) - 2) continue;
      if (best === null || crowd(c.x, c.y) < crowd(best.x, best.y)) best = c;
    }
    if (best) monsters = monsters.map((m) => (m.id === id ? { ...m, ...best } : m));
  }

  return { ...state, monsters };
}


// Whether tile (x, y) is inside a winding-up boss's charge lane: from the boss's
// center row to eight tiles past its front edge, 3 wide like the body. Behind it is
// excluded, so passing through the boss to its back also dodges. The screen paints
// the warning with this function too, so painted and real tiles cannot differ
// (like inSwingArea).
export function inChargeLane(boss, x, y) {
  if (!boss.charge) return false;
  const fwd = DIRECTIONS[boss.charge.direction];
  const rx = x - boss.x;
  const ry = y - boss.y;
  const depth = rx * fwd.dx + ry * fwd.dy;
  const side = Math.abs(rx * fwd.dy - ry * fwd.dx);
  return depth >= 0 && depth <= boss.reach + CHARGE_LENGTH && side <= boss.reach;
}


// The boss's charge. When due it picks a direction and starts the warning; on the
// tick the warning ends it hits the lane once and advances eight tiles.
//
// The direction is fixed at the warning's start; tracking would be undodgeable on
// foot. Damage and movement happen in one tick: timing the run separately would add
// a "where is the body now" state, and the warning already gives time to dodge.
function chargeStep(state) {
  const boss = state.monsters.find((m) => m.nextChargeTick !== undefined);
  if (!boss) return state;

  if (!boss.charge) {
    if (state.tick < boss.nextChargeTick || boss.drain || boss.summon) return state;
    const charge = {
      direction: directionTo(boss, state.player),
      releaseTick: state.tick + CHARGE_WINDUP_TICKS,
    };
    return changeMonster(
      record(state, { type: 'cast', source: boss.id, ability: 'charge' }),
      boss.id,
      { charge, nextChargeTick: state.tick + CHARGE_INTERVAL_TICKS },
    );
  }

  if (state.tick < boss.charge.releaseTick) return state;

  const { dx, dy } = DIRECTIONS[boss.charge.direction];
  const end = clampInside(
    { x: boss.x + dx * CHARGE_LENGTH, y: boss.y + dy * CHARGE_LENGTH },
    boss.reach,
  );
  const moved = changeMonster(state, boss.id, { ...end, charge: null });
  if (!inChargeLane(boss, state.player.x, state.player.y)) return moved;
  return damagePlayer(moved, [{ source: boss.id, ability: 'charge', amount: boss.chargeDamage }]);
}


// Whether tile (x, y) is inside a warned Roots circle: 1 tile around the center
// (3×3). The screen paints the warning with this function too.
export function inRoots(boss, x, y) {
  if (!boss.roots) return false;
  return boss.roots.spots.some((s) => Math.abs(x - s.x) <= ROOTS_RADIUS && Math.abs(y - s.y) <= ROOTS_RADIUS);
}


// Picks the circle centers: the first on the player's current tile, the rest near
// the player. Centers are clamped into the corridor; one outside would be half cut
// off and the warning barely visible. With a seed it draws from the random sequence
// and passes the new position on (the same one as crits, so one seed gives one
// sequence).
function pickRootSpots(state) {
  const { x, y } = state.player;
  const spots = [{ x, y }];
  let next = state;

  for (let i = 1; i < ROOTS_COUNT; i++) {
    let dx;
    let dy;
    if (next.rngState === null) {
      ({ dx, dy } = ROOTS_FALLBACK_OFFSETS[(i - 1) % ROOTS_FALLBACK_OFFSETS.length]);
    } else {
      const first = nextRandom(next.rngState);
      const second = nextRandom(first.rngState);
      next = { ...next, rngState: second.rngState };
      dx = Math.floor(first.value * (ROOTS_SPREAD_X * 2 + 1)) - ROOTS_SPREAD_X;
      dy = Math.floor(second.value * (ROOTS_SPREAD_Y * 2 + 1)) - ROOTS_SPREAD_Y;
    }
    spots.push({
      x: Math.min(Math.max(x + dx, 0), CORRIDOR_LENGTH - 1),
      y: Math.min(Math.max(y + dy, 0), CORRIDOR_HEIGHT - 1),
    });
  }
  return { spots, state: next };
}


// The boss's Roots burst. When due it picks the circles and warns; on the tick the
// warning ends it hits the player once if standing in one. Like the charge, the
// circles are fixed at the warning's start, since following would be undodgeable on
// foot.
function rootsStep(state) {
  const boss = state.monsters.find((m) => m.nextRootsTick !== undefined);
  if (!boss) return state;

  if (!boss.roots) {
    if (state.tick < boss.nextRootsTick || boss.drain || boss.charge || boss.summon) return state;
    const { spots, state: picked } = pickRootSpots(state);
    return changeMonster(
      record(picked, { type: 'cast', source: boss.id, ability: 'roots' }),
      boss.id,
      { roots: { releaseTick: state.tick + ROOTS_WINDUP_TICKS, spots }, nextRootsTick: state.tick + ROOTS_INTERVAL_TICKS },
    );
  }

  if (state.tick < boss.roots.releaseTick) return state;

  const released = changeMonster(state, boss.id, { roots: null });
  if (!inRoots(boss, state.player.x, state.player.y)) return released;
  return damagePlayer(released, [{ source: boss.id, ability: 'roots', amount: boss.rootsDamage }]);
}


// A copy of state with one monster's fields changed.
function changeMonster(state, id, changes) {
  return { ...state, monsters: state.monsters.map((m) => (m.id === id ? { ...m, ...changes } : m)) };
}


// The player takes hits. Health drops once by the total and floors at 0, but each
// hit is recorded as its own event so it shows who hit with what.
//
// Armor uses the same formula as for monsters (armor / (armor + ARMOR_K)). Every
// monster hit on the player comes through here, so auto-attacks, charges, circles
// and volleys are all reduced. WoW's armor reduces only physical damage, but there
// is no physical/magic split here. Rounding is per hit, since the event's amount
// must equal the health actually removed.
//
// The Raging double and the boss's drain stacks are applied here for the same
// reason: this is the one place all monster damage passes, so a new monster attack
// needs no extra handling. Rounding is once, at the end, as with armor.
function damagePlayer(state, hits) {
  const kept = (1 - armorReduction(state.playerArmor)) * guardMultiplier(state);
  let shield = state.shield;
  const taken = hits.map((hit) => {
    const source = state.monsters.find((m) => m.id === hit.source);
    const raging = source?.enraged ? RAGING_MULTIPLIER : 1;
    const empowered = 1 + EMPOWER_PER_STACK * (source?.empower ?? 0);
    const soaked = absorb(shield, Math.round(hit.amount * raging * empowered * kept));
    shield = soaked.shield;
    // amount stays what health really lost; absorbed is only there when the shield took some.
    return { ...hit, amount: soaked.amount, ...(soaked.absorbed > 0 ? { absorbed: soaked.absorbed } : {}) };
  });
  const playerHp = Math.max(0, state.playerHp - taken.reduce((sum, hit) => sum + hit.amount, 0));

  let next = state;
  for (const hit of taken) next = record(next, { type: 'damage', target: 'player', ...hit });
  if (playerHp === 0) next = record(next, { type: 'death', target: 'player' });

  return { ...next, playerHp, shield, defeated: playerHp === 0 };
}


function attackRange(monster) {
  return monster.ranged ? RANGED_RANGE : MELEE_RANGE;
}


// The channel Cork It can stop: a volley or the boss's drain, or null.
function isCasting(monster) {
  return Boolean(monster.volley || monster.drain);
}


// A ranged monster's volley. The first cast is due 2 s after aggro and each one
// sets the next 8 s after its own start, stopped or not. A cast starts only within
// range but then keeps firing wherever the player goes.
function volleyStep(state) {
  return state.monsters.reduce(volleyFor, state);
}


function volleyFor(state, monster) {
  if (state.defeated || !monster.ranged || !monster.aggro) return state;

  if (monster.volley) {
    if (state.tick >= monster.volley.endTick) return changeMonster(state, monster.id, { volley: null });
    if (state.tick < monster.volley.nextShotTick) return state;
    const fired = changeMonster(state, monster.id, {
      volley: { ...monster.volley, nextShotTick: state.tick + VOLLEY_SHOT_TICKS },
    });
    return damagePlayer(fired, [{ source: monster.id, ability: 'volley', amount: monster.volleyDamage }]);
  }

  if (monster.nextVolleyTick === null) {
    return changeMonster(state, monster.id, { nextVolleyTick: state.tick + VOLLEY_FIRST_TICKS });
  }
  if (state.tick < monster.nextVolleyTick || distanceBetween(monster, state.player) > RANGED_RANGE) return state;

  return changeMonster(record(state, { type: 'cast', source: monster.id, ability: 'volley' }), monster.id, {
    volley: {
      startTick: state.tick,
      nextShotTick: state.tick + VOLLEY_WINDUP_TICKS,
      endTick: state.tick + VOLLEY_DURATION_TICKS,
    },
    nextVolleyTick: state.tick + VOLLEY_INTERVAL_TICKS,
  });
}


// The boss's Root Drain. The charge and Roots wait while it runs, and it waits for
// their warnings, so the player never has to interrupt and dodge at once. It starts
// at any distance; stopping it means being next to the body.
function drainStep(state) {
  const boss = state.monsters.find((m) => m.nextDrainTick !== undefined);
  if (!boss || state.defeated) return state;

  if (!boss.drain) {
    if (state.tick < boss.nextDrainTick || boss.charge || boss.roots || boss.summon) return state;
    return changeMonster(record(state, { type: 'cast', source: boss.id, ability: 'drain' }), boss.id, {
      drain: {
        startTick: state.tick,
        nextHealTick: state.tick + DRAIN_HEAL_TICKS,
        endTick: state.tick + DRAIN_DURATION_TICKS,
      },
      nextDrainTick: state.tick + DRAIN_INTERVAL_TICKS,
    });
  }

  if (state.tick < boss.drain.nextHealTick) return state;

  const hp = Math.min(boss.maxHp, boss.hp + Math.round(boss.maxHp * DRAIN_HEAL_RATIO));
  const healed = record(state, { type: 'drain', source: boss.id, amount: hp - boss.hp });
  const empower = Math.min(EMPOWER_MAX_STACKS, boss.empower + 1);
  // first marks the cast's first tick, so the screen warns once per cast.
  const first = state.tick === boss.drain.startTick + DRAIN_HEAL_TICKS;
  const drain = state.tick < boss.drain.endTick
    ? { ...boss.drain, nextHealTick: state.tick + DRAIN_HEAL_TICKS }
    : null;
  return changeMonster(record(healed, { type: 'empower', source: boss.id, stacks: empower, first }), boss.id, {
    hp,
    empower,
    drain,
  });
}


// Call the Swarm. It takes turns with the other patterns: it waits for a warning
// or a drain to finish, and they wait for it. It is not in isCasting, so Cork It
// cannot pick it. A boss that dies during the cast takes the swarm with it.
function summonStep(state) {
  const boss = state.monsters.find((m) => m.adds?.length);
  if (!boss || state.defeated) return state;

  if (!boss.summon) {
    if (boss.hp > boss.maxHp * SUMMON_HEALTH_RATIO || boss.charge || boss.roots || boss.drain) return state;
    return changeMonster(record(state, { type: 'cast', source: boss.id, ability: 'summon' }), boss.id, {
      summon: { releaseTick: state.tick + SUMMON_WINDUP_TICKS },
    });
  }
  if (state.tick < boss.summon.releaseTick) return state;

  // Mirrored so that positive dx is always away from the player.
  const away = boss.x < state.player.x ? -1 : 1;
  const joined = boss.adds.map(({ offset, ...body }) => ({
    ...body,
    ...clampInside({ x: boss.x + away * offset.dx, y: boss.y + offset.dy }, 0),
    aggro: true,
    // Like the boss: no hit on the tick it appears.
    nextAttackTick: state.tick + body.attackTicks,
  }));
  const emptied = changeMonster(state, boss.id, { summon: null, adds: [] });
  const arrived = { ...emptied, monsters: [...emptied.monsters, ...joined] };
  return joined.reduce((s, m) => record(s, { type: 'spawn', target: m.id }), arrived);
}

// Cork It stops one adjacent cast: the target's if it is casting, else the one
// that has been casting longest. It ignores the GCD and a channel, like WoW's kicks.
// Pressing it with nothing to stop still starts the cooldown, so it has to be
// timed against a cast.
function castInterrupt(state) {
  if (state.tick < state.corkIt.readyTick) return state;

  const startOf = (m) => (m.volley ?? m.drain).startTick;
  const casting = state.monsters.filter((m) => isCasting(m) && distanceBetween(m, state.player) <= MELEE_RANGE);
  const victim =
    casting.find((m) => m.id === state.targetId) ?? casting.toSorted((a, b) => startOf(a) - startOf(b))[0];
  const pressed = {
    ...record(state, { type: 'cast', source: 'player', ability: 'corkIt' }),
    corkIt: { readyTick: state.tick + CORK_IT_COOLDOWN_TICKS },
  };
  if (!victim) return pressed;

  // interrupt_lunch_reset: only a real stop resets the lunch, not a wasted press.
  const rewarded = has(state, 'interrupt_lunch_reset') ? { ...pressed, packedLunch: { readyTick: state.tick } } : pressed;

  return changeMonster(
    record(rewarded, { type: 'interrupt', source: 'player', target: victim.id, ability: 'corkIt' }),
    victim.id,
    victim.drain ? { drain: null } : { volley: null },
  );
}


// Monsters in range whose attack is due hit the player. Nothing more hits once
// the player is already dead.
//
// The swing timer (nextAttackTick) runs regardless of range: out of range it only
// cannot hit, and a monster that just hit and chases back still waits out the
// interval. Several can hit in one tick.
//
// Melee does not check aggro: range 1 is inside aggro radius 5, and aggro is set
// earlier in the same tick. Ranged reaches farther than that radius, so it must.
function attackStep(state) {
  if (state.defeated) return state;

  const swinging = state.monsters.filter(
    (m) =>
      !m.dummy &&
      !m.charge &&
      !m.summon &&
      !isCasting(m) &&
      (!m.ranged || m.aggro) &&
      distanceBetween(m, state.player) <= attackRange(m) &&
      state.tick >= m.nextAttackTick,
  );
  if (swinging.length === 0) return state;

  const swingingIds = new Set(swinging.map((m) => m.id));
  const hit = damagePlayer(
    state,
    swinging.map((m) => ({
      source: m.id,
      ability: 'autoAttack',
      amount: m.attackDamage,
      // Fired from farther than a tile, so the screen draws it flying. The screen
      // cannot tell from the bodies: one arriving this tick is still drawn behind.
      ...(distanceBetween(m, state.player) > MELEE_RANGE ? { shot: true } : {}),
    })),
  );

  return {
    ...hit,
    monsters: state.monsters.map((m) =>
      swingingIds.has(m.id) ? { ...m, nextAttackTick: state.tick + m.attackTicks } : m,
    ),
  };
}


// The id of the aggroed monster nearest the player, or null. On a tie the lower id
// wins, so the same input always picks the same target. Unaggroed monsters are
// skipped so a sleeping pack is never woken automatically.
function nearestAggroedId(monsters, player) {
  let best = null;
  for (const m of monsters) {
    if (!m.aggro) continue;
    const closer = best === null || distanceBetween(m, player) < distanceBetween(best, player);
    const tiedButEarlier =
      best !== null && distanceBetween(m, player) === distanceBetween(best, player) && m.id < best.id;
    if (closer || tiedButEarlier) best = m;
  }
  return best === null ? null : best.id;
}


// Tab: moves the target to the next monster in order of distance. With no target
// it picks the nearest; after the last it wraps to the nearest. On a tie the lower
// id comes first (the array is in id order and sort keeps tie order).
//
// Only monsters within the half-width on screen (TAB_RANGE) count. Aggro is not
// checked: as in WoW, a pack that is not fighting can be selected, and selecting
// does not wake it. With nobody in range the target stays.
function cycleTarget(state) {
  const near = state.monsters.filter((m) => distanceBetween(m, state.player) <= TAB_RANGE);
  if (near.length === 0) return state;

  near.sort((a, b) => distanceBetween(a, state.player) - distanceBetween(b, state.player));
  // If the current target is not in the list, findIndex gives -1 and the result
  // is index 0, the nearest.
  const current = near.findIndex((m) => m.id === state.targetId);
  return { ...state, targetId: near[(current + 1) % near.length].id };
}


// Damages the target (auto-attack and skills both use this). If hp reaches 0 the
// monster is removed and the nearest aggroed monster becomes the new target (none
// if there is none).
function hitTarget(state, target, rawDamage, ability) {
  return retargetIfLost(damageMonster(state, target, rawDamage, ability));
}

// Damages one monster: reduced by armor, rounded, and removed at hp 0. The target
// is left alone, so a skill hitting several retargets once after all hits
// (retargetIfLost). ability is the event's name ('autoAttack' or a SKILLS key). The
// event's amount is after armor; overkill is not recorded since nothing reads it.
function damageMonster(state, monster, rawDamage, ability) {
  // Crit is rolled per hit: an area skill hitting five rolls five times (WoW does
  // too).
  const rolled = rollCrit(state);
  const critMultiplier = rolled.crit ? CRIT_MULTIPLIER : 1;

  // Cooldown multiplier, crit and armor are multiplied together and rounded once
  // at the end; rounding midway would add error twice.
  const damage = Math.round(
    rawDamage * damageMultiplier(state, monster) * critMultiplier * (1 - armorReduction(monster.armor)),
  );
  // A dummy still records the hit (number, meter) but keeps its health.
  const hp = monster.dummy ? monster.hp : monster.hp - damage;

  // The event's crit tells the screen to draw a bigger number. Only player damage
  // has it; monsters cannot crit.
  const hit = record(rolled.state, {
    type: 'damage', source: 'player', target: monster.id, ability, amount: damage, crit: rolled.crit,
  });
  if (hp > 0) {
    const enraged = enragedAfter(state, monster, hp);
    // The enrage event fires only when it turns on, so the screen can show the mark
    // and sound without remembering the last value. A hit that kills from above 30%
    // never comes here, so no event.
    const marked = enraged && !monster.enraged ? record(hit, { type: 'enrage', target: monster.id }) : hit;
    return { ...marked, monsters: state.monsters.map((m) => (m.id === monster.id ? { ...m, hp, enraged } : m)) };
  }
  // The body in state, not the argument: an earlier hit of the same swing may
  // already have spread a bleed onto it.
  const dead = state.monsters.find((m) => m.id === monster.id);
  const rest = state.monsters.filter((m) => m.id !== monster.id);
  return settleKills(
    {
      ...dropPickup(addBurstStack(record(hit, { type: 'death', target: monster.id }), monster), monster),
      monsters: has(state, 'bleed_spread') ? spreadBleed(rest, dead, state.tick) : rest,
    },
    monster,
  );
}

// bleed_spread: what is left of a dead enemy's bleed moves to everything next to
// it, unless a longer one is already there. The receiver keeps its own tick time.
function spreadBleed(monsters, dead, tick) {
  if (!dead.bleed || dead.bleed.endTick <= tick) return monsters;
  const { endTick, points } = dead.bleed;

  return monsters.map((m) => {
    if (distanceBetween(m, dead) > BLEED_SPREAD_RANGE) return m;
    if (m.bleed && m.bleed.endTick >= endTick) return m;
    return { ...m, bleed: { endTick, points, nextTickTick: m.bleed?.nextTickTick ?? tick + BLEED_TICK_INTERVAL } };
  });
}

// Adds a Bursting stack when a monster dies. Unchanged if the run has no Bursting
// or the monster is the boss: the boss is excluded as in WoW, and its death clears
// the run so the stack would never tick anyway. Two places kill monsters
// (damageMonster and bleedStep), so this is collected here (like settleKills).
//
// A new stack only resets the expiry to now + 4 s and keeps the next tick time,
// like a bleed refresh; restarting the tick timer would let a kill just before a
// tick delay that tick.
function addBurstStack(state, monster) {
  if (!state.affixes.includes('bursting') || monster.packNumber === null) return state;
  const endTick = state.tick + BURSTING_DURATION;
  const bursting = state.bursting
    ? { stacks: state.bursting.stacks + 1, endTick, nextTickTick: state.bursting.nextTickTick }
    : { stacks: 1, endTick, nextTickTick: state.tick + BURSTING_TICK_INTERVAL };
  // The stack event: the screen sends an orb from source (the dead monster) to the
  // player. The boss and affix checks live here so the screen need not know the
  // rules.
  return record({ ...state, bursting }, { type: 'burst', source: monster.id, target: 'player' });
}

// Rolls whether a dead monster leaves a pickup on its tile. The boss is excluded:
// its death ends the run. Called wherever addBurstStack is.
function dropPickup(state, monster) {
  if (state.dropRngState === null || monster.packNumber === null) return state;
  const { value, rngState } = nextRandom(state.dropRngState);
  if (value >= PICKUP_DROP_CHANCE) return { ...state, dropRngState: rngState };
  const pickup = { id: monster.id, x: monster.x, y: monster.y, readyTick: state.tick + PICKUP_ARM_TICKS };
  // The screen draws the sprout rising from this event, not from the list.
  const dropped = record(state, { type: 'drop', x: monster.x, y: monster.y });
  return { ...dropped, dropRngState: rngState, pickups: [...state.pickups, pickup] };
}

// The check after a monster is removed. If any remain, nothing changes; if none,
// the boss is placed at spot (where the last one died); with no boss it is a clear.
// Two places remove monsters (damageMonster and bleedStep), so this is collected
// here. It resolves at once even when a key press made the kill.
function settleKills(state, spot) {
  if (state.monsters.length > 0) return state;
  if (state.boss) return spawnBoss(state, spot);
  return { ...state, cleared: true };
}

// Places the waiting boss at spot, pulled inward if against a wall. It appears
// aggroed, so rest healing stops from that tick; its first attack is one interval
// later, since a hit the instant it appears could not be avoided.
function spawnBoss(state, spot) {
  return {
    ...state,
    boss: null,
    monsters: [{
      ...state.boss,
      ...clampInside(spot, state.boss.reach),
      aggro: true,
      nextAttackTick: state.tick + state.boss.attackTicks,
      // While warning: { direction, releaseTick } (fixed direction and the tick the
      // charge fires); otherwise null.
      charge: null,
      nextChargeTick: state.tick + CHARGE_FIRST_TICKS,
      // While a Roots warning is up: { releaseTick, spots } (burst tick and circle
      // centers); otherwise null. On tiers without Roots there is no nextRootsTick,
      // so rootsStep finds no boss and passes.
      roots: null,
      ...(state.boss.hasRoots ? { nextRootsTick: state.tick + ROOTS_FIRST_TICKS } : {}),
      // drain is null or { startTick, nextHealTick, endTick }; empower counts the
      // ticks it got off. Like Roots, tiers without it have no nextDrainTick.
      drain: null,
      empower: 0,
      // While Call the Swarm is casting: { releaseTick }; otherwise null.
      summon: null,
      ...(state.boss.hasDrain ? { nextDrainTick: state.tick + DRAIN_FIRST_TICKS } : {}),
    }],
  };
}

// The multiplier on player damage to this monster. Each active cooldown multiplies
// (both: 1.2 × 1.1 = 1.32). They multiply rather than add because they come from
// different sources, so no "same kind adds" grouping rule is needed.
function damageMultiplier(state, monster) {
  let multiplier = 1;
  if (state.tick < state.marketPriceRage.endTick) multiplier *= MARKET_PRICE_RAGE_MULTIPLIER;
  if (inRift(state, monster)) multiplier *= TILLING_MULTIPLIER;
  return multiplier;
}

// Whether spot (a tile or a monster) is inside the active rift; always false when
// it is off. The screen paints the rift tiles with this too. A multi-tile boss
// counts if any tile touches (distanceBetween measures to the edge).
export function inRift(state, spot) {
  return state.tick < state.tilling.endTick && distanceBetween(spot, state.tilling) <= RIFT_RADIUS;
}


// If the target died, picks the nearest aggroed monster as the new one (none if
// there is none). If there was no target, or it is alive, nothing changes: a skill
// swung without a target that kills something does not create a selection.
function retargetIfLost(state) {
  if (state.targetId === null || state.monsters.some((m) => m.id === state.targetId)) return state;
  return { ...state, targetId: nearestAggroedId(state.monsters, state.player) };
}


// The player's auto-attack: hits once when the target is within 1 tile and the
// attack is due.
//
// Its timer (nextPlayerAttackTick) runs regardless of range, like a monster's:
// with no target or out of range it only cannot hit. It ignores the GCD, since
// auto-attack uses neither a button nor the GCD. It runs after monster attacks
// (advanceCombat), so a player killed this tick cannot hit.
function playerAttackStep(state) {
  if (state.defeated) return state;

  const target = state.monsters.find((m) => m.id === state.targetId);
  if (!target) return state;
  if (distanceBetween(target, state.player) > MELEE_RANGE) return state;
  if (state.tick < state.nextPlayerAttackTick) return state;

  return {
    ...hitTarget(state, target, state.playerAttackPower * AUTO_ATTACK_COEFFICIENT, 'autoAttack'),
    nextPlayerAttackTick: state.tick + PLAYER_ATTACK_TICKS,
  };
}


// Rage into health, so no target or range is needed. Like a spender it takes every
// whole point, even when part of the heal runs past max health: one rule is easier
// to read than a partial spend. At full health, under one point or on cooldown it
// does nothing, so a press that fails does not start the cooldown. The event holds
// the health actually gained.
function castHealSkill(state, skillId) {
  const points = Math.floor(state.rage / RAGE_PER_POINT);
  if (points < 1 || state.playerHp >= state.playerMaxHp) return state;
  if (state.tick < state.packedLunch.readyTick) return state;

  const heal = Math.round(state.playerMaxHp * LUNCH_HEAL_PER_POINT * points);
  const playerHp = Math.min(state.playerMaxHp, state.playerHp + heal);
  const cast = record(state, { type: 'cast', source: 'player', ability: skillId });
  const healed = record(cast, {
    type: 'heal', source: 'player', target: 'player', ability: skillId, amount: playerHp - state.playerHp,
  });

  // lunch_shield: what ran past full health. A smaller lunch never shrinks a shield.
  const overheal = state.playerHp + heal - playerHp;
  const shield = has(state, 'lunch_shield') ? Math.max(state.shield, overheal) : state.shield;

  return {
    ...healed,
    playerHp,
    shield,
    rage: state.rage - points * RAGE_PER_POINT,
    gcdReadyTick: state.tick + GCD_TICKS,
    packedLunch: { readyTick: state.tick + LUNCH_COOLDOWN_TICKS },
  };
}

// Uses a skill. It fires only with a target within 1 tile; otherwise it returns
// state unchanged, spending no damage, rage or GCD. On success it deals damage,
// builds rage (builder, up to 5c) or spends it (spender), and starts the GCD. A
// spender needs at least 1c; with 0.5c left over it spends only whole points and
// keeps the rest.
function castSkill(state, skillId) {
  const skill = SKILLS[skillId];
  if (!skill) return state;
  if (skill.area) return castAreaSkill(state, skill, skillId);
  if (skill.channel) return castChannelSkill(state, skillId);
  if (skill.heal) return castHealSkill(state, skillId);

  const target = state.monsters.find((m) => m.id === state.targetId);
  if (!target) return state;
  if (distanceBetween(target, state.player) > MELEE_RANGE) return state;

  const points = Math.floor(state.rage / RAGE_PER_POINT);
  if (skill.spender && points < 1) return state;

  const bleeding = target.bleed && has(state, 'slam_vs_bleed') ? SLAM_BLEED_MULTIPLIER : 1;
  const rawDamage = skill.spender
    ? spenderDamage(points, state.playerAttackPower) * bleeding
    : skill.coefficient * state.playerAttackPower;

  // The cast is recorded only once the skill is certain to fire; a skill that
  // cannot fire returned above with no event.
  const cast = record(state, { type: 'cast', source: 'player', ability: skillId });
  const hit = hitTarget(cast, target, rawDamage, skillId);

  const rage = skill.spender
    ? state.rage - slamCost(state, points) * RAGE_PER_POINT
    : Math.min(RAGE_MAX, state.rage + builderRage(state, skill, target, critBy(hit, cast.nextEventSeq, skillId)));

  return { ...hit, rage, gcdReadyTick: state.tick + GCD_TICKS };
}


// Whether this cast's own hit was a crit.
function critBy(state, fromSeq, ability) {
  return state.events.some((e) => e.seq >= fromSeq && e.type === 'damage' && e.ability === ability && e.crit);
}


// Rage from Furious Thrust. thrust_execute reads the health before the hit.
function builderRage(state, skill, target, crit) {
  const execute = has(state, 'thrust_execute') && target.hp <= target.maxHp * EXECUTE_HEALTH_RATIO;
  const bonus = crit && has(state, 'thrust_crit_rage') ? CRIT_RAGE_BONUS : 0;
  return skill.rageGain * (execute ? EXECUTE_RAGE_MULTIPLIER : 1) + bonus;
}

// Whether tile (x, y) is in the player's Brutal Swing area (3 tiles in my row + 3
// in the row ahead). My row is included because the player can walk through
// monsters, and without it only overlapping enemies would be missed. fwd gives
// "tiles ahead" (depth, 0 for my row) and "tiles sideways" (side), so one formula
// works in all four directions. The screen paints the area with this function too,
// so painted and real tiles cannot differ.
export function inSwingArea(player, x, y) {
  const fwd = DIRECTIONS[player.facing];
  const rx = x - player.x;
  const ry = y - player.y;
  const depth = rx * fwd.dx + ry * fwd.dy;
  const side = Math.abs(rx * fwd.dy - ry * fwd.dx);
  return depth >= 0 && depth <= SWING_ROWS && side <= SWING_HALF_WIDTH;
}


// Whether tile (x, y) is in Whirling Slash's area, a square around the player. The
// screen paints the spin with this function, so painted and real tiles cannot
// differ. Monsters are tested with distanceBetween directly, which also counts a
// boss's body.
export function inSpinArea(player, x, y) {
  return distanceBetween({ x, y }, player) <= MELEE_RANGE;
}


// The direction to face when using Brutal Swing. Since the player walks through
// monsters, an arrow key cannot turn in place (it walks), so the skill turns toward
// the target.
//
// If the target is already in the area (my tile included) it does not turn, so the
// skill never overrides a deliberate facing. Otherwise it turns along the larger
// axis, horizontal on a tie.
function facingToward(player, target) {
  return swingReaches(player, target) ? player.facing : directionTo(player, target);
}


// Whether any tile of the monster's body is in the Brutal Swing area.
function swingReaches(player, monster) {
  const reach = monster.reach ?? 0;
  for (let y = monster.y - reach; y <= monster.y + reach; y++) {
    for (let x = monster.x - reach; x <= monster.x + reach; x++) {
      if (inSwingArea(player, x, y)) return true;
    }
  }
  return false;
}


// Up to 5 monsters in the area to hit. Past 5, the selected target goes first (if
// in the area), then the nearest to the player. On a tie the lower id wins; the
// array is in id order and sort keeps tie order, so ids need no comparison.
function swingTargets(state) {
  const inArea = state.monsters.filter((m) => swingReaches(state.player, m));

  const isTarget = (m) => (m.id === state.targetId ? 0 : 1);
  inArea.sort(
    (a, b) =>
      isTarget(a) - isTarget(b) ||
      distanceBetween(a, state.player) - distanceBetween(b, state.player),
  );
  return inArea.slice(0, SWING_MAX_TARGETS);
}


// Uses an area skill. No target selection or range check (the area is the range):
// it fires and spends the GCD even if it hits nobody (a whiff). Each target hit
// builds rage, kills included. A whiff still records the cast, since the swing
// effect must be drawn even when nobody is hit (WoW's SPELL_CAST_SUCCESS).
//
// It turns toward the selected target before choosing whom to hit; with no target
// it keeps its facing.
function castAreaSkill(state, skill, skillId) {
  const target = state.monsters.find((m) => m.id === state.targetId);
  const turned = target
    ? { ...state, player: { ...state.player, facing: facingToward(state.player, target) } }
    : state;
  const hit = swingTargets(turned);

  let next = record(turned, { type: 'cast', source: 'player', ability: skillId });
  for (const monster of hit) next = damageMonster(next, monster, skill.coefficient * state.playerAttackPower, skillId);

  if (has(state, 'swing_extends_bleed')) next = extendBleeds(next, hit);

  // spin_momentum is spent only by a swing that hits something.
  const boost = state.momentum ? MOMENTUM_RAGE_MULTIPLIER : 1;

  return {
    ...retargetIfLost(next),
    rage: Math.min(RAGE_MAX, state.rage + hit.length * skill.rageGain * boost),
    momentum: state.momentum && hit.length === 0,
    gcdReadyTick: state.tick + GCD_TICKS,
  };
}


// swing_extends_bleed: the survivors of a swing that were bleeding bleed longer.
// Math.max keeps a pandemic carry that already runs past the cap.
function extendBleeds(state, hit) {
  const ids = new Set(hit.map((m) => m.id));
  return {
    ...state,
    monsters: state.monsters.map((m) => {
      if (!ids.has(m.id) || !m.bleed) return m;
      const cap = state.tick + BLEED_BASE_TICKS + m.bleed.points * BLEED_TICKS_PER_POINT;
      const endTick = Math.max(m.bleed.endTick, Math.min(m.bleed.endTick + SWING_BLEED_EXTEND_TICKS, cap));
      return { ...m, bleed: { ...m.bleed, endTick } };
    }),
  };
}


// Uses a channel skill. No target or range check (the area is the range), so it
// starts even with nobody in it. It spends all whole points (under 1c it cannot be
// used), and the GCD is held until the channel ends: 1c is 0.7 s but the GCD is 1 s,
// so 1 s. Not being able to press another skill mid-channel follows from this GCD,
// and a key pressed within 3 ticks of the end is queued and fires after the last
// tick.
function castChannelSkill(state, skillId) {
  const points = Math.floor(state.rage / RAGE_PER_POINT);
  if (points < 1) return state;

  return {
    ...record(state, { type: 'cast', source: 'player', ability: skillId }),
    monsters: applyBleed(state, points),
    rage: state.rage - points * RAGE_PER_POINT,
    channel: {
      ticksLeft: points,
      nextTickTick: state.tick + SPIN_TICK_INTERVAL,
    },
    gcdReadyTick: state.tick + Math.max(GCD_TICKS, points * SPIN_TICK_INTERVAL),
  };
}


// Returns the monster list with a bleed applied or refreshed on every monster
// within melee range (unchanged if none). No target is needed: the area test matches the
// channel tick's (channelStep), so it is everyone the channel would hit. Range is
// checked only at application. If a bleed is already on, pandemic: the remaining
// time carries into the new duration up to 30%, and the next tick time is untouched
// so a refresh neither loses nor gains a tick. Points are replaced by the new
// value, so refreshing with 1c weakens a 5c bleed while the time carries over;
// avoiding a weak refresh is up to the player.
function applyBleed(state, points) {
  const duration = BLEED_BASE_TICKS + points * BLEED_TICKS_PER_POINT;

  return state.monsters.map((m) => {
    if (distanceBetween(m, state.player) > MELEE_RANGE) return m;

    const bleed = m.bleed
      ? {
          endTick:
            state.tick +
            duration +
            Math.min(m.bleed.endTick - state.tick, Math.round(duration * BLEED_CARRY_RATIO)),
          nextTickTick: m.bleed.nextTickTick,
          points,
        }
      : { endTick: state.tick + duration, nextTickTick: state.tick + BLEED_TICK_INTERVAL, points };
    return { ...m, bleed };
  });
}


// Bleed ticks: when a tick is due it deals bleedTickDamage, ignoring armor. The
// bleed ends at its expiry tick, after the last tick (a tick on the expiry tick
// still fires). So a refresh that puts the expiry between ticks gets no tick after
// it: there are no partial ticks, because ticks are integers. Monsters killed by a
// bleed are removed, and the next target is picked if it was the target. Range is
// not checked: once applied, it ticks even after the monster moves away.
function bleedStep(state) {
  if (state.defeated || !state.monsters.some((m) => m.bleed)) return state;

  // A bleed ignores armor, so it does not use damageMonster and records its own
  // events.
  let next = state;
  const monsters = [];
  const dead = [];
  for (const m of state.monsters) {
    if (!m.bleed) {
      monsters.push(m);
      continue;
    }

    const { endTick, nextTickTick, points } = m.bleed;
    const ticks = state.tick >= nextTickTick;
    let hp = m.hp;
    if (ticks) {
      // Each bleed tick rolls a crit (WoW: all DoTs can crit since 4.0.1). Ticks
      // that do not fire do not roll; that would advance the random sequence for
      // nothing.
      const rolled = rollCrit(next);
      // The cooldown multiplier is read when the tick fires, not when applied (no
      // snapshot, as in current WoW). So no multiplier is stored per bleed, and a
      // bleed weakens at once when the buff ends.
      const amount = Math.round(
        bleedTickDamage(points, state.playerAttackPower) * damageMultiplier(state, m)
          * (rolled.crit ? CRIT_MULTIPLIER : 1),
      );
      hp = m.dummy ? m.hp : m.hp - amount;
      next = record(rolled.state, {
        type: 'damage', source: 'player', target: m.id, ability: 'bleed', amount, crit: rolled.crit,
      });
    }
    if (hp <= 0) {
      next = dropPickup(addBurstStack(record(next, { type: 'death', target: m.id }), m), m);
      dead.push(m);
      continue;
    }

    const bleed =
      state.tick >= endTick
        ? null
        : { endTick, nextTickTick: ticks ? nextTickTick + BLEED_TICK_INTERVAL : nextTickTick, points };
    // A bleed tick that crosses 30% records the same event as damageMonster.
    const enraged = enragedAfter(state, m, hp);
    if (enraged && !m.enraged) next = record(next, { type: 'enrage', target: m.id });
    monsters.push({ ...m, hp, bleed, enraged });
  }

  // Monsters killed by a bleed go through the same check as in damageMonster.
  // Spread after the loop, so a receiver does not tick twice in one tick.
  const spread = has(state, 'bleed_spread')
    ? dead.reduce((list, body) => spreadBleed(list, body, state.tick), monsters)
    : monsters;
  const bled = { ...next, monsters: spread };
  return retargetIfLost(dead.length > 0 ? settleKills(bled, dead.at(-1)) : bled);
}


// Bursting ticks: when due it deals max health × 1.5% × stacks at once. Armor is not
// applied: multiplying a max-health share by armor would let gear cancel the
// threat, and DoTs ignoring armor matches bleed. So it skips damagePlayer and
// records its own event; there is no attacking monster, so no Raging double either.
// Expiry works like a bleed's: the last tick fires on the expiry tick, then it
// ends. First tick after 1 s, expiry at 4 s, so 4 ticks.
function burstingStep(state) {
  const bursting = state.bursting;
  if (state.defeated || !bursting) return state;

  const ticks = state.tick >= bursting.nextTickTick;
  let next = state;
  if (ticks) {
    const raw = Math.round(state.playerMaxHp * BURSTING_TICK_RATIO * bursting.stacks * guardMultiplier(state));
    const { shield, amount, absorbed } = absorb(state.shield, raw);
    const playerHp = Math.max(0, state.playerHp - amount);
    next = record(state, {
      type: 'damage', source: 'bursting', target: 'player', ability: 'bursting', amount,
      ...(absorbed > 0 ? { absorbed } : {}),
    });
    if (playerHp === 0) next = record(next, { type: 'death', target: 'player' });
    next = { ...next, playerHp, shield, defeated: playerHp === 0 };
  }

  return {
    ...next,
    bursting:
      state.tick >= bursting.endTick
        ? null
        : { ...bursting, nextTickTick: ticks ? bursting.nextTickTick + BURSTING_TICK_INTERVAL : bursting.nextTickTick },
  };
}


// Channel ticks: when due it hits every enemy within the spin range at that moment (no
// cap). The area is rechecked each tick, so walking out wastes that tick and coming
// back resumes it. The channel does not block movement or auto-attack. Monster
// attacks run first, so a player killed this tick cannot spin.
function channelStep(state) {
  const channel = state.channel;
  if (state.defeated || !channel || state.tick < channel.nextTickTick) return state;

  const inRange = state.monsters.filter((m) => distanceBetween(m, state.player) <= MELEE_RANGE);
  let next = state;
  for (const monster of inRange) next = damageMonster(next, monster, SPIN_TICK_COEFFICIENT * state.playerAttackPower, 'whirlingSlash');
  next = retargetIfLost(next);

  if (channel.ticksLeft === 1) return { ...next, channel: null, momentum: next.momentum || has(state, 'spin_momentum') };
  return {
    ...next,
    channel: {
      ticksLeft: channel.ticksLeft - 1,
      nextTickTick: channel.nextTickTick + SPIN_TICK_INTERVAL,
    },
  };
}


// Turns a cooldown on; on cooldown it returns state unchanged. It works regardless
// of GCD, channel, target and range, and does not start the GCD. Duration is shorter
// than the cooldown (15 s < 30/60 s), so it is never recast while still on.
function castCooldown(state, skillId) {
  if (state.tick < state[skillId].readyTick) return state;

  const { durationTicks, cooldownTicks } = COOLDOWN_SKILLS[skillId];
  const timing = { endTick: state.tick + durationTicks, readyTick: state.tick + cooldownTicks };
  // Only the rift has a position: the tile the player stood on when casting.
  const effect = skillId === 'tilling' ? { ...timing, x: state.player.x, y: state.player.y } : timing;
  const cast = { ...record(state, { type: 'cast', source: 'player', ability: skillId }), [skillId]: effect };
  return skillId === 'tilling' && has(state, 'tilling_bleed') ? bleedRift(cast) : cast;
}


// tilling_bleed: only those not bleeding yet, so it never weakens a Whirling
// Slash bleed (applyBleed would replace its points).
function bleedRift(state) {
  const endTick = state.tick + BLEED_BASE_TICKS + TILLING_BLEED_POINTS * BLEED_TICKS_PER_POINT;
  return {
    ...state,
    monsters: state.monsters.map((m) =>
      !m.bleed && inRift(state, m)
        ? { ...m, bleed: { endTick, nextTickTick: state.tick + BLEED_TICK_INTERVAL, points: TILLING_BLEED_POINTS } }
        : m,
    ),
  };
}


// Out of combat, heals one tick's worth (up to max health). It runs right after
// aggro is set, so the tick of entering a new pack does not heal, and it runs
// before the steps that kill monsters, so the tick the last monster dies does not
// heal either; healing starts the next tick. No heal event is recorded: +10 every
// tick would clutter the screen, and the health bar filling is enough.
//
// It also does not heal while Bursting is on, like WoW, where a DoT puts you back in
// combat. Without this, healing (100/s) would turn on the moment a pack is cleared
// and cut a 4-stack (160/s) to 60/s.
function regenStep(state) {
  if (state.bursting || state.monsters.some((m) => m.aggro)) return state;
  const heal = Math.round((state.playerMaxHp * REST_HEAL_PER_SECOND) / TICKS_PER_SECOND);
  return { ...state, playerHp: Math.min(state.playerMaxHp, state.playerHp + heal) };
}


// Takes one pickup on the player's tile, if wounded. One per tick keeps the heal events
// honest without summing; at full health it stays for later.
function pickupStep(state) {
  if (state.defeated || state.playerHp >= state.playerMaxHp) return state;
  const found = state.pickups.find(
    (p) => state.tick >= p.readyTick && distanceBetween(p, state.player) <= PICKUP_RANGE,
  );
  if (!found) return state;
  const playerHp = Math.min(state.playerMaxHp, state.playerHp + Math.round(state.playerMaxHp * PICKUP_HEAL_RATIO));
  const healed = record(state, {
    type: 'heal', source: 'player', target: 'player', ability: 'pickup', amount: playerHp - state.playerHp, x: found.x, y: found.y,
  });
  const rage = has(state, 'pickup_rage') ? Math.min(RAGE_MAX, state.rage + PICKUP_RAGE_BONUS) : state.rage;
  return { ...healed, playerHp, rage, pickups: state.pickups.filter((p) => p.id !== found.id) };
}

// Uses the skill queued during the GCD on the tick the GCD ends. If it cannot be
// used then (target gone or out of range) it is dropped silently without spending
// the GCD. A player killed by a monster cannot use it.
function queuedSkillStep(state) {
  if (state.defeated || !state.queuedSkill || state.tick < state.gcdReadyTick) return state;
  return castSkill({ ...state, queuedSkill: null }, state.queuedSkill);
}


// The practice yard's Reset: puts target, rage, GCD, channel, cooldowns, bleeds and
// the auto-attack timer back to their run-start values; position stays. The target
// is cleared too: otherwise an auto-attack fires the tick after the reset and the
// meter's 0 is never seen, and the next attempt starts before the player picks.
// With no dummy (a dungeon) it does nothing; a mid-run way to regain cooldowns must
// not exist.
function resetPractice(state) {
  if (!state.monsters.some((m) => m.dummy)) return state;
  return {
    ...state,
    targetId: null,
    rage: 0,
    gcdReadyTick: 0,
    queuedSkill: null,
    channel: null,
    nextPlayerAttackTick: 0,
    marketPriceRage: { endTick: 0, readyTick: 0 },
    tilling: { endTick: 0, readyTick: 0, x: 0, y: 0 },
    packedLunch: { readyTick: 0 },
    corkIt: { readyTick: 0 },
    shield: 0,
    momentum: false,
    monsters: state.monsters.map((m) => ({ ...m, bleed: null })),
  };
}


// What the combat side does after a tick of time passes. In this order: aggro,
// resting, floor pickups, monsters
// walking every MOVE_TICKS, boss charge, Roots (from tier 5), Root Drain (from tier
// 3), volleys, monster attacks,
// channel tick, bleed tick, Bursting tick, queued skill, and the player's
// auto-attack last.
// Bursting follows bleed so a monster killed by a bleed this tick counts in this
// tick's damage; a player killed by Bursting uses no skill or auto-attack that tick.
// The channel precedes the queued skill, so the input fires only after the
// channel's last tick. Bleed follows the channel, so a monster the channel just
// killed gets no bleed tick, and one killed by a bleed is already out of the queued
// skill's targeting.
//
// All chasing monsters move together on ticks that are a multiple of MOVE_TICKS, so
// no per-monster timer is needed. The cost is up to 0.4 s from aggro to the first
// step. Attacks, unlike steps, use each monster's own timer; a pack hitting at the
// same moment would bunch up damage. Monster attacks come before the player's, so a
// dying monster still lands its last hit.
function advanceCombat(state) {
  const pulled = pickupStep(regenStep(pullPacks(state)));
  const chased = pulled.tick % MOVE_TICKS === 0 ? spreadStep(chaseStep(pulled)) : pulled;
  return playerAttackStep(queuedSkillStep(burstingStep(bleedStep(channelStep(attackStep(volleyStep(drainStep(rootsStep(chargeStep(summonStep(chased)))))))))));
}


// Actions accepted while the gate is closed.
const GATED_ACTIONS = ['tick', 'moveStart', 'moveStop', 'openGate'];


// State + what happened → new state. It never edits the given state and returns a
// new object. React decides whether to redraw by comparing objects with ===, so
// editing and returning the old one would not be noticed and the screen would stay.
export function combatReducer(state, action) {
  // After death or a clear nothing happens. It returns the same object, so the
  // screen does not redraw either.
  if (state.defeated || state.cleared) return state;

  // While the gate is closed only walking works, so starting cooldowns early to
  // run them down first gains nothing.
  if (!state.gateOpen && !GATED_ACTIONS.includes(action.type)) return state;

  switch (action.type) {
    // Opens the gate. Position and held directions stay, so a player pushing on the
    // gate walks out on the next tick.
    case 'openGate':
      return { ...state, gateOpen: true };

    case 'reset':
      return resetPractice(state);

    // Time advances one tick and the player takes a step if the interval passed;
    // the monsters then move (player first, monsters after). The events of the
    // last tick (and key presses after it) are cleared here, and by no other
    // action.
    case 'tick':
      return advanceCombat(stepIfReady({ ...state, tick: state.tick + 1, events: [] }));

    // The later key wins: holding right then pressing up goes up. If the step
    // interval has already passed, it steps at once without waiting for a tick.
    case 'moveStart':
      return stepIfReady({
        ...state,
        heldDirections: [...state.heldDirections.filter((d) => d !== action.direction), action.direction],
      });

    // Selects a monster as the auto-attack target; selecting the current target
    // again clears it. Distance is not checked (a far monster can be selected;
    // range matters only when hitting). An unknown id is ignored.
    case 'selectTarget':
      if (!state.monsters.some((m) => m.id === action.monsterId)) return state;
      return { ...state, targetId: state.targetId === action.monsterId ? null : action.monsterId };

    // Tab: moves the target to the next monster by distance.
    case 'cycleTarget':
      return cycleTarget(state);

    // A skill key. If the GCD is over it fires at once; within QUEUE_WINDOW_TICKS of
    // its end it is queued for that tick (the last press wins). Earlier presses are
    // dropped. An unknown skill id is filtered by castSkill and does nothing.
    case 'useSkill': {
      // Cooldowns and Cork It come before the GCD check: they work during the GCD
      // and use no queue.
      if (action.skill === 'corkIt') return castInterrupt(state);
      if (COOLDOWN_SKILLS[action.skill]) return castCooldown(state, action.skill);
      const ticksLeft = state.gcdReadyTick - state.tick;
      if (ticksLeft <= 0) return castSkill(state, action.skill);
      if (ticksLeft <= QUEUE_WINDOW_TICKS) return { ...state, queuedSkill: action.skill };
      return state;
    }

    // Removes only the released direction. If another is still held, walking
    // continues that way from the next step. Releasing does not step; steps happen
    // only on press and on ticks.
    case 'moveStop':
      return { ...state, heldDirections: state.heldDirections.filter((d) => d !== action.direction) };

    default:
      return state;
  }
}
