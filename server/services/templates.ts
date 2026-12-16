// Static data that changes only on a balance patch. The client fetches it once
// and holds it, so later responses carry only ids (e.g.
// { stackTemplateId: 4, amount: 39 }) and the client attaches names and icons.
//
// snake_case to camelCase is done by column aliases; with this many columns,
// destructuring one by one as upgrade.ts does would not scale.

import pool from '../db/pool.js';
import { TIME_SCALE } from '../config.js';
import { seedOdds } from './farm.js';

// Rows are only passed through, but the generics are kept so the return value is
// not `any` for callers and every query declares its shape. Types follow
// schema.sql: INTEGER → number, TEXT → string, the two INTERVALs → number via
// ::float8, and no column is nullable.
export async function getTemplates() {
  // The ten queries are independent, so Promise.all runs them together. They
  // only read, so pool.query() is fine: there is no transaction to keep on one
  // connection.
  const [stacks, gear, upgrades, crops, recipes, monsters, packs, tiers, foods, talents] = await Promise.all([
    // The alias needs double quotes or PostgreSQL folds it to lowercase.
    pool.query<{ stackTemplateId: number; name: string; maxStack: number }>(
      `SELECT stack_template_id AS "stackTemplateId", name,
              max_stack AS "maxStack"
         FROM stack_template
        ORDER BY stack_template_id`,
    ),

    // slot and rarity are string, not unions, for the same reason as in equip.
    pool.query<{
      gearTemplateId: number;
      name: string;
      slot: string;
      rarity: string;
      baseAttackPower: number;
      baseHealth: number;
      baseArmor: number;
      baseCrit: number;
    }>(
      `SELECT gear_template_id AS "gearTemplateId", name, slot, rarity,
              base_attack_power  AS "baseAttackPower",
              base_health        AS "baseHealth",
              base_armor         AS "baseArmor",
              base_crit          AS "baseCrit"
         FROM gear_template
        ORDER BY gear_template_id`,
    ),

    // The whole cost table (ten rows) goes out so the client need not ask again
    // to draw "the next level costs this much".
    pool.query<{
      upgradeLevel: number;
      successRate: number;
      crestStackTemplateId: number;
      crestAmount: number;
      materialStackTemplateId: number;
      materialAmount: number;
      goldCost: number;
    }>(
      `SELECT upgrade_level              AS "upgradeLevel",
              success_rate               AS "successRate",
              crest_stack_template_id    AS "crestStackTemplateId",
              crest_amount               AS "crestAmount",
              material_stack_template_id AS "materialStackTemplateId",
              material_amount            AS "materialAmount",
              gold_cost                  AS "goldCost"
         FROM upgrade
        ORDER BY upgrade_level`,
    ),

    // An INTERVAL would go out as an object like { minutes: 5 }, so it is sent as
    // seconds. It is already divided by TIME_SCALE: the client need not know
    // about the dev knob, and the division stays in one place (the server's
    // growth check divides too).
    pool.query<{
      cropTemplateId: number;
      seedStackTemplateId: number;
      cropStackTemplateId: number;
      cropAmount: number;
      harvestGold: number;
      growthSeconds: number;
    }>(
      `SELECT crop_template_id       AS "cropTemplateId",
              seed_stack_template_id AS "seedStackTemplateId",
              crop_stack_template_id AS "cropStackTemplateId",
              crop_amount            AS "cropAmount",
              harvest_gold           AS "harvestGold",
              -- ::float8 because pg returns numeric as a string.
              EXTRACT(EPOCH FROM growth_time / $1)::float8 AS "growthSeconds"
         FROM crop_template
        ORDER BY crop_template_id`,
      [TIME_SCALE],
    ),

    // Ingredients and bonuses are grouped here in SQL (json_agg) so the client gets
    // one row per recipe and per food. pg parses json into objects; the keys are
    // already camelCase because json_build_object names them.
    pool.query<{
      recipeId: number;
      ingredients: { stackTemplateId: number; amount: number }[];
      craftedStackTemplateId: number;
      craftedAmount: number;
    }>(
      `SELECT r.recipe_id                 AS "recipeId",
              (SELECT json_agg(
                        json_build_object('stackTemplateId', ri.stack_template_id,
                                          'amount', ri.amount)
                        ORDER BY ri.stack_template_id)
                 FROM recipe_ingredient ri
                WHERE ri.recipe_id = r.recipe_id) AS ingredients,
              r.crafted_stack_template_id AS "craftedStackTemplateId",
              r.crafted_amount            AS "craftedAmount"
         FROM recipe r
        ORDER BY r.recipe_id`,
    ),

    // Tier 1 values. The client that runs the combat applies the tier multiplier
    // (tierScale in combat/rules.js); applying it here would need the tier and
    // break "the same answer for everyone". The attack interval is in seconds,
    // like growthSeconds.
    pool.query<{
      monsterTemplateId: number;
      name: string;
      hp: number;
      armor: number;
      autoAttack: number;
      autoAttackSeconds: number;
      isBoss: boolean;
      isRanged: boolean;
    }>(
      `SELECT monster_template_id AS "monsterTemplateId", name, hp, armor,
              auto_attack AS "autoAttack",
              EXTRACT(EPOCH FROM auto_attack_interval)::float8 AS "autoAttackSeconds",
              is_boss AS "isBoss", is_ranged AS "isRanged"
         FROM monster_template
        ORDER BY monster_template_id`,
    ),

    // Flat rows in the table's shape; grouping by pack is the client's job, like
    // the other flat lists.
    pool.query<{
      dungeonTemplateId: number;
      packNumber: number;
      monsterTemplateId: number;
      amount: number;
    }>(
      `SELECT dungeon_template_id AS "dungeonTemplateId",
              pack_number AS "packNumber",
              monster_template_id AS "monsterTemplateId",
              amount
         FROM monster_pack
        ORDER BY dungeon_template_id, pack_number, monster_template_id`,
    ),

    // What the start window shows before a run opens. The time limit is also in
    // the enter response, but that request starts the run.
    pool.query<{
      tier: number;
      timeLimitSeconds: number;
      rewardGold: number;
      rewardCrestStackTemplateId: number;
      rewardCrestAmount: number;
    }>(
      `SELECT tier,
              EXTRACT(EPOCH FROM time_limit)::float8 AS "timeLimitSeconds",
              reward_gold                    AS "rewardGold",
              reward_crest_stack_template_id AS "rewardCrestStackTemplateId",
              reward_crest_amount            AS "rewardCrestAmount"
         FROM dungeon_tier_template
        ORDER BY tier`,
    ),

    // What each food raises, one row per food; the client applies it
    // (client/src/stats.js). The bonuses come in a fixed order (HP, attack, crit)
    // because the screen prints them as they arrive.
    pool.query<{
      stackTemplateId: number;
      bonuses: { stat: string; bonusPercent: number }[];
    }>(
      `SELECT stack_template_id AS "stackTemplateId",
              json_agg(json_build_object('stat', stat, 'bonusPercent', bonus_percent)
                       ORDER BY CASE stat WHEN 'maxHp' THEN 1 WHEN 'attackPower' THEN 2 ELSE 3 END) AS bonuses
         FROM food_template
        GROUP BY stack_template_id
        ORDER BY stack_template_id`,
    ),

    // The talent shop: price and the dungeon tier needed, shown before buying.
    // Tree order (tier, then id) so the screen prints rows as they arrive.
    pool.query<{
      talentTemplateId: number;
      effectKey: string;
      tier: number;
      goldCost: number;
      requiredTierCleared: number;
    }>(
      `SELECT talent_template_id    AS "talentTemplateId",
              effect_key            AS "effectKey",
              tier,
              gold_cost             AS "goldCost",
              required_tier_cleared AS "requiredTierCleared"
         FROM talent_template
        ORDER BY tier, talent_template_id`,
    ),
  ]);

  return {
    stacks: stacks.rows,
    gear: gear.rows,
    upgrades: upgrades.rows,
    crops: crops.rows,
    recipes: recipes.rows,
    monsters: monsters.rows,
    packs: packs.rows,
    tiers: tiers.rows,
    foods: foods.rows,
    talents: talents.rows,
    seedOdds: seedOdds(),
  };
}
