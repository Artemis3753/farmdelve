# 🌾 FarmDelve

[![CI](https://github.com/Artemis3753/farmdelve/actions/workflows/ci.yml/badge.svg)](https://github.com/Artemis3753/farmdelve/actions/workflows/ci.yml)

A browser game where the farm feeds the dungeon: grow crops,
refine them into upgrade materials, push your gear to `+1`, `+2`, … and take
it into a timed dungeon run. You fight alone, and see other players walking
around the village.

**Play it:** https://farmdelve.fyi — each browser gets its
own save without signing up, and crops grow ten times faster than their
design times so a harvest comes within minutes. Add `?lang=ko` to the address
for Korean on-screen text; the signs on the buildings stay in English.

## 📸 Screenshots

<table>
  <tr>
    <td align="center"><img src="https://github.com/user-attachments/assets/5a7719c7-7165-47e1-b80f-6904b697e060" alt="Harvesting a crop" width="280"><br><sub>Harvest</sub></td>
    <td align="center"><img src="https://github.com/user-attachments/assets/1741f8ef-ba9d-4a4d-a6b8-3a1f67b03e86" alt="Upgrading gear at the smithy" width="280"><br><sub>Upgrade</sub></td>
    <td align="center"><img src="https://github.com/user-attachments/assets/5ab48f2d-e067-4040-8fd6-36dc939bd19c" alt="Fighting the boss" width="280"><br><sub>Boss</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center"><img src="docs/images/village.png" alt="The village, with the greenhouse, smithy, shelter and dungeon door" width="480"><br><sub>Village</sub></td>
    <td align="center"><img src="docs/images/greenhouse.png" alt="The greenhouse with every plot ripe" width="480"><br><sub>Greenhouse</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/dungeon.png" alt="A tier 5 dungeon fight with the damage meter and the last five skills used" width="480"><br><sub>Dungeon, tier 5</sub></td>
    <td align="center"><img src="docs/images/smithy.png" alt="The smithy upgrade window" width="480"><br><sub>Smithy</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/craft.png" alt="The craft window, refining ironroot and converting crests" width="480"><br><sub>Craft</sub></td>
    <td align="center"><img src="docs/images/cook.png" alt="The cooking window, turning crops into food with stat bonuses" width="480"><br><sub>Cook</sub></td>
  </tr>
</table>

## 🧰 Tech at a glance

- **Client** — React + Vite in plain JavaScript. Combat is a reducer with no
  clock of its own, and critical hits roll from a seed held in its state, so
  the same seed and inputs replay the same fight
- **Server** — Express in TypeScript under `strict`. One service file per
  feature, and none of them touches `req` or `res`
- **Database** — PostgreSQL 17, 19 tables, no migration tool
- **Live village** — a WebSocket on the same HTTP server; who is in the
  village lives in memory
- **Guests** — a cookie gives each browser its own save, and one IP address
  can create five guests an hour
- **CI** — GitHub Actions builds, lints, type-checks and tests every pull
  request, and a ruleset on `main` accepts changes only once all jobs pass
- **Deploy** — one EC2 instance behind CloudFront HTTPS, running the same
  `compose.yaml` as local development with the image CI published to GHCR

The details are under [Architecture](#-architecture).

## 🎬 Devlog #2 (December 2026)

A minute and a half on what changed since #1: the four things it listed as
next (deploying to AWS, clearing tier 1, a crafting screen and a leaderboard),
plus food and the harder tiers. Recorded on the public demo, where crops grow
ten times faster than their design times. All sound is from the game; the
music on the title and end cards was added in editing.

https://github.com/user-attachments/assets/3ef1418a-6e14-4c6f-b478-941581d56356

## 🎬 Devlog #1 (November 2026)

A two-and-a-half-minute look at where the game stands: farming, gear
upgrades, the dungeon, guest players, and how the repo is built and checked.
Crop growth is sped up 60× for the recording, and the music was added in
editing.

https://github.com/user-attachments/assets/d5f36c69-26d4-486b-a2f6-7fe2a6e8eaa1

## 🎮 Features

Playable end to end, from the screen to the database:

- **Farming** — plant a crop, wait for it to grow, harvest produce and gold
- **Gear upgrading** — spend materials and gold on a `+1` roll that can fail
- **Crafting and cooking** — the smithy refines Ironroot into the upgrade
  material, and the shelter turns the other crops into food for one dungeon run
- **Dungeon** — real-time combat in the browser across ten tiers, with a timed
  run the server opens and a boss at the end
- **Leaderboard** — ranked by the highest tier cleared in time, then by the
  fastest time at it
- **Inventory and equipping**
- **Guest players** — every browser gets its own save without signing up
- **Shared village** — other players on the main screen are shown live, with
  their names

<details>
<summary>The rules in detail</summary>

The smithy's Craft window refines Ironroot into the upgrade material. The
shelter's Cook window turns the other three crops into food that boosts max
health, attack power or crit chance for one dungeon run. Upgraded gear raises
the attack, health, armor and crit chance the hero fights with.

The dungeon screen runs combat in the browser. Arrow keys or WASD move one
tile at a time, Esc opens the run menu, monster packs aggro and chase, both sides auto-attack, and
five skills share a global cooldown: two build Rage, three spend it, one of
the spenders leaves a bleed and one turns Rage into health. Two more are cooldowns off the global cooldown:
one raises all damage, the other marks a patch of ground where enemies take
more. The seed-spitting monster stays eight tiles back and fires volleys of seeds, which
Cork It, a melee interrupt on its own cooldown, can stop. From tier 3 the boss also channels a heal to interrupt;
every second it gets off makes it hit harder, turn redder and burn with a fiercer aura. A damage meter breaks the damage down by skill. Hits have some weight: a
monster slides back when struck, and a critical hit shakes the corridor and
freezes the picture for a moment.

The dungeon's door leads to a room with a door for each of ten tiers. Doors
open up to two tiers above your best in-time clear. Monsters gain 8% health and
damage per tier up to tier 4 and 12% from tier 5, so the early tiers can be
cleared on skill alone and the later ones need upgraded gear. Two affixes,
named after retired World of Warcraft Mythic+ ones, come in by band: from tier 5
Raging makes a monster hit for double at low health, and from tier 9 Bursting
leaves a stacking damage-over-time on the player each time a monster dies. A start is
confirmed at the door, and after a three-second count behind a fence the server
opens a run and a panel counts down the time limit (five to seven minutes by
tier) and the kills. The last pack's death brings out a boss with a charge
attack. From tier 3 it also drinks from its roots, healing and hitting harder unless
it is interrupted, and from tier 5 it marks circles on the ground that go off after two
seconds. Killing it reports the clear, and the server pays gold and crests that
the smithy can spend. An overtime clear pays half the gold and no crests.

A ladder in the room with the tier doors leads down to a training room (press
E on it): one dummy and a cluster of five that never die, move or attack. The
damage meter there counts from the first hit to the last, and R resets it
along with Rage and the cooldowns. It runs in the browser only, with no run on
the server.

A leaderboard on the main screen and the clear screen ranks players by their
highest tier cleared in time, then by the fastest time at it. A nickname can be
set on the clear screen.

</details>

## 🏃 Running it locally

### With Docker

Needs only Docker with Compose. Copy `.env.example` to `.env` at the repo
root and replace the placeholder password. Stick to letters, digits and
hyphens, since it goes into a connection URL unescaped.

```bash
cp .env.example .env
docker compose up --build
```

Then open http://localhost:3001. One image serves both the built client and
the API; PostgreSQL runs in a second container whose port is not published to
the host. The schema and seed load only on the first start, while the data
volume is empty — after changing `schema.sql`, `docker compose down -v` starts
over.

### Without Docker

Built against **Node 26** and **PostgreSQL 17**; older versions are untested.
Create a database first, then a `server/.env` file with three keys:

```
DATABASE_URL=postgres://user@localhost:5432/farmdelve
PORT=3001
TIME_SCALE=10
```

`TIME_SCALE` divides every crop's growth time, so wheat takes 2 minutes instead
of 20 while developing. `DATABASE_URL` and `TIME_SCALE` have no fallback —
the server refuses to start rather than quietly connecting to the wrong
database. `PORT` falls back to 3001.

```bash
cd server
npm install
npm run db:reset   # drops, recreates and seeds every table
npm run build      # compiles TypeScript into dist/
npm start          # runs dist/index.js

cd client
npm install
npm run dev
```

Then open http://localhost:5173.

### Tests

```bash
cd client
npm run lint
npm test

cd server
npm run typecheck
npm test
```

The server tests run against a real PostgreSQL, not a mock, and use a
separate database. `server/vitest.config.js` points them at
`postgresql://localhost/farmdelve_test`, connecting as your OS user, and
ignores `.env`, so a development database address cannot leak in. Create it
once with the schema and seed:

```bash
createdb farmdelve_test
psql -v ON_ERROR_STOP=1 farmdelve_test -f server/db/schema.sql -f server/db/seed.sql
```

Test files run one at a time because they share that database. CI runs both
sets, after a build.

## 🧱 Architecture

```
React + Vite  :5173
     │   /api/* proxied in dev, so there is no CORS in development
     ▼
Express       :3001
     │   pg
     ▼
PostgreSQL          19 tables
```

- [`server/services/`](server/services/) — one file per feature. None of them know about `req` or
  `res`; they throw a `ServiceError` carrying a status code, and `app.ts`
  turns it into the response. For the transaction and lock order, read
  [`upgrade.ts`](server/services/upgrade.ts) and
  [its tests](server/test/upgrade.test.ts).
- [`server/app.ts`](server/app.ts) builds the Express app and [`server/index.ts`](server/index.ts) only starts
  listening, so the HTTP tests can send requests to a fresh app without
  opening a port.
- [`server/presence.ts`](server/presence.ts) — who is in the village, over a WebSocket on the same
  HTTP server. The list lives in memory. [`client/src/usePresence.js`](client/src/usePresence.js) is the
  other end and reconnects with a growing delay.
- `server/db/` — [`schema.sql`](server/db/schema.sql) and [`seed.sql`](server/db/seed.sql). No migration tool.
- [`client/src/screens/`](client/src/screens/) — one file per screen, switched by `useState` rather
  than a router.
- [`client/src/combat/rules.js`](client/src/combat/rules.js) — combat as a reducer with no clock of its own.
  Critical strikes are rolled from a seed held in its state, so the same seed
  and inputs replay the same fight. `Dungeon.jsx` dispatches a tick ten times a
  second, plus the key presses. The cases are listed in
  [`docs/test-plan.md`](docs/test-plan.md) and tested in
  [`rules.test.js`](client/src/combat/rules.test.js).
- [`client/src/scale.js`](client/src/scale.js) — picks the largest whole multiple of the pixel art
  that fits the window.

The server is TypeScript under `strict`. `tsconfig.json` type-checks
everything, tests included, without emitting; `tsconfig.build.json` extends it,
leaves the tests out and builds into `dist/`. Each query declares the shape of
its rows (`pool.query<{ slot: string }>`) — a compile-time promise, not a
runtime check. The client stays JavaScript.

Outside development, Express also serves the built client from `client/dist`,
so the pages and `/api` share one origin and there is still no CORS. The
`Dockerfile` builds the client and the server in separate stages and keeps
only their output and the production dependencies in the final image.

[GitHub Actions](.github/workflows/ci.yml) runs three jobs on every pull request. `fd-client` builds, lints
and tests the client. `fd-server` builds, type-checks and tests the server
against a PostgreSQL 17 service container. `fd-docker` builds the image, starts
it and checks that it serves the client. A ruleset on `main` accepts changes
only through a pull request, and only once all three jobs pass.

On a push to `main`, a fourth job, `fd-image`, runs after those three and
publishes an arm64 image to GitHub Container Registry as
`ghcr.io/artemis3753/farmdelve`, tagged `latest` and with the commit SHA.

### Deployment

```
Browser ──HTTPS──▶ CloudFront
                       │  HTTP, accepted only from CloudFront
                       ▼
                 EC2 t4g.micro (Sydney)
                   app (image from GHCR) + PostgreSQL 17
```

The public demo is one EC2 instance running the same `compose.yaml` as
local development, pulling the image CI built rather than building it.
CloudFront gives it HTTPS on its own domain and caches nothing under
`/api`. The security group lets only CloudFront reach the app, which is
also why Express can trust the visitor address CloudFront forwards for the
guest rate limit. A cron job deletes guests unseen for 30 days once a month.
Settings, rebuild and teardown steps are in
[`docs/deploy.md`](docs/deploy.md).

## 🔌 API

| Method | Path | |
|---|---|---|
| `GET` | `/api/health` | database reachable? |
| `GET` | `/api/templates` | static data — item names, crops, recipes, foods, upgrade costs, dungeon tiers. Fetched once |
| `POST` | `/api/guest` | creates a guest player and sets its cookie |
| `GET` | `/api/player` | everything that changes — gold, stacks, gear, plots |
| `POST` | `/api/gear/:gearInstanceId/upgrade` | rolls for `+1`. The roll is server-side |
| `PUT` | `/api/gear/:gearInstanceId/equip` | idempotent, so `PUT` rather than `POST` |
| `POST` | `/api/plots/:plotNumber/plant` | body `{ cropTemplateId }` |
| `POST` | `/api/plots/:plotNumber/harvest` | returns produce, seeds and gold |
| `POST` | `/api/craft/:recipeId` | spends ingredients, returns the result |
| `POST` | `/api/dungeon/enter` | body `{ tier, foodId? }`. Closes any leftover run as failed, spends the food if one was picked, then starts a new run |
| `POST` | `/api/dungeon/:runId/complete` | body `{ cleared }`. An overtime clear counts but does not raise the best tier |
| `GET` | `/api/leaderboard` | highest in-time tier, then fastest time: top 10 plus your own rank |
| `PUT` | `/api/player/nickname` | body `{ nickname }`. The name shown on the leaderboard and in the village |
| WebSocket | `/api/presence` | village positions. The messages are listed at the top of `server/presence.ts` |

Every write that touches more than one row runs in one transaction and either
commits whole or rolls back whole. A **409** means the request itself was fine
but the state disagreed — the plot is empty, the crop is not ready, the
materials are short. A failed upgrade roll is **not** a 409: the materials
really were spent, so it commits and returns `{ upgraded: false }`.

Every route below `/api/guest` in the table needs the `farmdelve_guest`
cookie. Without a valid one the answer is **401** `{ reason: 'guest_not_found' }`,
and the client then calls `POST /api/guest` once and retries. That cookie
holds a random UUID, is `HttpOnly` and `SameSite=Lax`, and is `Secure` when
`NODE_ENV` is `production`. One IP address can create five guests an hour;
the sixth gets a **429**. Each new guest starts from the same database
function, `create_player()`, that the seed uses for its development player.

## ⚠️ Known limitations

- **No accounts.** A save belongs to a browser cookie, so clearing cookies
  or switching browsers starts a new guest, and the old save cannot be
  recovered.
- **Guests unseen for 30 days are deleted.** Opening the game moves
  `last_seen_at` forward; a monthly job removes the rest.
- **One server, no backups.** The database lives on the demo instance's
  disk. If the instance has to be replaced, every guest save is lost —
  accepted for a demo, in exchange for not running a managed database.
- **Deploys are manual.** CI publishes the image; pulling it onto the
  server is a command typed in by hand.
- **No migrations.** `schema.sql` drops and recreates everything, so
  `npm run db:reset` wipes the save — and on the demo, a schema change
  means either wiping the database volume and every guest with it, or a
  one-off SQL change run by hand, like `server/db/update-*.sql`.
- **Dungeon clears are self-reported.** The client says whether a run was
  cleared; the server only keeps the clock. Accepted for a portfolio game —
  the leaderboard built on these runs can be cheated.
- **Village positions are not checked.** The server only checks that a
  position is on the grid, so a modified client can stand in a wall. Nothing
  in the village affects a save.
- **Only English profanity is filtered in nicknames.** Korean names are
  allowed, and a Korean swear word gets through.
- **Most code comments outside the core files are in Korean.** The server
  services, `schema.sql`, the combat rules and the `Dockerfile` are in
  English; the rest was written while learning and not rewritten.

## 🎯 Planned

The finish line is fixed in the Definition of Done at the end of
[`docs/design-backlog.md`](docs/design-backlog.md). What is left on it:

- 🎨 A pixel UI kit across every screen, and icons that match the pack
- 🧪 A playtest of the public URL

Deliberately not planned: the full thirteen-talent tree and the Crossbow and
Watering Can specializations — all designed, none built. The lectern beside the
tier doors sells five talents, one per tier, bought once with gold.

## 🤖 Working with Claude Code

[`CLAUDE.md`](CLAUDE.md) holds two rules for Claude Code in this repo. Before
offering options on a combat or stat decision, look up how WoW and Fellowship
solved the same problem, and put that comparison into the options. And keep UI
text to short labels and numbers, not sentences that explain rules. The "Stats"
section of [`docs/design-backlog.md`](docs/design-backlog.md) is an example —
it compares the armor formula `armor / (armor + 1000)` with the banded
diminishing returns those two games use.

The repo has no hooks and no custom commands.

## 🎨 Credits

The dungeon's hero, monsters and boss, the wooden frames, the skill icons, the HP bars,
the sound effects and the music come from
[Ninja Adventure](https://pixel-boy.itch.io/ninja-adventure-asset-pack) by
**Pixel-boy** and **AAA**, released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The sickle in
the hero's hand is not in the pack: it was drawn with Claude Code, using the
colors of the pack's sickle icon. Two of the skill icons, Furious Thrust and
Whirling Slash, were drawn the same way in the pack's icon style. The hero's legs were
drawn the same way, in the colors of the hero's own sprite, and so were the straw
hat, the scarf, the resting poses of the hero and the monsters, the dungeon's barn
and the monsters' glowing eyes. The village on the main
screen and its moving effects, the room with the tier doors, the fence, the smithy, the shelter, the greenhouse and its crops, and the item icons were drawn with Claude Code too, as were the training room's dummy and ladder and the boss's root circles, and the sprout that heals the hero. The monsters are brighter than in the pack.

The skill effects are [pixelfx](https://github.com/patch-gg/pixelfx) by **Patch**
and **Hugo Duprez**, under the [MIT License](client/src/pixelfx/LICENSE), copied
with a few changes ([notices](client/src/pixelfx/NOTICE.md)).

The font is [Galmuri11](https://github.com/quiple/galmuri)
by **Lee Minseo**, under the
[SIL Open Font License 1.1](client/public/fonts/LICENSE.txt).

The crest icons on the start panel and the clear screen come from
[game-icons.net](https://game-icons.net), made by **Lorc**, **Delapouite**, **Lucas** and **Irongamer**, and licensed
under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

They are recolored here, and drawn onto backgrounds
that are not part of the originals — see
[`Icon.jsx`](client/src/components/Icon.jsx).
