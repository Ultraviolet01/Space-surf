# Space Surf

**A 3D space-dodge game where every run is refereed, signed, saved on Sui, and recorded in full on Walrus.**

Pick a pilot, fly through five zones, scrape past asteroids for bonus points, keep a daily streak and work through
six months of quests. Connect a **Sui wallet** and every finished run is stored on **Walrus** and saved to Space Surf's
`arcade` Move contract on **Sui testnet**, which checks each run itself and keeps the public Ranks, pilot records,
quests and 26 badges on-chain.

| | |
|---|---|
| **Play** | https://space-surf.vercel.app |
| **Code** | https://github.com/Ultraviolet01/space-surf |
| **Network** | Sui testnet + Walrus testnet (free to play and to store; mainnet is one setting away, see below) |
| **Package / Arcade object** | `0x4630841d68a3e999abb75d76b4377d71931f9e51745f2a9f7e81607d6cba7bc5` / `0x63e151cfd98d69a017fec1e8aba90872eceb10c00c834bc7f5ed4aadd1169b72` |
| **Run log (every ranked and demo run)** | package `0x635c614ecc78b668758bb88e40f7a44d296f04f1504ece6b4d5091b48b367d92`, RunLog object [`0x857fc9a4…5333fa`](https://suiscan.xyz/testnet/object/0x857fc9a43663b515c0adeb75f6eea7f9ca27103289aead927ecb343dbe5333fa), recorded by `0x7298a86b…1df405` |

> **Short description:** Space Surf is an arcade space-dodge game whose leaderboard lives in a Sui Move contract. A
> server referee replays every ranked run from its seed and the rocket's recorded path, stores the full run record on Walrus and signs a ticket
> holding the Walrus blob id; the player's own wallet submits it; the contract verifies the signature, Arcade, sender
> and replay itself, then updates the on-chain Ranks, quests and badges.

---

## For judges: no wallet needed
Open **https://space-surf.vercel.app** (or `/?judge`). The tour card pops up as soon as the page loads, for anyone
who isn't flying their own Yeti; every step works without a wallet:

1. **Fly now**: a guest run, with quests, the daily streak and streak lives (kept on this device, not ranked).
   Then **Quests, streak and badges** shows them: today's quests, the streak road, banked lives and badges.
2. **Fly a Mystic Yeti**: a one-off test flight on a one-of-one showcase Yeti (real Yeti, real art). Back home, the
   rocket's rider is Lofi again. The game itself is for Mystic Yeti holders: a connected wallet without one can't play.
3. **Try the Cup**: a free practice run under the weekly LOFI Cup's rules (no streak lives, no quests), not counted.
4. **See the Ranks** (Cruise and Cup weekly boards, all-time on Sui) and **the prize** panel.

With a Sui wallet on **testnet** you also get the full loop: ranked runs, saving runs on Sui with their record on
Walrus, and your own Mystic Yetis (read from mainnet, same address) as pilots. Without the `?judge` link, the home screen
has **No wallet? Play as guest** under PLAY and a **Tour** button at the bottom.

## How to play (2 minutes)
1. Open **https://space-surf.vercel.app**, pick a pilot and press **CONNECT & PLAY** (or **No wallet? Play as guest**). A
   Sui wallet is needed for the Ranks, because ranked runs are saved on-chain.
2. Steer with the mouse, touch or arrow keys. Dodge asteroids and debris; the speed keeps rising.
   - **1 metre = 1 point**, and every **near miss** (scraping past a rock) is **+50**.
   - **Stardust**: every 100 is an extra life. **Power-ups**: Dash, Magnet, Slow-mo, Nova, Radar, Mystery box.
   - **Zones** are short: Outer Space → Asteroid Belt → Galactic Drift → Deep Space → Milky Way, a new one at 1:00, 2:15,
     4:00, 6:30 and 10:00, then the loop starts again, each zone a little longer.
   - **Boost cards**: flying earns XP (1 a metre, 10 a near miss, 2 a Stardust). Fill the BOOST bar and the run stops
     for a moment to **pick 1 of 3 cards** (shields, a spare life, longer power-ups, a Stardust magnet ...), with one
     **free reroll** per pick. Each pick is recorded in the run's path, so the referee replays it too.
3. Tap **Connect** (top right). Your Sui wallet (Slush, Suiet, Phantom or any Wallet Standard wallet) opens straight
   away: approve the free sign-in message (nothing is sent to the chain). You get a pilot name; tap it to change it.
4. Fly a run. When it ends, the server stores the run's full record on **Walrus**, then your wallet asks you to approve
   the save: it calls `submit_run` on the arcade contract (a small SUI gas fee). If you decline, **Save on-chain** stays
   on the game-over card to retry.
5. Open **Ranks**: it reads live from the Arcade object on Sui ("ON SUI"). **Quests** shows dailies, the weekly, your
   streak and badges.

## How it uses the Sui Stack

| Piece | What it does in Space Surf |
|---|---|
| **Sui** (Move contract `move/sources/arcade.move`) | The source of truth: verifies every run ticket with `sui::ed25519`, rejects replays, recomputes points, keeps the Ranks (top 100 inside the shared `Arcade` object), pilot records, streaks, quests and badges |
| **Walrus** | Stores each saved run's full record (distance, points, near misses, run time, pickups, quests, the referee's signature). The blob id is signed into the ticket, kept with the pilot's best run on-chain, and emitted in `RunSaved` |
| **Sui wallets** (Wallet Standard) | Sign-in with `signPersonalMessage` (free, nothing on-chain) and saving with `signAndExecuteTransaction`; plain keys and zkLogin accounts both work |

