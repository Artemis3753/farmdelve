# API note

Every endpoint the server answers, in one format. The README carries a
one-line table for readers; this file is the working copy — request bodies,
response shapes and every rejection reason spelled out.

Read from `server/index.js` and `server/services/*.js` on 2026-09-14. The
guest player parts were added from `server/app.ts` and
`server/services/guest.ts` on 2026-11-23; the server has been TypeScript
since 2026-11-22, and `index.js` below now means `app.ts`. Every route was
checked against `app.ts` and `server/services/*.ts` again on 2026-12-05.
**If the two ever disagree, the code is right and this file is stale.**

| Method | Path | |
|---|---|---|
| `GET` | `/api/health` | is the database reachable |
| `GET` | `/api/templates` | balance-patch data, fetched once |
| `POST` | `/api/guest` | creates a guest and sets its cookie |
| `GET` | `/api/player` | everything that changes |
| `POST` | `/api/gear/:gearInstanceId/upgrade` | rolls for +1 |
| `PUT` | `/api/gear/:gearInstanceId/equip` | idempotent |
| `DELETE` | `/api/gear/:gearInstanceId` | discards bag gear; refused while equipped |
| `POST` | `/api/plots/:plotNumber/plant` | |
| `POST` | `/api/plots/:plotNumber/harvest` | |
| `POST` | `/api/craft/:recipeId` | |
| `POST` | `/api/talents/points/buy` | spends gold and crops for one point |
| `PUT` | `/api/talents` | replaces the switched-on talents |
| `POST` | `/api/dungeon/enter` | body `{ tier, foodId? }`; closes a leftover run first |
| `POST` | `/api/dungeon/:runId/complete` | body `{ cleared }`; the client asserts it |
| `PUT` | `/api/player/nickname` | body `{ nickname }` |
| `GET` | `/api/leaderboard` | top 10 plus your own rank |

## Shared rules

- There is **no login**; each browser is a **guest player** (2026-11-23).
  `requirePlayerMiddleware` sits in front of every route below
  `/api/guest` in the table above. It reads the `farmdelve_guest` cookie,
  looks the token up, and writes the player id into `res.locals.playerId`,
  which is all the routes read. No cookie, a value that is not UUID-shaped,
  and a token nobody has all get the same answer:

  ```
  401   { reason: 'guest_not_found' }
  ```

  The client's move is the same in all three cases, so the reasons are not
  split. The UUID check runs before the query for the same reason as the
  integer check below: `'abc'` would reach pg as `22P02` and come back 500.
  Because the middleware is mounted on `/api`, a mistyped `/api` path
  without a cookie is a 401, not a 404. Google OAuth stays deferred in
  `design-backlog.md` §4.
- Errors come back as `{ reason }`, sometimes `{ reason, details }`. A 500 is
  always `{ reason: 'internal_error' }` with the cause logged server-side
  only — pg messages can carry table structure or connection details.
- Services throw errors carrying `.status`; `index.js` translates that into
  the HTTP code. No `.status` means a bug or a pg failure, so it becomes 500.
- A non-integer URL segment is answered with **the same 404 as a missing
  row**. Letting `'abc'` reach pg raises `22P02`, which would be reported as
  a 500 — a bad request, not a broken server.
- **409 is a rejection the code decided on; 500 is a failure nobody planned.**
- **Every field in a response is camelCase, never the snake_case the column
  is named.** The read services alias in SQL (`highest_tier_cleared AS
  "highestTierCleared"` — the double quotes are what keep the capitals);
  the write services destructure in JS instead. So a `jq` filter written
  from the column name comes back `null`, and `jq` will not tell you the
  key was missing rather than empty.

---

## Reads

### `GET /api/health`

```
body  none
200   { status: 'ok', now }
500   { status: 'error' }
```

> Answers only if Express and PostgreSQL are both up and the connection
> between them is open. The time comes from the database because it is the
> one value that cannot be faked by hardcoding.
>
> The only endpoint whose error shape is `{ status }` rather than `{ reason }`.

### `GET /api/templates`

```
body  none
200   { stacks, gear, upgrades, crops, recipes, monsters, packs, tiers, foods, talents,
        talentPoints, talentPointCrops }
500   internal_error
```

