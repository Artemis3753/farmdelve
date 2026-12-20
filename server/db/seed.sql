-- FarmDelve — 첫 슬라이스(장비 강화)를 돌려보기 위한 씨앗 데이터.
-- schema.sql 직후에 실행된다. 넣는 순서는 외래 키가 강제한다 —
-- 참조당하는 쪽이 먼저 있어야 그 id를 가리킬 수 있다.
--
-- id를 숫자로 직접 쓰지 않고 이름으로 조회하는 이유: DB가 매긴 번호는 여기서
-- 알 수 없고, 위쪽 INSERT 순서가 바뀌면 번호도 바뀐다. 번호를 박아두면 그때
-- 에러가 나는 것이 아니라 조용히 다른 물건을 가리키게 된다.


-- 1. 쌓이는 물건 20종. stack_template_id는 GENERATED ALWAYS라 목록에서 뺀다.
--
--    여기 있던 icon 열은 지웠다. 이름이 곧 아이콘 키라서 Icon.jsx의 표가 이
--    name으로 그림을 찾는다 — 그래서 이 목록의 이름을 고치면 화면에서 아이콘이
--    사라진다. 값이 두 곳에 있는 게 아니라 한쪽이 다른 쪽의 키다.
INSERT INTO stack_template (name, max_stack)
VALUES
  ('Seed Crest',        99),
  ('Sprout Crest',      99),
  ('Harvest Crest',     99),
  ('Refined Ironroot',  99),
  ('Ironroot',          99),

  ('Wheat Seed',        99),
  ('Potato Seed',       99),
  ('Chili Pepper Seed', 99),
  ('Ironroot Seed',     99),

  ('Wheat',             99),
  ('Potato',            99),
  ('Chili Pepper',      99),

  ('Mashed Potato',     99),
  ('Chili Stew',        99),
  ('Bread',             99),
  ('Potato Pie',        99),
  ('Chili Toast',       99),
  ('Spicy Mash',        99),

  -- 11단 이상의 문장(2026-12-16). 운영 DB에는 뒤에 붙으므로 여기서도 맨 끝에 둔다.
  ('Heirloom Crest',    99),
  ('Prize Crest',       99);


-- 2. 시작 장비 5종의 정의. 2026-12-03 장비를 전투에 이으면서 체력·방어력을 정했다.
--    전투는 이 값에 강화 배율(× (1 + 0.1 × 단계))을 곱해 다섯 칸을 더한다
--    (client/src/stats.js).
--
--    - 공격력 10: 지금까지 전투가 상수로 쓰던 값 그대로다. 스킬 계수가 이 10에서
--      예전 피해가 나오게 잡혀 있어서, 숫자를 바꾸면 모든 피해가 같이 바뀐다.
--    - 체력 500 × 4 = 2000: 플레이어 체력은 전부 방어구에서 나온다(J 결정). +0
--      한 벌이 지금까지의 상수 2000과 같다.
--    - 방어력 28 × 4 = 112: 112 / (112 + 1000) ≈ 10% 감소. +10 한 벌은 224로 약
--      18%. 처음엔 10%로 작게 두었다 — 지금까지 받던 피해가 그대로인 상태로
--      손으로 맞춘 1단 숫자를 크게 흔들지 않으려는 것이다.
--
--    방어구 넷은 같은 값을 쓴다. 가슴이 신발보다 튼튼한 식의 슬롯별 차등은
--    현실적이지만, 그 비율을 정할 근거가 지금 없다. 근거 없는 숫자를 넷으로
--    쪼개면 나중에 넷 다 다시 잡아야 한다.
--
--    슬롯이 안 쓰는 스탯은 0이다. 낫은 방어력이 없고, 방어구는 공격력이 없다.
--
--    - 치명타 10 × 5 = 50(2026-12-03): 치명타는 모든 칸에 붙는 보조 능력치다(백로그
--      Stats). 확률은 기본 5% + crit / (crit + 1000)이라 +0 한 벌이 약 9.8%, 다섯 칸
--      +10이 약 14.1%다(client/src/combat/rules.js CRIT_K). 다섯 칸이 같은 값인 것은
--      방어구 넷을 똑같이 둔 것과 같은 이유다.
INSERT INTO gear_template (name, slot, rarity, base_attack_power, base_health, base_armor, base_crit)
VALUES
  ('Solid Scythe',  'weapon', 'common', 10,  0,  0, 10),
  ('Straw Hat',     'head',   'common',  0, 500, 28, 10),
  ('Work Shirt',    'chest',  'common',  0, 500, 28, 10),
  ('Work Trousers', 'legs',   'common',  0, 500, 28, 10),
  ('Muck Boots',    'feet',   'common',  0, 500, 28, 10);