### 1. The contract referees the leaderboard itself
A browser can be tampered with, so a score is never just believed. The server **replays the run** (see "The replay
referee" below), takes its distance and near misses from that replay, and signs a **ticket** (BCS-encoded) with its ed25519 referee key. The
player's own wallet submits it, and `submit_run` aborts unless:

| The contract checks | So it stops |
|---|---|
| the ed25519 signature matches the referee key | forged or edited tickets |
| the ticket's player is the transaction sender | submitting someone else's run |
| the ticket's Arcade is this Arcade object | replaying tickets on another deployment or network |
| the run id was never seen | submitting a run twice |
| near misses ≤ metres/5 + 3, zone, lives, day ranges | impossible numbers |

### The replay referee (Cruise and Cup)
Every ranked run, in Cruise and in the Cup, is flown a second time on the server before it counts:

1. **One set of rules.** All of the gameplay (obstacles, the safe path, pickups and power-ups, lives, distance, near
   misses, crashes) lives in `public/js/sim.js`, a deterministic simulation that the browser and the server both run.
   It advances in fixed steps of 1/60 s and uses only maths that gives identical results in every browser and in Node
   (no `sin`, `exp` or `hypot`), so a replay lands on exactly the run that was played.
2. **A seed from the server.** `POST /api/run/start` gives the run a random seed (and, for Cruise, the streak lives the
   account has banked), sealed inside the signed run id. Every obstacle and pickup in that run comes from the seed.
3. **The rocket's path.** The game records where the rocket is after every step (2 bytes a step, about 7 KB a minute
   before gzip) and sends it with `POST /api/run/finish`. Boost card picks, rerolls and skips are in the path too, as the
   byte pair (-128, action): the cards on offer come from the seed, so a run can only pick a card it was really dealt.
   The run id also keeps the **rules version** the run was flown by (2: short zones and boost cards; 1: runs from before
   them), so every run, old or new, is replayed under its own rules.
4. **The replay.** The server rebuilds the world from the seed and flies the path through it. A run is refused if the
   rocket ever moves faster than it can fly, if the path keeps going after the replay has crashed (the path doesn't fit
   this world: invented, or from another run), or if it lasts longer than the time since the run started. The distance,
   near misses, Stardust, power-ups and lives on the Ranks, the Cup board and the ticket are the replay's, never the
   game's own numbers.

What a replay can't tell apart: a very good player from a bot steering the real game in real time. It does stop
invented scores, edited results, sped-up runs and runs replayed from elsewhere.

### 2. Every ranked run on Sui (the run log) and on Walrus, replayable by anyone
Every ranked run, Cruise and Cup, is recorded on Sui by the server, with no wallet step for the player:

1. Once the replay referee accepts a run, the server queues it, and the game-over card shows **Recording on Sui**.
2. In the background (after the response, so the card never waits) the server stores the run's **full record on
   Walrus**: the result, the pilot and the Yeti flown (its number and the NFT's Sui object id), **the seed and the
   rocket's whole path**, all signed by the referee.
3. It then sends a signed record of the run (player, the Yeti flown, e.g. `Mystic Yeti #3437`, mode, week, distance,
   near misses, points, time, seed, a SHA-256
   of the path and the Walrus blob id) to the **run log contract** (`move-log/`, `run_log::record`), up to 10 runs per
   transaction. The contract checks the referee's ed25519 signature and that each run is recorded only once, keeps
   counts, and emits a `RunRecorded` event per run. Gas is paid by the referee's own Sui address (the same key).
4. The card then links **Recorded on Sui ↗** (the transaction) and **replay file on Walrus ↗**.

**Judges and guests too.** A run without a wallet (a guest, a judge on the tour, Cup practice, a test flight) gets a
seed from the server as well (`POST /api/run/demo`), is replayed the same way, and is recorded in the run log as a
**demo** run (mode 2, player `0x0` when no wallet is connected): not on the Ranks or in the Cup, but on Sui and Walrus,
so anyone can watch a run land on-chain without a wallet. The server pays for these, so they are capped per visitor
and per day (`DEMO_RUNS_PER_IP`, default 30; `DEMO_RUNS_PER_DAY`, default 300).

Anyone can check a run without trusting the server: `node scripts/verify-run.mjs <blob id>` downloads the record,
checks the signature and the path's hash, and replays the run through the game's own rules.

**Evidence: a real run on the live site.** A guest run with no wallet (Lofi, 335 m, 6 near misses, 635 points),
flown on https://space-surf.vercel.app on 23 December 2026:

| | |
|---|---|
| Recorded on Sui (testnet) | [transaction `6SaKBU94…TNEJ`](https://suiscan.xyz/testnet/tx/6SaKBU94FfBm7sXhskdSW1boA8GoZgzwgyWEAXx1TNEJ): a `RunRecorded` event in the [RunLog](https://suiscan.xyz/testnet/object/0x857fc9a43663b515c0adeb75f6eea7f9ca27103289aead927ecb343dbe5333fa) |
| Replay file on Walrus (testnet) | [blob `dtNanXrz…VGVU`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/dtNanXrzYaHZEpm62eCFtoL2eNyz-qCAsn-mG9aVGVU): the signed record, with the seed and the rocket's full path |

Check it yourself:
```sh
$ node scripts/verify-run.mjs dtNanXrzYaHZEpm62eCFtoL2eNyz-qCAsn-mG9aVGVU
signed by the referee 210fbbde05a68a60…: yes
path matches its hash: yes
replay: 335 m, 6 near misses, 15.8 s
record: 335 m, 6 near misses (Guest, demo run)
VERIFIED: the replay gives exactly the recorded run
```
(Walrus testnet keeps the file for 50 epochs, about 50 days, and testnet itself is reset from time to time.)

If Sui or Walrus is down, runs wait in the queue and are retried on the next run, when a game-over card asks
(`GET /api/run/onchain`), and by a daily Vercel Cron (`/api/runlog/flush`). A run whose record can't be stored on
Walrus is still recorded on Sui, with an empty blob id.

Saving to the **Arcade** (the on-chain Ranks, quests and badges, below) is still the player's own wallet step:
`POST /api/run/seal` signs a ticket that points at the same Walrus record.

### 3. The Ranks on Walrus: every entry's run, and a weekly archive
- **Each Ranks entry links to its run.** The contract keeps the Walrus blob id of every pilot's best run, so each row
  on the Ranks has a **Run ↗** link to that run's full, referee-signed record.
- **Weekly snapshots.** Every Monday (00:07 UTC) a Vercel Cron job calls `/api/snapshot`: the server reads the board
  straight from the Arcade object on Sui, signs it with the referee key and stores it on Walrus. The Ranks screen lists
  these under **Past weeks · on Walrus**, so past standings stay on record even after testnet resets the chain. The
  snapshot needs `CRON_SECRET` (Vercel sends it to the cron call); without it, nobody can trigger one.

### 4. Six months of quests and 26 badges, on-chain
Quests run from Dec 2026 to Jun 2027: 3 dailies (easy, medium, hard) and 1 weekly, never repeating. Each ticket also
carries the quests finished in the last 7 days and the days played; the contract stores each quest once per pilot.

Every badge has Bronze, Silver, Gold and Platinum tiers, worked out by the contract (`badges_of`):
- **Quest families:** Long Hauler, Mileage Master, Stardust Collector, Power Pilot, Horn Hunter, Daredevil,
  Steady Hands, Flight Time, Frequent Flyer, Dedicated
- **Skill feats:** Grazer (near misses in a run), Ghost Run (distance without a life), Hairsbreadth (near misses per km)
- **Zones:** Explorer (zones reached), Loop the Loop (past the Milky Way)
- **Season:** a badge for each month Dec 2026 to Jun 2027, plus Full Season
- **On-chain:** Streak, On-chain Pilot (runs saved), Top Gun (best rank ever)

Tier thresholds are written once in `public/js/quests.js`; `npm run gen` generates `move/sources/badges.move` from
them, and a test fails if the two drift.

### 5. Readable from anywhere
- The whole Ranks board is a field of the shared `Arcade` object, so one object read shows it (the game does this over
  gRPC, with the server's board only as a fallback).
- Read functions for apps and other packages: `board`, `rank_of`, `best_of`, `best_blob_of`, `streak_of`, `runs_of`,
  `meters_of`, `name_of`, `badges_of`, `quests_done_of`, `pilot_count`.
- Admin (whoever holds the `AdminCap`): `set_referee`, `set_paused`. Transfer the cap to hand over the role.

## How it fits together

```mermaid
flowchart LR
    subgraph Browser["Player's browser"]
        Game["Game<br/>three.js, quests, Ranks"]
        Wallet["Sui wallet"]
    end
    subgraph Vercel["Vercel"]
        Api["Referee API<br/>validates runs,<br/>signs tickets"]
        Redis[("Upstash Redis<br/>sessions, quests,<br/>streak lives")]
    end
    Walrus[("Walrus<br/>full run records")]
    Arcade[("Sui: arcade contract<br/>Ranks, pilots, quests,<br/>badges")]
    Game -- "1. Connect: sign a free message" --> Wallet
    Game -- "2. start / finish run" --> Api
    Api <--> Redis
    Game -- "3. seal" --> Api
    Api -- "4. store record" --> Walrus
    Api -- "5. ticket + blob id + signature" --> Game
    Game -- "6. auto-save" --> Wallet
    Wallet -- "7. submit_run(ticket, sig)" --> Arcade
    Game -- "8. read the Arcade object" --> Arcade
```

| What | Where |
|---|---|
| The contract | `move/sources/arcade.move` (runs, tickets, Ranks, badges, admin), `move/sources/badges.move` (generated) |
| The run log contract | `move-log/sources/run_log.move` (every ranked run, recorded by the server), tests in `move-log/tests/`; `server/runlog.mjs` signs and sends the records |
| Contract tests | `move/tests/arcade_tests.move` (a full session, plus forged, replayed, wrong-Arcade and stolen tickets refused), `move/tests/fixtures.move` (tickets signed by the real server code, generated) |
| Game, quests, UI | `public/js/` (`sim.js`: the gameplay rules, shared with the replay referee; `game.js`: drawing and steering; `quests.js`, `ui.js`) |
| Sui wallets (connect, sign, transactions, reads) | `public/js/wallet.js`, with `public/vendor/sui.js` built from the official SDK (`src/sui-browser.mjs`) |
| Referee API, tickets, Walrus | `server/core.mjs`, `server/ticket.mjs` (BCS ticket), `server/sui.mjs` (sign-in check), `server/walrus.mjs`, `server/board.mjs` (reads the Ranks from Sui) |
| Storage | `server/store.mjs` (Upstash Redis with compare-and-swap) |

**Why a database as well?** Redis holds sign-in challenges, run sessions (the referee must see a run start before it
signs its end), runs waiting to be saved, and streak lives, which are spent during play. Everything that counts as
proof (scores, quests, badges, ranks) is on Sui, and every saved run's details are on Walrus.

## Quality and testing
- **Contract:** `sui move test` in `move/`: a full session and every refusal, using tickets signed by the server's own
  code (`move/tests/fixtures.move`, regenerated by `npm run gen` and checked by `npm test`).
- **JavaScript:** `npm test`: API, sign-in with real Sui signatures, tickets (BCS round trip), Walrus client,
  storage, Vercel entry, quests and badges.
- **Browser:** `npm run test:browser` plays the real game in Chromium with a stand-in Sui wallet registered through the
  Wallet Standard (signing with a real key) and a stand-in Walrus publisher: connect, fly, store on Walrus, auto-save
  (checks the exact `set_name` + `submit_run` transaction), Ranks, quests, disconnect.
- **No wallet:** `node test/judge-look.mjs` (with `CHROME=`) walks the `?judge` tour: a guest run with a showcase Yeti, a
  free Cup practice run, on desktop and a phone. `node test/judge-video.mjs` records a 30-second video of it (kept out of the repo).

## Roadmap
- Platinum badges as Sui objects (NFT trophies) in the pilot's wallet.
- A small SDK so other games can reuse the referee + ticket + Walrus pattern.

## Run locally
```
npm install
npm run dev              # http://localhost:3000 (in-memory store; on-chain saving off until the Sui settings are set)
npm test                 # API, sign-in, tickets, Walrus, storage, quests and badges
npm run test:browser     # CHROME=/path/to/chromium for a browser that isn't Playwright's own
cd move && sui move test # the Move contract
npm run gen              # after changing badges in quests.js or the ticket format: regenerates the Move files
npm run build:sui        # after upgrading @mysten/sui: rebuilds public/vendor/sui.js
```

## Deploy the contract (Sui testnet)
1. Install the Sui CLI, switch it to testnet (`sui client switch --env testnet`) and get free test SUI for your
   address with `sui client faucet` (or at https://faucet.sui.io).
2. Publish: `cd move && sui client publish --gas-budget 200000000`. From the output note the **package id**, the shared
   **Arcade** object id and the **AdminCap** object id (owned by you).
3. Make a referee key and give the contract its public half:
   ```sh
   export REFEREE_SEED=$(openssl rand -hex 32)      # keep this secret; it goes to Vercel too
   sui client call --package <package> --module arcade --function set_referee \
     --args <AdminCap> <Arcade> $(node scripts/referee-key.mjs) --gas-budget 10000000
   ```
4. Keep the AdminCap in a wallet you control: it can rotate the referee key and pause submissions.

## Deploy the run log (Sui testnet)
The run log is its own small package, so the Arcade stays as it is. The referee's Sui address publishes it and pays
for every record, so fund that address with test SUI first (a run costs about 0.002 SUI):
```sh
node scripts/deploy-runlog.mjs                       # prints the referee's Sui address and balance
cd move-log && sui move build --dump-bytecode-as-base64 -e testnet > ../runlog-pkg.json && cd ..
OWNER=0x<your address> node scripts/deploy-runlog.mjs runlog-pkg.json   # needs REFEREE_SEED in the environment
```
Set the printed `RUNLOG_PACKAGE` and `RUNLOG_OBJECT` on Vercel and redeploy. Contract tests: `cd move-log && sui move test`.

## Deploy on Vercel
1. Import the repo in Vercel. `vercel.json` already sets it up: no framework, no build, static files from `public/`,
   and every `/api/*` request goes to the function in `api/index.mjs`.
2. **Storage:** in the project, open Storage, add **Upstash for Redis** from the Marketplace and connect it. That sets
   `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. **Environment variables** (see `.env.example`): `SESSION_SECRET`, `SUI_PACKAGE`, `SUI_ARCADE`, `REFEREE_SEED`
   (secret) and `CRON_SECRET` (secret, for the weekly Ranks snapshot). The network defaults to testnet, and Walrus uses the free public testnet publisher and aggregator, so
   nothing else is needed.
4. Deploy. Without the Sui settings the game still works, without saving on-chain.

Players need a Sui wallet switched to **Testnet** and a little free test SUI from https://faucet.sui.io for gas.
Testnet (Sui and Walrus) is reset from time to time, which wipes the Ranks and the run records.

### Moving to mainnet later
Publish the contract on mainnet, set `SUI_NETWORK=mainnet` and the new `SUI_PACKAGE` / `SUI_ARCADE`, and set
`WALRUS_PUBLISHER`: there is no free mainnet publisher, since storing costs WAL and a little SUI. Run your own
(`walrus publisher` with a funded wallet) or use a paid one. No code changes.

## Testnet deployment

| | |
|---|---|
| Package | `0x4630841d68a3e999abb75d76b4377d71931f9e51745f2a9f7e81607d6cba7bc5` |
| Arcade (shared) | `0x63e151cfd98d69a017fec1e8aba90872eceb10c00c834bc7f5ed4aadd1169b72` |
| AdminCap (owner) | `0x837eff7022032567a002b8336e24bd105166c376df593b54443c840741a40fb6` |
| Referee pubkey | `210fbbde05a68a6040f1a682648e9f7df559f2e5820e52ae7104e6d42b8ef9cc` |

Set `SUI_PACKAGE` and `SUI_ARCADE` to these on Vercel. Redeploy with `scripts/deploy-sui.mjs`.

## Lofi the Yeti

- **Mystic Yeti pilots.** When a wallet connects, the server reads Sui mainnet for the wallet's Mystic Yetis
  (`0xb07b…1bee::mystic_yeti::MysticYeti`), both held directly and inside kiosks it owns. Each Yeti appears as its own
  pilot (`yeti<number>`), with the NFT's art riding an icy rocket. Only the holder sees it, and the server re-checks
  ownership at every take-off, so a sold Yeti can't be flown by its old holder. The pilot name goes on-chain as the
  run's `ship`.
- **LOFI holder badges.** The wallet's LOFI balance (`0xf22d…7503::LOFI::LOFI`) gives a Ranks badge:
  Bronze 1k, Silver 100k, Gold 1M, Whale 10M.
- Everything is read-only, and the game itself stays on testnet; a Sui address is the same on both networks.

## Weekly LOFI prize pool

A separate contract on **Sui mainnet** (`move-prize/`, module `prize`) holds the prize, in LOFI
(`0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI`). The game and its Ranks stay on testnet;
winners are paid to the same address on mainnet.

- **Weeks** run Monday 00:00 UTC to Monday 00:00 UTC (the same numbering as the weekly quests). The server keeps a weekly
  board of each pilot's best validated run (`week/<n>` in the store).
The game has **two modes**, picked above PLAY on the home screen, each with its own **weekly board** (Ranks tabs:
Cruise, Cup, All time). In code and the API they are `free` and `prize`:

- **Space Surf is for Mystic Yeti holders.** A holder flies one of their own Yetis, and only those runs are ranked (the
  server refuses a run session for any pilot that isn't a Yeti the wallet holds). If a connected wallet holds no Mystic
  Yeti, PLAY is faded and off in both modes. Before a wallet is connected, **Lofi** (the Lofi Yeti, drawn in the
  collection's style: white fur, headphones, Lofi hoodie) rides the rocket, so everyone sees what the game looks like,
  and the guest run and `?judge` tour still work, unranked.
- **Cruise** (free): quests, badges, the streak and banked streak lives. Free runs go on the Free weekly board
  and the all-time Ranks (and can be saved on Sui testnet). No LOFI prize.
- **Cup** (paid entry, **Mystic Yeti holders only**): a Cup run is flown by one of the wallet's own Yetis (the server
  checks the pilot is a Yeti the wallet holds, before it looks at the payment). Pay per run. Each run costs the pool's run fee in LOFI (`buy_run`, on mainnet, from the player's wallet);
  the server checks the payment's `RunBought` event before the run can take off (one run per payment, `/api/run/start`
  with `mode: "prize"`). Prize runs are plain (no banked lives, no quests, no on-chain save) and go only on the Prize
  weekly board.
- **The prize**: each week, a part of the sponsor balance plus **every run fee paid that week**, shared by the top 10
  of the Cup board: 30 · 20 · 12 · 8 · 6 · 6 · 5 · 5 · 4 · 4%. The sponsor part is `PRIZE_OPEN_WEEKLY` (a fixed amount
  of LOFI per week, capped by the pool), or else `PRIZE_OPEN_SHARE` percent of the sponsor balance (default 10). Anyone
  can sponsor (deposit) from `/prize.html`. Run fees can never be withdrawn: they only go to that week's winners.
- **Payout**: once a week has ended, the admin opens `/prize.html`, connects the wallet holding the pool's
  `PrizeAdmin`, checks the winners and signs `pay_week`. A week can be paid once, only after it ends, to at most 10
  winners, each of whom must have bought a Prize run that week (the contract checks). The server never holds a key that
  can move the LOFI.
- **In the game**: the **Prize** button shows this week's prize, the run fee, the live top 10 with what each would win
  and the countdown.

Setting it up (once): open `/prize.html` with no pool configured and press **Publish the contract & create the pool**.
Your wallet (on mainnet, with a little SUI for gas) publishes `move-prize` (the bytecode in `public/prize-bytecode.json`,
built with `sui move build --dump-bytecode-as-base64` in `move-prize/`) and creates the pool; you get the `PrizeAdmin`
and the `UpgradeCap`. Put the two ids it shows into `PRIZE_PACKAGE` and `PRIZE_POOL` and redeploy, then set a run fee
(Admin on `/prize.html`) to open the Cup. Contract tests:
`cd move-prize && sui move test`.