> Same answer for everyone, so it takes no player id and is meant to be
> fetched once and cached.
>
> `monsters` carries **tier-1 values only**. The client multiplies by
> tier scale itself (8% per tier up to tier 4, 12% from tier 5) — scaling here would need the tier, and the answer
> would stop being the same for everyone. `isBoss` marks the one monster no
> pack holds. `autoAttackSeconds` is not divided
> by `TIME_SCALE`, for the same reason `timeLimitSeconds` is not: the dungeon
> is fought in real time.
>
> `packs` is one flat row per monster type per pack, like every other list
> here; grouping by pack is the client's job.
>
> `tiers` is `tier`, `timeLimitSeconds`, `rewardGold`, `rewardCrestStackTemplateId`
> and `rewardCrestAmount` for each of the ten tiers. The start confirmation shows
> them before `POST /api/dungeon/enter`, because that request starts the clock.
>
> `gear` carries each item's base stats (`baseAttackPower`, `baseHealth`,
> `baseArmor`, `baseCrit`); the client applies the upgrade level. `foods` is
> `stackTemplateId`, `stat` and `bonusPercent` per food.
>
> `talents` is `talentTemplateId`, `effectKey`, `branch` and `pointCost`.
> `effectKey` is the name the client's combat rules look a talent up by.
> `talentPoints` is one row per point (`pointNumber`, `goldCost`, `cropAmount`,
> `requiredTierCleared`), and `talentPointCrops` the ids of the three crops it
> is paid with.

### `GET /api/player`

```
body  none
200   { ...player, gear, equipped, stacks, plots, talents }
404   player_not_found
500   internal_error
```

`player` spreads `gold`, `highestTierCleared`, `openTiers`, `talentPoints` and
`nickname` at the top level. `openTiers` is the highest tier the player may enter: best clear
plus two, capped at the last tier. `nickname` is `null` until one is set.
`equipped` is an object keyed by slot, not an array. `talents` is the ids of the
talents the player has switched on (`[]` for a new guest), like `gear` ids only.

> The middleware has just found this player, so the 404 needs the row to be
> deleted between the two queries. Returning `undefined` fields would be
> less honest.

---

## Guest

### `POST /api/guest`

```
body  none
201   { created: true }    + Set-Cookie farmdelve_guest=<uuid>
200   { created: false }   the request already had a valid cookie
429   { reason: 'too_many_guests' }
500   internal_error
```

> The token travels in the cookie only, never in the body: the cookie is
> `HttpOnly` so page scripts cannot read it, and a copy in the body would
> undo that. The cookie is also `SameSite=Lax`, `Path=/`, one year long,
> and `Secure` only when `NODE_ENV` is `production` (development is plain
> `http://localhost`). A guest's real lifetime is set by the monthly cleanup
> of guests unseen for 30 days (`deploy.md`), not by the cookie.
>
> `POST`, not `GET`: link previews and prefetching send `GET`s on their own,
> and each one would create a player.
>
> The 200 stops a repeat that arrives **after** the first response's cookie
> was stored. Two requests that arrive together without a cookie both
> create a guest; React's StrictMode does exactly that in development.
>
> Limited to five per IP address per hour, counted in server memory and
> counted before the handler runs, so a 200 uses one too. Behind CloudFront
> every visitor would share CloudFront's addresses, so the deployment sets
> `TRUST_PROXY_HOPS=1` and Express counts the address CloudFront forwards
> in `X-Forwarded-For` (`deploy.md`).
>
> The new player's starting state comes from the database function
> `create_player()`, the same one `seed.sql` calls for the development
> player. This is the one place that builds
> the error by hand instead of calling `serviceError`.

---

## Gear

### `POST /api/gear/:gearInstanceId/upgrade`

```
body  none
200   { upgraded,
        gear:   { gearInstanceId, upgradeLevel },
        stacks: [ { stackTemplateId, amount }, ... ] }
404   gear_not_found
409   already_max_level        details { upgradeLevel }
      insufficient_materials   details from spendStack
500   internal_error
```

> The roll is server-side, so the only thing the client can name is which
> item — and that fits in the URL, which is why the body is empty.
>
> **A failed roll is still 200 with `upgraded: false`.** "The roll missed" and
> "the request was refused" are different layers.
>
> POST rather than PATCH: two presses must spend twice, and PATCH would mean
> the client naming the result.