-- 3. 강화 비용표 20행. 한 행이 "n-1에서 n으로 올리는 비용"이라 1부터 시작한다.
--
--    맨 아래 FROM (VALUES ...) AS v(...) 가 이름 없는 임시 표를 만들고,
--    SELECT가 그 표를 한 행씩 읽어 INSERT한다. 이렇게 하면 서브쿼리를 열 번이
--    아니라 두 번만 쓴다.
--
--    두 서브쿼리의 모양이 다른 이유: crest는 단계마다 달라지므로 임시 표의
--    컬럼(v.crest_name)을 읽고, 정제 재료는 모든 단계가 같아서 이름을
--    직접 적었다.
INSERT INTO upgrade (
  upgrade_level, success_rate,
  crest_stack_template_id, crest_amount,
  material_stack_template_id, material_amount,
  gold_cost
)
SELECT
  v.level,
  v.rate,
  (SELECT stack_template_id FROM stack_template WHERE name = v.crest_name),
  v.crest_amount,
  (SELECT stack_template_id FROM stack_template WHERE name = 'Refined Ironroot'),
  1,
  v.gold
FROM (VALUES
  ( 1,  90, 'Seed Crest',    1, 20),
  ( 2,  85, 'Seed Crest',    2, 20),
  ( 3,  80, 'Seed Crest',    3, 20),
  ( 4,  75, 'Seed Crest',    4, 20),
  ( 5,  70, 'Sprout Crest',  1, 40),
  ( 6,  70, 'Sprout Crest',  2, 40),
  ( 7,  70, 'Sprout Crest',  3, 40),
  ( 8,  70, 'Sprout Crest',  4, 40),
  ( 9,  40, 'Harvest Crest', 1, 80),
  (10,  40, 'Harvest Crest', 2, 80),
  -- +11부터(2026-12-16). 다섯 단계마다 새 문장이고, 그 문장은 같은 구간의 단에서만 나온다.
  (11,  50, 'Heirloom Crest', 1, 120),
  (12,  50, 'Heirloom Crest', 1, 120),
  (13,  50, 'Heirloom Crest', 2, 120),
  (14,  50, 'Heirloom Crest', 2, 120),
  (15,  50, 'Heirloom Crest', 3, 120),
  (16,  40, 'Prize Crest',    1, 160),
  (17,  40, 'Prize Crest',    1, 160),
  (18,  40, 'Prize Crest',    2, 160),
  (19,  40, 'Prize Crest',    2, 160),
  (20,  40, 'Prize Crest',    3, 160)
) AS v(level, rate, crest_name, crest_amount, gold);


-- 4. 작물 4종. 성장 시간은 백로그에서 확정된 값이고(2026-08-26), 나머지 둘은
--    임시값이다. 골드는 강화에 쓰이지만(upgrade.gold_cost) 주 수입원은 던전이다.
--
--    harvest_gold는 시간당으로 보면 Wheat이 두 배 유리하다. 백로그가 Wheat을
--    cash crop으로 지정해서다. Ironroot가 제일 낮은 것은 골드가 아니라 강화
--    재료라는 가치로 버는 작물이기 때문이다.
--
--    crop_amount는 넷 다 1이라 목록에 넣지 않고 직접 적는다. 3번 블록이
--    material_amount를 1로 적은 것과 같은 이유다.
--
--    수확이 씨앗을 몇 개 돌려주는지는 여기 없다 — 전 작물 공통이라 코드 상수다.
INSERT INTO crop_template (
  seed_stack_template_id, crop_stack_template_id,
  growth_time, crop_amount, harvest_gold
)
SELECT
  (SELECT stack_template_id FROM stack_template WHERE name = v.seed_name),
  (SELECT stack_template_id FROM stack_template WHERE name = v.crop_name),
  v.growth_time,
  1,
  v.gold
FROM (VALUES
  ('Wheat Seed',        'Wheat',        INTERVAL '20 minutes', 8),
  ('Potato Seed',       'Potato',       INTERVAL '5 minutes', 1),
  ('Chili Pepper Seed', 'Chili Pepper', INTERVAL '5 minutes', 1),
  ('Ironroot Seed',     'Ironroot',     INTERVAL '1 hour', 5)
) AS v(seed_name, crop_name, growth_time, gold);


-- 5. 조합 레시피 한 줄. 물약 둘은 전투가 생긴 다음이다 — 지금 넣어도 마실
--     일이 없고, 마셔지지 않는 물약은 만들어봐야 확인이 안 된다.
--
--     한 행뿐이라 3번처럼 임시 표를 만들지 않고 VALUES에 바로 적는다.
--     레시피 표에는 만드는 쪽만 적는다. 무엇을 태우는지는 5-3의 recipe_ingredient에 레시피 전부를 모아 적는다.
INSERT INTO recipe (crafted_stack_template_id, crafted_amount)
VALUES (
  (SELECT stack_template_id FROM stack_template WHERE name = 'Refined Ironroot'),
  1
);


-- 5-1. 음식 셋(2026-12-05). 작물 3개가 1인분이다(백로그의 물약 비율을 그대로 가져왔다). 수치는 잠정이다.
INSERT INTO recipe (crafted_stack_template_id, crafted_amount)
SELECT
  (SELECT stack_template_id FROM stack_template WHERE name = v.food_name),
  1
FROM (VALUES
  ('Mashed Potato'),
  ('Chili Stew'),
  ('Bread')
) AS v(food_name);

-- 5-2. 문장 내림 변환(2026-12-06). 높은 문장 1개 → 한 단계 낮은 문장 2개다. 깊은 단수 보상(Harvest)이
--     낮은 단계 강화(+1~+4의 Seed)에도 쓰이게 하려는 것이다. WoW는 1:1이지만(올림은 3:1) 여기는 클리어 보상이
--     모든 단수에서 5개라, 1:1이면 9단을 돌아 내려도 1단과 같은 Seed 5개다. 그래서 1:2로 올렸다(2026-12-10).
--     두 단계를 건너뛰는 행은 만들지 않는다 — Harvest → Sprout → Seed로 눌러도 비율이 그대로 곱해질 뿐이다.
--     올림 변환은 만들지 않는다. 그래서 비율을 올려도 되돌려 바꾸는 고리가 생기지 않는다.
--     대장간 Craft 창은 "음식이 아닌 레시피 전부"를 보여 주므로 화면 코드는 건드리지 않는다.
INSERT INTO recipe (crafted_stack_template_id, crafted_amount)
SELECT
  (SELECT stack_template_id FROM stack_template WHERE name = v.to_name),
  2
FROM (VALUES
  ('Sprout Crest'),
  ('Seed Crest'),
  ('Heirloom Crest'),
  ('Harvest Crest')
) AS v(to_name);

-- 5-3. 조합 음식 셋(2026-12-15, 플레이테스트 1). 재료 둘이 각 3개이고 능력치 둘을 올린다. 각 수치(7·7·4)는 단일
--     음식(10·10·5)보다 낮지만 합은 크다 — 둘을 같이 올리는 대가로 한 쪽의 몫이 줄어든다. 수치는 잠정이다.
INSERT INTO recipe (crafted_stack_template_id, crafted_amount)
SELECT
  (SELECT stack_template_id FROM stack_template WHERE name = v.food_name),
  1