### `PUT /api/gear/:gearInstanceId/equip`

```
body  none
200   { slot, gearInstanceId }
404   gear_not_found
500   internal_error
```

> Idempotent, which is what PUT is for. The slot is not sent — the server
> reads it from `gear_template`, because which slot an item goes in belongs
> to the definition, not to the instance.
>
> If the gear is discarded between the lookup and the write, the foreign key
> rejects the write and the answer is the same 404 as for gear that never
> existed.

### `DELETE /api/gear/:gearInstanceId`

```
body  none
200   { gearInstanceId }
404   gear_not_found
409   gear_equipped
500   internal_error
```

> One `DELETE` statement, no check first. `player_gear_slot` references the
> gear, so PostgreSQL itself refuses to delete gear that sits in a slot
> (foreign key violation, `23503`), and the server maps that to 409. Zero rows
> deleted is 404, the same answer for missing and someone else's gear.
>
> A second identical request gets 404, which is how DELETE normally behaves.
> Discarded gear is gone for good: there are no drops yet to get it back.

---

## Talents

### `POST /api/talents/points/buy`

```
body  none
200   { gold, talentPoints, stacks }   gold left; the three crops with what is left of each
409   max_points
409   tier_not_cleared                 details { need, cleared }
409   insufficient_gold                details { need, held }
409   insufficient_materials           details { stackTemplateId, need, held }
500   internal_error
```

> POST and not PUT: gold and crops leave, and a repeat buys the next point.
> The player row is locked (`FOR UPDATE`) like an upgrade, so two requests from
> one player cannot both pass the gold check. The price comes from
> `talent_point_template`; the client sends nothing. A failed check rolls back
> everything, including crops already spent in the same request.

### `PUT /api/talents`

```
body  { talentTemplateIds }            every talent to have switched on
200   { talents }                      the same ids, sorted
400   invalid_body                     not an array of distinct integers
404   talent_not_found
409   not_enough_points                details { need, held }
500   internal_error
```

> PUT because the body is the whole new list: sending it twice changes nothing,
> and moving a point from one talent to another is one request with one check.
> The server only adds up costs; what a talent does is in the client's combat
> rules.

---

## Farm

### `POST /api/plots/:plotNumber/plant`

```
body  { cropTemplateId }
200   { plot:      { plotNumber, cropTemplateId, plantedAt, readyAt },
        seedStack: { stackTemplateId, amount } }
400   invalid_body
404   plot_not_found | crop_not_found
409   plot_occupied
      insufficient_materials   details from spendStack
500   internal_error
```

> Two things are the client's to name — which plot and which crop — so one
> rides in the URL and one in the body.
>
> `readyAt` is computed by the server and shipped back; letting the client
> add `plantedAt + growthSeconds` would put the growth rule in two places.
>
> A missing body leaves `req.body` undefined in express 5, so it is read with
> `?.` — a malformed request is 400, not 404.

### `POST /api/plots/:plotNumber/harvest`

```
body  none
200   { plot:   { plotNumber, cropTemplateId: null, plantedAt: null },
        stacks: [ ... ],
        gold,
        gained: { gold, crop, seeds } }
404   plot_not_found | player_not_found
409   plot_empty | not_ready
500   internal_error
```

> `stacks` and `gold` are balances; `gained` is what this harvest added. The
> client could subtract, but **the seed count is a die the server rolled** —
> the same place `upgraded` holds in the upgrade response.
>
> The empty plot is shaped like the plant response on purpose, so one client
> path handles both.

### `POST /api/craft/:recipeId`

```
body  none
200   { stacks: [ { ingredient }, { crafted } ] }
404   recipe_not_found
409   insufficient_materials   details from spendStack
500   internal_error
```

> The recipe decides what goes in and what comes out, so the recipe id is all
> the client has to say.

---

## Dungeon

The server knows a run's **start and end, nothing in between**. There is no
progress endpoint, so nothing here can tell you how far into a run a player is.

### `POST /api/dungeon/enter`

```
body  { tier, foodId? }     foodId is a food's stackTemplateId, or null
200   { runId, tier, startTime, timeLimitSeconds, stacks }
400   invalid_body
404   player_not_found | food_not_found
409   tier_too_high            details { highestTierCleared }
      insufficient_materials   details from spendStack
500   internal_error
```