FROM (VALUES
  ('Potato Pie'),
  ('Chili Toast'),
  ('Spicy Mash')
) AS v(food_name);

-- 5-4. 레시피마다 무엇을 얼마나 태우는가. 레시피는 만드는 것으로 찾는다 — recipe_id는 DB가 매기는 번호다.
INSERT INTO recipe_ingredient (recipe_id, stack_template_id, amount)
SELECT
  r.recipe_id,
  (SELECT stack_template_id FROM stack_template WHERE name = v.ingredient_name),
  v.amount
FROM (VALUES
  ('Refined Ironroot', 'Ironroot',      5),
  ('Mashed Potato',    'Potato',        3),
  ('Chili Stew',       'Chili Pepper',  3),
  ('Bread',            'Wheat',         3),
  ('Sprout Crest',     'Harvest Crest', 1),
  ('Seed Crest',       'Sprout Crest',  1),
  ('Heirloom Crest',   'Prize Crest',   1),
  ('Harvest Crest',    'Heirloom Crest', 1),
  ('Potato Pie',       'Potato',        3),
  ('Potato Pie',       'Wheat',         3),
  ('Chili Toast',      'Chili Pepper',  3),
  ('Chili Toast',      'Wheat',         3),
  ('Spicy Mash',       'Potato',        3),
  ('Spicy Mash',       'Chili Pepper',  3)
) AS v(crafted_name, ingredient_name, amount)
JOIN recipe r
  ON r.crafted_stack_template_id = (SELECT stack_template_id FROM stack_template WHERE name = v.crafted_name);

INSERT INTO food_template (stack_template_id, stat, bonus_percent)
SELECT
  (SELECT stack_template_id FROM stack_template WHERE name = v.food_name),
  v.stat,
  v.bonus
FROM (VALUES
  ('Mashed Potato', 'maxHp',       10),
  ('Chili Stew',    'attackPower', 10),
  ('Bread',         'crit',         5),
  ('Potato Pie',    'maxHp',        7),
  ('Potato Pie',    'crit',         4),
  ('Chili Toast',   'attackPower',  7),
  ('Chili Toast',   'crit',         4),
  ('Spicy Mash',    'maxHp',        7),
  ('Spicy Mash',    'attackPower',  7)
) AS v(food_name, stat, bonus);


-- 6. 던전 하나. DoD가 던전 한 곳이라 행도 하나지만, 코드 상수가 아니라 표로
--     둔 이유는 schema.sql의 dungeon_template 주석에 적어뒀다.
--
--     이름은 화면 헤더에 그대로 뜬다(백로그 §1 Gear and UI layout). 아이콘 키로
--     쓰이는 stack_template.name과 달리 코드와 엮이는 곳이 없어서, 나중에
--     바꾸더라도 깨지는 자리가 없다.
INSERT INTO dungeon_template (name)
VALUES ('The Fallow Deep');


-- 7. 티어 20단의 제한 시간과 클리어 보상. 백로그 §1 Dungeon loop and rewards가 밴드로
--     정해놨다 — 1~4는 5분, 5~8은 6분, 9~10은 7분.
--
--     2026-12-03에 10·15분에서 6·7분으로 줄였다(J). 10단 모두 같은 복도라서, 몬스터가
--     1단의 두 배(1.08^9)인 10단도 강화 없이 대략 6분이면 깬다(이 계산은 2차 밸런스 이전 곡선이다 — 5단부터 12%가 된 지금은 장비 없이 7분에 못 깨는 것이 의도다). 15분이면 시간 초과가 사실상 없어서
--     문장을 안 주는 벌칙이 의미를 잃는다.
--
--     오늘 아침에 "배율은 표에 안 넣는다"고 정했는데 제한 시간은 표에 넣는 것이
--     어긋나 보일 수 있다. 둘의 성격이 다르다 — 배율은 1.08^(tier-1)이라 규칙
--     하나로 열 값이 다 나오지만, 밴드는 계단이라 그런 식이 없다. 계단의 위치
--     자체가 밸런싱 결정이다.
--
--     열 줄을 그대로 적는 모양은 upgrade 블록(3번)과 같다. 저쪽도 문장
--     등급이 갈리는 세 구간이라 여기와 같은 계단이다.
--
--     한 줄에 한 밴드씩 묶어 적는다. 티어 순서대로 열 줄을 세우는 것보다
--     계단이 어디서 꺾이는지가 눈에 먼저 들어온다.
--
--     클리어 보상(2026-11-27)도 같은 줄에 적는다. 문장 등급은 제한 시간과 같은 밴드를
--     따른다(1~4 Seed, 5~8 Sprout, 9~10 Harvest). 문장 5개는 잠정값이다. 1티어 기준으로는
--     첫 클리어로 장비 하나를 +2까지(문장 1 + 2) 올리고 2개가 남는다. 골드는 밀 한 칸(20분에
--     8)보다 확실히 많아서 던전이 주 수입원이라는 백로그 규칙을 지킨다.
--
--     골드는 몬스터가 세지는 비율(client/src/combat/rules.js tierScale)을 따라 100 × 배율 반올림이다.
--     처음(2026-12-03)에는 100 × 1.08^(tier-1)이었고, 2차 밸런스(2026-12-06)에서 5단부터 12%로 꺾었다
--     (1~4단 8%, 5단부터 12%): 1단 100, 5단 141, 10단 249. 몬스터 곡선이 5단에서 꺾이는데 보상이 8%로 남으면
--     위험은 가파르게 오르는데 장비 강화 비용을 댈 골드는 느리게 올라 "5단부터 강화 필수"가 막힌다.
--     식이지만 표에 넣는 이유: 보상은 서버가 주고 서버는 이 표를 읽는다. 배율처럼 클라이언트가 곱하는 값이 아니다.
--     운영 DB는 update-balance-2026-12.sql을 한 번 돌려야 한다.
--
--     11~20단(2026-12-16)은 배율이 단당 5%이고 골드도 같은 식이다. 문장은 11~15 Heirloom, 16~20 Prize,
--     제한 시간은 7분 그대로다. 운영 DB는 update-tiers20-2026-12.sql을 한 번 돌려야 한다.
--
--     문장 번호는 이름으로 찾는다. 3번 블록(강화 비용표)이 문장을 찾는 방식과 같다.
INSERT INTO dungeon_tier_template
  (tier, time_limit, reward_gold, reward_crest_stack_template_id, reward_crest_amount)
SELECT v.tier, v.time_limit,
       round(100 * power(1.08, least(v.tier, 4) - 1)
                 * power(1.12, greatest(least(v.tier, 10) - 4, 0))
                 * power(1.05, greatest(v.tier - 10, 0)))::int,
       (SELECT stack_template_id FROM stack_template WHERE name = v.crest_name),
       5
FROM (VALUES
  ( 1, INTERVAL '5 minutes', 'Seed Crest'), ( 2, INTERVAL '5 minutes', 'Seed Crest'),
  ( 3, INTERVAL '5 minutes', 'Seed Crest'), ( 4, INTERVAL '5 minutes', 'Seed Crest'),
  ( 5, INTERVAL '6 minutes', 'Sprout Crest'), ( 6, INTERVAL '6 minutes', 'Sprout Crest'),
  ( 7, INTERVAL '6 minutes', 'Sprout Crest'), ( 8, INTERVAL '6 minutes', 'Sprout Crest'),
  ( 9, INTERVAL '7 minutes', 'Harvest Crest'), (10, INTERVAL '7 minutes', 'Harvest Crest'),
  (11, INTERVAL '7 minutes', 'Heirloom Crest'), (12, INTERVAL '7 minutes', 'Heirloom Crest'),
  (13, INTERVAL '7 minutes', 'Heirloom Crest'), (14, INTERVAL '7 minutes', 'Heirloom Crest'),
  (15, INTERVAL '7 minutes', 'Heirloom Crest'),
  (16, INTERVAL '7 minutes', 'Prize Crest'), (17, INTERVAL '7 minutes', 'Prize Crest'),
  (18, INTERVAL '7 minutes', 'Prize Crest'), (19, INTERVAL '7 minutes', 'Prize Crest'),
  (20, INTERVAL '7 minutes', 'Prize Crest')
) AS v(tier, time_limit, crest_name);