> **Food is spent in the transaction that opens the run**, so it is gone even
> if the run is lost or abandoned. `stacks` is the food's new balance, empty
> when none was picked. The client applies the bonus, since it runs the combat.
>
> Unlike every other write endpoint, nothing rides in the URL — at this point
> the run does not exist yet, so there is nothing to point at.
>
> **A leftover `ongoing` run is closed as `failed` in the same transaction**,
> with `end_time = LEAST(now(), start_time + time_limit)`. Each candidate lies
> in a different case: `now()` alone turns a run reopened three days later into
> a three-day run, and `start_time + time_limit` alone puts `end_time` in the
> future when the player comes back inside the limit. So a player is never
> blocked by their own abandoned run, and at most one `ongoing` row exists.
>
> **Resuming is deliberately not built.** Storing pack progress is cheap, but
> blocking the cheese that follows — close the browser at a bad pull, reopen at
> full health — needs health, cooldowns and positions too, which is the
> mid-run saving rejected on 2026-09-11.
>
> `timeLimitSeconds` is seconds, matching `growthSeconds` in `/api/templates`.
> A raw `INTERVAL` reaches the client as `{ minutes: 5 }` and makes it unpack
> an object. `TIME_SCALE` is **not** applied — the dungeon is fought in real
> time, so a five-minute limit compressed to thirty seconds is not a demo of
> anything.

### `POST /api/dungeon/:runId/complete`

```
body  { cleared }          boolean, and only true or false
200   { status, overtime, highestTierCleared, openTiers,
        stacks, gold, gained: { gold, crests } }
400   invalid_body
404   run_not_found
409   run_already_ended       details { status }
500   internal_error
```

> **The client asserts the clear; the server never sees the fight.** Cheating
> the leaderboard is a known limitation, accepted on 2026-08-24 — this is a
> portfolio game, not a live one, and the note belongs in the README rather
> than in a validation layer that cannot work.
>
> `cleared` is rejected unless it is exactly `true` or `false`. The string
> `"false"` is truthy in JavaScript, so without that check a failed run would
> be recorded as a clear and could raise the player's best tier.
>
> **`overtime` is computed in SQL, never stored** — `now() > start_time +
> time_limit`, compared against the run's own tier. Storing it would mean
> keeping two answers to one question in sync by hand.
>
> **Overtime still counts as `cleared` but does not raise
> `highestTierCleared`.** The two live on separate lines for that reason. If an
> overtime clear moved the bar, a player could climb to tier 10 without ever
> beating the timer, and the limit would only shave rewards instead of gating
> progress — the same split WoW makes by handing back a lower keystone.
>
> `highestTierCleared` and `openTiers` are `null` after a failed or overtime
> run. After an in-time clear they carry the current values, even when a lower
> tier left them unchanged. `GREATEST` in SQL keeps a lower tier from lowering
> the record, and keeps read-compare-write from becoming three steps with a gap
> in them.
>
> **Rewards:** an in-time clear pays the tier's gold and crests, an overtime
> clear pays half the gold (rounded down) and no crests, a failed run pays
> nothing. `gold` and `stacks` are balances, `gained` is what this run added,
> as in the harvest response.

---

## Leaderboard

### `PUT /api/player/nickname`

```
body  { nickname }          a string
200   { nickname }          as stored
400   invalid_body | invalid_nickname | profane_nickname
404   player_not_found
500   internal_error
```

> The name is normalized to NFC and trimmed first, then must be 2–16
> characters of English letters, digits, complete Hangul syllables, spaces,
> `_` or `-`. Only English profanity is filtered.

### `GET /api/leaderboard`

```
body  none
200   { top: [ { rank, name, bestTier, seconds, isYou } ],
        you: { rank, bestTier, seconds } | null }
500   internal_error
```

> One board, in-time clears only: the highest tier first, then the fastest
> time at it, one row per player. A tie shares a rank, so `top` can hold more
> than ten rows. `you` is `null` only when the player has no in-time clear. A
> player without a nickname shows as `Guest #<id>`.

---

## Not built

- Drops. A clear pays only gold and crests; there is no `dungeon_drop` table.
- Server-side combat. The fight runs in the client, and the server only keeps
  the clock.
- Accounts and login (`design-backlog.md` §4). Guests stand in for them.