-- 8. 트래시 몬스터 넷의 티어1 값. 수치는 백로그 §1 Tier-1 numbers에서 왔고, 전투
--     코드가 없어 아직 한 번도 싸워보지 않은 값이라 전부 잠정이다.
--
--     체력은 플레이어 DPS 100에서 거꾸로 셌다 — 스웜은 광역 구간 20초에 녹고,
--     엘리트는 광역 뒤에 절반이 남아 단일 마무리를 만들고, 원거리는 걸어가서 벨
--     만한 값이다.
--
--     2026-11-27 체력을 전부 절반으로 내렸다(J). 위 계산은 완벽한 플레이(DPS 100)를
--     전제해서, 팩을 하나씩 잡으면 305초로 제한 5분을 이미 넘었다 — 1단부터 완벽한
--     체인풀링을 요구한 셈이다. 손으로 한 첫 22마리 런의 처치 속도가 이론치의 약 55%였고,
--     1단은 쉬지 않고 체인풀링해도 무리 없이 깨지는 입문 난이도여야 해서 그 비율에 맞췄다.
--     비율이 그대로라 엘리트의 "광역 뒤 절반 남음"과 방어 250의 의미는 안 바뀐다.
--
--     엘리트 둘만 방어가 있다. 체력 1600에 방어 250(피해 감소 20%)이면 유효 체력은
--     2000 그대로라 처치 시간은 안 바뀌고, 출혈(방어 무시)이 엘리트에게만 더 잘
--     드는 차이가 생긴다. 스웜·원거리까지 방어를 주면 출혈이 모든 대상에서 같은
--     이득이 되어 차이가 사라진다.
--
--     기본 공격은 스웜:엘리트:원거리 = 1:2:1이다. 네 마리 팩을 회복 없이 40초 맞으면
--     죽는다는 기준에서 역산했다. 10 아래로 내리지 않는 것은 8% 복리를 반올림할 때
--     두 티어가 같은 값이 되지 않게 하려는 것이다.
--
--     이름은 "농장 소재 몬스터"라는 백로그 방향에 맞춰 붙였다. 기믹이 이름에서 읽히게
--     골랐다 — 탈곡기(Thresher)는 돈다, 민달팽이(Slug)는 지나간 자리에 장판을 남긴다,
--     씨앗을 뱉는 것(Seedspitter)은 멀리서 쏜다. Field Rat과 Seedspitter는 보스의 무리
--     호출(rules.js의 SUMMON_ADDS)이 이름으로 찾으므로, 이름을 바꾸면 그곳도 고친다.
--
--     보스 Rootmaw(2026-12-02)는 백로그의 60초 × DPS 100 = 유효 체력 6000을 다른 1단 몬스터처럼
--     절반으로 내린 3000이다. 엘리트와 같은 방어 250이라 hp는 2400이었다. 돌진의 수치는 규칙서(rules.js)에 있다.
--
--     2026-12-06 2차 밸런스에서 보스만 4800으로 되돌렸다(J: "확실히 늘려야겠다"). 유효 체력 6000 = 백로그 원래 값이다.
--     쫄은 절반이 맞았지만(체인풀링을 요구하지 않으려고), 보스는 마지막 한 마리라 서두를 이유가 없고 기믹이 보이려면
--     돌진이 여러 번 나올 만큼 오래 버텨야 한다 — 2400이면 첫 돌진(6초)과 다음(16초) 사이에 끝나기 쉬웠다.
--     운영 DB는 update-balance-2026-12.sql을 한 번 돌려야 한다(이 파일은 빈 볼륨에서만 돈다).
INSERT INTO monster_template (name, hp, armor, auto_attack, auto_attack_interval, is_boss, is_ranged)
VALUES
  ('Field Rat',    500,   0, 10, INTERVAL '2 seconds', false, false),  -- 스웜
  ('Thresher',     800, 250, 20, INTERVAL '2 seconds', false, false),  -- 엘리트 A, 회전
  ('Blight Slug',  800, 250, 20, INTERVAL '2 seconds', false, false),  -- 엘리트 B, 장판
  ('Seedspitter',  750,   0, 10, INTERVAL '2 seconds', false, true),   -- 원거리, 일제사격
  ('Rootmaw',     4800, 250, 20, INTERVAL '2 seconds', true,  false);  -- 보스, 돌진


-- 9. The Fallow Deep의 팩 구성 — 8팩 32마리, 14행. 백로그 §1 Thirty-two monsters의
--     표를 그대로 옮겼다.
--
--     id를 숫자로 적지 않고 이름으로 찾는다. id는 IDENTITY가 매기는 값이라
--     8번 블록의 행 순서가 바뀌면 같이 바뀐다 — 숫자로 적어두면 그때 틀린 몬스터를
--     조용히 가리킨다. schema.sql의 create_player()가 씨앗을 이름으로 찾는 것과 같은 이유다.
--
--     한 줄에 한 팩씩 적는다. 팩 번호를 따라 읽으면 백로그 표와 한 줄씩 맞춰볼 수 있다.
--
--     주의: 이름에 오타가 있으면 JOIN이 그 행을 에러 없이 빼버린다. 행이 14개보다
--     적게 들어갔다면 이름부터 볼 것.
INSERT INTO monster_pack (dungeon_template_id, pack_number, monster_template_id, amount)
SELECT d.dungeon_template_id, v.pack_number, m.monster_template_id, v.amount
  FROM (VALUES
    (1, 'Field Rat', 4),
    (2, 'Field Rat', 4),
    (3, 'Field Rat', 2), (3, 'Thresher', 2),
    (4, 'Field Rat', 3), (4, 'Blight Slug', 1),
    (5, 'Field Rat', 3), (5, 'Seedspitter', 1),
    (6, 'Field Rat', 4),
    (7, 'Field Rat', 2), (7, 'Thresher', 1), (7, 'Seedspitter', 1),
    (8, 'Field Rat', 3), (8, 'Blight Slug', 1)
  ) AS v (pack_number, monster_name, amount)
  JOIN monster_template m ON m.name = v.monster_name
  CROSS JOIN dungeon_template d
 WHERE d.name = 'The Fallow Deep';


-- 10. 특성 12개와 포인트 가격(2026-12-20). 축 셋(단일·광역·생존)에 비용 1·1·2·3이라 총비용이 21이고, 살 수 있는
--     포인트는 10이라 절반쯤만 고른다. effect_key는 클라이언트 전투 규칙이 효과를 찾는 열쇠다.
--     n번째 포인트는 골드 100×n, 작물 셋(Wheat·Potato·Chili Pepper) 각 3×n, 2n단 클리어다. 수치는 잠정이다.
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
  ('interrupt_lunch_reset', 'survival', 3);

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
  (10, 1000, 30, 20);


-- 11. 개발용 플레이어 한 명. 시작 상태(장비·재료·밭·씨앗)를 넣는 일은
--     schema.sql의 create_player()가 맡는다 — 서버가 방문자에게 게스트를 만들어 줄
--     때도 같은 함수를 불러서, 개발용 플레이어와 실제 게스트가 같은 상태로 시작한다.
--
--     맨 마지막에 두는 이유: 함수가 stack_template과 gear_template을 읽는다. 위
--     블록들이 템플릿을 다 넣기 전에 부르면 재료 블록이 재료 id를 못 찾아(NULL)
--     NOT NULL 위반 에러가 나고, 플레이어는 한 행도 남지 않는다.
--
--     서버 테스트(upgrade.test.ts)가 이 플레이어를 찾아 쓴다.
SELECT create_player();
