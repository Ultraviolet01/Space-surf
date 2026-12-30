# Space Surf operations runbook

How the live game is watched, what each failure means for players, and what to do about it. Every situation below
was rehearsed in `test/ops.test.mjs` (the service goes down, then comes back) and, where it could be done without
spending real money, live on the real networks ([evidence](#evidence-29-and-30-december-2026)).

## What the game depends on

| Service | Used for | If it's down |
|---|---|---|
| **Vercel** (functions + cron) | The game's API, and two scheduled jobs | Nothing works; Vercel's status page |
| **Upstash Redis** (Vercel Marketplace) | Sign-ins, run sessions, the Ranks the server keeps, quests, Cup boards and reviews, the background queues | Runs can't start or finish ([database](#database)) |
| **Walrus testnet** (Mysten's public publisher and aggregator) | Each run's replay file, the weekly Ranks snapshot | Files wait on a queue ([walrus](#walrus-and-walrus-uploads)) |
| **Sui testnet** fullnode | The arcade (Cruise Ranks, quests, badges) and the run log | Records wait on a queue ([run-log](#run-log)) |
| **Sui mainnet** fullnode | Mystic Yeti holdings, LOFI, Yeti roles, the Cup's prize pool, the Cup's run log | Ranked runs can't start; roles and Cup records wait ([sui-mainnet](#sui-testnet-and-sui-mainnet)) |

Each runs on its own: one being down never makes the game show something wrong, only something late.

## Monitoring

- **`GET /api/health`** (https://space-surf.vercel.app/api/health) runs a live check of each service and answers
  `ok`, `warn`, `fail` or `off` for each, plus the worst of them. It answers HTTP **503 when a check fails**, so any
  uptime monitor can watch the URL. Anyone may read it: it holds no secrets. Answers are reused for a minute.
- **The [Live health workflow](https://github.com/Ultraviolet01/Space-surf/actions/workflows/health.yml)** runs it
  every 6 hours (and on demand: *Run workflow*). A failing check fails the run, and GitHub emails the repository owner.
  Warnings show as annotations, and each run's summary has the full table.
  GitHub turns scheduled workflows off in a public repository after 60 days without a commit: if that happens, turn it
  back on from the Actions tab.
  The workflow also reads the live `/api/config` and fails unless it names the Cup's run log on mainnet
  (`--expect-cup-log 0xe2762365…`, pinned in `.github/workflows/health.yml`), so a production deploy that lost the
  Cup's settings can't go unnoticed.
- **From a terminal:** `node scripts/ops.mjs health` prints the same table, plus the `config` line.

| Check | What it does | Warn | Fail |
|---|---|---|---|
| `database` | Writes a key of its own (`ops/probe/<uuid>`, gone after 5 min) to Redis and reads it back | | No answer, or a different value back |
| `walrus` | Asks the publisher for `/status`, and has the aggregator hand back the latest Ranks snapshot | | Either doesn't answer, or the snapshot can't be read |
| `walrus-uploads` | Run files waiting to be stored | Oldest waiting 30 min | Oldest waiting 26 h |
| `run-log` | Runs waiting to be recorded on Sui, and runs given up on after 8 tries | Any given up, or oldest waiting 30 min | Oldest waiting 26 h |
| `cup-log` | Where Cup runs are recorded: the Cup's run log on mainnet (`CUP_LOG_PACKAGE`, `CUP_LOG_OBJECT`) | | The Cup is set up but its mainnet log isn't, so Cup runs would go to the testnet log |
| `yeti-roles` | Yetis waiting for a role update on mainnet | More than 50 | |
| `sui-testnet` | The fullnode's chain id is testnet's; the arcade and run log objects exist with the right types; the referee's testnet SUI | Gas under 0.2 SUI | Wrong chain, a missing or wrong object, gas under 0.02 SUI |
| `sui-mainnet` | Chain id is mainnet's; the prize pool, Yeti roles and Cup run log objects exist with the right types; the referee's mainnet SUI (Yeti role and Cup record gas) | Gas under 0.2 SUI | Same as above |
| `cup-prize` | Reads the pool: open or closed, run fee, sponsor balance; weeks that ended but aren't paid; bot-flagged runs waiting for review | An unpaid ended week, or a review waiting | The pool can't be read |
| `daily-jobs` | When the daily queue job and the weekly snapshot last ran | Queue job over 26 h ago, snapshot over 8 days ago | |

## Recovery

Commands marked * need `CRON_SECRET` in the environment (the value set on Vercel). None of them can count a run twice
or pay anyone: they only send what is already waiting.

### database
**Players see:** "The game's database isn't answering right now. Try again in a minute." Runs can't start. A run that
ends during the outage is **kept on the player's device** and sent again by itself (when the connection is back, every
minute, and the next time the game opens, for the 2 hours its run id is good). The server answers a run sent twice
with its first answer and counts it once; a try that died half-way frees the run after a minute (it's taken again
only if nothing of it was kept yet).

**What the server does:** every Redis command has an 8-second limit; reads are tried 3 times, writes that can't be
repeated safely are sent once. Writes that collide (many runs on one board at once) retry with growing random waits.

**Do:** check Upstash's status and the database in the Vercel project (Storage). The game recovers by itself when it
answers again. If the database itself was lost, see [Rebuilding after data loss](#rebuilding-after-data-loss).

### walrus and walrus-uploads
**Players see:** nothing, except that a run's *replay file on Walrus* link stays "uploading". The run still counts
and is recorded on Sui with the blob id its file will have (worked out before storing).

**Do:** nothing while Mysten's testnet publisher is down; the daily job and the game's own checks on each run retry
the upload, and the file is stored under the id already on Sui. To push the queue at once: `node scripts/ops.mjs flush`*.
If `walrus` fails only on reading back the latest snapshot, the snapshot job may have stopped (see `daily-jobs`).

### run-log
**Players see:** the game-over card shows the run as "queued" until it's on Sui.

**Do:** if runs were given up on (most often the referee's testnet gas ran out):
1. `node scripts/ops.mjs failed`* lists them with their last error.
2. Fix the cause. Out of gas: send testnet SUI (faucet.sui.io) to the referee address, which `sui-testnet` gives in its
   warning and in its `payer` field.
3. `node scripts/ops.mjs retry`* puts them back on the queue and records them. Safe to repeat: a run the log already
   has is never recorded twice.

### yeti-roles
Rank-ups go to mainnet at once; other changes go with the daily job, 50 Yetis at a time. A long queue clears by itself
over the following days, or now with `node scripts/ops.mjs flush`* (repeat it). Out of mainnet gas: send SUI to the
referee address.

### cup-log
- **Fails with "Cup runs would be recorded on the testnet run log":** `CUP_LOG_PACKAGE` or `CUP_LOG_OBJECT` is missing
  on Vercel (the check names which). Set them to the Cup's run log (package `0x06b50143…b2323c`, object
  `0xe2762365…7914bb`, full ids in [TECHNICAL.md](TECHNICAL.md#contracts-and-addresses)) and redeploy. Until then,
  close the Cup (Admin on `/prize.html`), since its runs wouldn't be on mainnet. Cup runs recorded on testnet meanwhile
  are still replayed, signed and on Walrus; `scripts/cup-board.mjs` reads both logs.

### sui-testnet and sui-mainnet
- **Wrong chain id on testnet:** testnet was reset, so the arcade and run log are gone. Publish them again
  (`scripts/deploy-sui.mjs`, `scripts/deploy-runlog.mjs`), set the new `SUI_PACKAGE`, `SUI_ARCADE`, `RUNLOG_PACKAGE`,
  `RUNLOG_OBJECT` on Vercel and redeploy. Play carries on meanwhile; testnet records start again (they are demo records:
  [what's permanent](TECHNICAL.md#whats-permanent-and-what-isnt)). The Cup's records are on mainnet and aren't affected.
- **Wrong object type or missing object:** an environment variable points at the wrong object or network. Compare
  with the README's table of addresses. (After a package upgrade an object keeps its first package id in its type:
  set the check's expected package to that one.)
- **Low gas:** send SUI to the address the check's warning gives (also in its `payer` field).
- **The Cup's run log:** published once on mainnet (`SUI_NETWORK=mainnet REFEREE_SEED=… OWNER=<admin address> node
  scripts/deploy-runlog.mjs <package json>`, built with `sui move build --dump-bytecode-as-base64 -e mainnet` in
  `move-log/`). The script ends with two dry runs on the new log: a referee-signed Cup record goes through, one signed
  for another log is refused. Set `CUP_LOG_PACKAGE` and `CUP_LOG_OBJECT` on Vercel and redeploy; `/api/config` then
  shows `cupLog`, and How to play links to it. Do it before the Cup opens, so every Cup run is on mainnet.
  A publish on mainnet costs about 1.06 SUI (December 2026: a fixed 1.0301 SUI computation charge, plus storage;
  ordinary transactions such as a Cup record cost about 0.0026 SUI), so the referee's mainnet address must hold more
  than that. The script checks first and says how much to send if it's short; nothing is published then.

### cup-prize: funding and paying the Cup
The Cup takes entries only when the pool has a run fee and a sponsor deposit.
1. **Fund it:** on `/prize.html`, connect a wallet holding LOFI, enter an amount and press **Deposit** (`deposit`). Anyone can fund it.
2. **Before paying a week** (it's final at Monday 02:15 UTC, after the last run that could still land):
   - review any bot-flagged runs on `/prize.html` (Pay stays off until each is cleared or disqualified);
   - `node scripts/cup-board.mjs --week N` rebuilds the week's board from public records (the Cup's run log on
     mainnet, the testnet log for Cup runs from before it existed, and the run payments on mainnet) and checks that
     the server's winners match it;
   - `node scripts/prize-check.mjs --admin <admin address>` simulates the exact `pay_week` transaction on mainnet,
     with the server's winners, without sending it.
3. **Pay** on `/prize.html`. The `WeekPaid` event on mainnet lists every winner and amount: that's the lasting record.
4. `cup-prize` turns green again once the week is paid.

A paid Cup run whose start answer was lost can be asked for again within 30 seconds (the game does this itself);
after that the payment counts as used and its fee stays in that week's prize. The `RunBought` event proves the
payment if a player asks for a refund, which the admin can send by hand.

### daily-jobs
Vercel Cron calls `/api/runlog/flush` daily at 04:23 UTC and `/api/snapshot` on Mondays at 00:07 UTC (`vercel.json`),
with `CRON_SECRET`. If they stopped: check the project's Cron Jobs page on Vercel and that `CRON_SECRET` is set; run
them by hand with `node scripts/ops.mjs flush`*, and `curl -X POST -H "authorization: Bearer $CRON_SECRET"
https://space-surf.vercel.app/api/snapshot`.

### Rebuilding after data loss
If the Redis database were lost, this is where each part comes back from:

| Data | Comes back from |
|---|---|
| Cruise all-time Ranks, quests, badges | The arcade contract on Sui testnet (the game reads the Ranks from it) |
| Yeti roles and totals | Sui mainnet: the server reads a Yeti's on-chain record the first time it sees the Yeti again |
| Cup weekly boards | `node scripts/cup-board.mjs --week N`: every Cup run is in the Cup's run log on mainnet, with its replayed points |
| Cup runs' replay files | Walrus testnet for about 50 days; the server keeps its own copy for over a year (`/api/run/file`) |
| Cup payments | The pool on mainnet (`RunBought`); whether a week was paid (`WeekPaid`) |
| Bot reviews of an unpaid week | Not kept elsewhere: review the flagged runs again |
| Sign-ins | Players connect their wallet again (free) |

## Evidence, 29 and 30 December 2026

Run against the real networks: the drills and the prize check on 29 December, the production health check again
on 30 December, after the Cup's run log was published on mainnet.

**Failure drills** (`npm test`, every push; the browser test also drops the connection while a run is sent and checks it's kept on the device, sent again and counted once): Walrus down and back (3 runs recorded at once with their planned ids,
files stored under the same ids after the outage, warn after 30 min, fail after 26 h); Sui down for the run log (set
aside after 8 tries, listed with its error, recorded once by `/api/ops/retry`, not twice on a repeat); the database
down (clear 503, the health check fails, the run sent again counts once) and dying half-way through a run (taken again
after a minute, counted once; a different path or a rejected run stays refused); 40 runs on one board at once (all
kept; the old code lost some with "too much contention"); slow and failing database calls (time limits, retries only
where safe); a wrong network, a wrong object type and an empty gas wallet (`/api/health` fails with 503 and says which);
two server instances checking the database at the same moment (each reads back its own probe; with the old shared
probe key one of them reported a false failure); a Cup run recorded on the Cup's mainnet log and a Cruise run on the
testnet log, each linked to its own network, and the Cup run's kept replay file matching its path hash; the Cup set
up without its mainnet log (`cup-log` fails with 503, rather than Cup runs going to testnet unnoticed).

**Production health, live, 30 December 2026** (`/api/health` on space-surf.vercel.app, run on GitHub by the
[Live health workflow, run 52695827391](https://github.com/Ultraviolet01/Space-surf/actions/runs/52695827391), whose
log and summary anyone can read):
```
Space Surf health at 2026-12-30T06:35:29.292Z (https://space-surf.vercel.app): OK
 ✓ database        ok     422 ms  Upstash Redis: wrote a key and read it back
 ✓ walrus          ok     910 ms  Publisher up (531 ms); read back the latest Ranks snapshot, 654 bytes (85 ms)
 ✓ walrus-uploads  ok     377 ms  No run files waiting to be stored
 ✓ run-log         ok     383 ms  0 run(s) waiting to be recorded on Sui; 0 gave up after 8 tries
 ✓ cup-log         ok     221 ms  Cup runs are recorded on Sui mainnet, in run log 0xe2762365…7914bb (package 0x06b50143…b2323c); Cruise and demo runs on testnet
 ✓ yeti-roles      ok     381 ms  0 Yeti(s) waiting for a role update on mainnet (rank-ups go at once, the rest with the daily job, 50 at a time)
 ✓ sui-testnet     ok     442 ms  testnet (chain 69WiPg3D…), arcade, run log found; the referee (run log gas) has 0.858 SUI
 ✓ sui-mainnet     ok     277 ms  mainnet (chain 4btiuiMP…), Cup prize pool, Yeti roles, Cup run log found; the referee (Yeti role and Cup run log gas) has 0.905 SUI
 ✓ cup-prize       ok     335 ms  closed until the pool is funded (no sponsor deposit yet); paid out so far 0 LOFI
 ✓ daily-jobs      ok     256 ms  the daily queue job ran 2 h ago; the weekly Ranks snapshot ran 2 days ago
 ✓ config          ok             Cup runs are recorded on Sui mainnet, run log 0xe2762365e90be44e92b14acdd6dda8a5897222b586cdde90c50fa2c92e7914bb (package 0x06b50143adbd5fce767ca5fefeb45aced2f7fd00ca11c60f3c33333417b2323c)
```
The production `/api/config` the same morning (the game and the game-over card read the same answer):
```
"network": "testnet",
"cupLog": { "network": "mainnet",
  "package": "0x06b50143adbd5fce767ca5fefeb45aced2f7fd00ca11c60f3c33333417b2323c",
  "object": "0xe2762365e90be44e92b14acdd6dda8a5897222b586cdde90c50fa2c92e7914bb",
  "explorer": "https://suiscan.xyz/mainnet" }
```
The first check of 29 December, before the Cup's run log existed, is
[run 52494650590](https://github.com/Ultraviolet01/Space-surf/actions/runs/52494650590).

**Walrus testnet, live** (`node scripts/ops.mjs walrus-drill`):
```
  ✓ blob id worked out locally, before storing (1643 ms): ZRsBADMPgIZXkoBa99jd0OK6j_3Ktx1nBciTSE9NUZg
  ✓ upload while the publisher is down fails cleanly (613 ms): refused as expected (Walrus publisher: HTTP 404)
  ✓ upload once the publisher is back (10004 ms): ZRsBADMPgIZXkoBa99jd0OK6j_3Ktx1nBciTSE9NUZg
  ✓ stored under the planned id
  ✓ read back through the aggregator (1470 ms): same 89 bytes
  ✓ an id Walrus doesn't have reads as not found (346 ms): HTTP 404
  ✓ health ping (publisher /status, aggregator reads the file) (497 ms): publisher 497 ms, aggregator 32 ms
```

**Sui configuration, live:** the production check above confirms each fullnode's chain id and that the arcade
(`…::arcade::Arcade`) and run log (`…::run_log::RunLog`) on testnet, and the prize pool (`…::prize::Pool<…::LOFI::LOFI>`),
Yeti roles (`…::yeti_rank::YetiRanks`) and the Cup's run log (`0x06b50143…::run_log::RunLog`) on mainnet, have the types
the server expects.

**Prize pool, live** (`node scripts/prize-check.mjs --admin <admin address>`, simulated on mainnet, nothing sent):
```
  ✓ the fullnode is Sui mainnet (chain 4btiuiMP…)
  ✓ the pool is a prize::Pool<LOFI> of package 0x2d28129a…
  sponsor balance 0 LOFI; run fee 50 LOFI; deposited in all 0 LOFI; paid out in all 0 LOFI
  The Cup is closed until the pool is funded (the game takes no Cup entries without a sponsor deposit).
  ✓ the admin wallet holds the pool's admin key 0x93ad4410…
  it holds 0.092 SUI for gas and 0 LOFI
  ✓ pay week 2973 (the last that ended) to the server's 0 winner(s): would succeed (events: WeekPaid); gas 0.0025 SUI
  ✓ guard: pay week 2973 more than the pool holds: refused by the contract with ENotEnoughFunds
  ✓ guard: pay week 2973 to someone who didn't buy a run that week: refused by the contract with ENotAPlayer
  ✓ guard: pay this week (2974) before it ends: refused by the contract with EWeekNotOver
```
**Cup board from public records, live** (`node scripts/cup-board.mjs`, 30 December): week 2973 has 0 Cup runs in the
Cup's run log on mainnet (0 recorded in all) or the testnet run log (33 recorded in all, every one a demo run), and 0
paying players on mainnet, matching the server's 0 winners.

**The Cup's run log on mainnet, published 30 December 2026** (`SUI_NETWORK=mainnet node scripts/deploy-runlog.mjs`):
```
publish: 7XSA91FrAXgN5Xn1ytK9gUr972i7mU8j6TPs5XsLwCsQ
set referee + hand over AdminCap: AJQiSqEW8vor8PB6cFQJBYMr4JmAK9CNnu6yHtsBdH5b
dry run, a referee-signed Cup run: recorded (RunRecorded), gas 0.0026 SUI
dry run, the same run signed for another log: refused: MoveAbort … run_log::record, abort code 3 (EWrongLog)
CUP_LOG_PACKAGE 0x06b50143adbd5fce767ca5fefeb45aced2f7fd00ca11c60f3c33333417b2323c
CUP_LOG_OBJECT  0xe2762365e90be44e92b14acdd6dda8a5897222b586cdde90c50fa2c92e7914bb
```
Checked on chain afterwards: the RunLog is shared, holds the referee's key and 0 runs; its AdminCap and UpgradeCap are
with the admin wallet (which also holds the prize pool's and the Yeti roles' admin keys). The publish cost 1.0564 SUI
(1.0301 computation, 0.0282 storage, 0.0020 rebate) and the setup 0.0003 SUI; the referee has 0.905 SUI left on
mainnet. The Cup hasn't opened, so no Cup run has been recorded anywhere yet; the first one goes to this log.

**What this can't show yet:** a real payout. The Cup has never been funded (sponsor balance 0), so no LOFI has been
deposited or paid on mainnet; funding and paying are covered by the contract's tests (`move-prize/tests`, 19 tests:
the split, every guard, fees that can't be withdrawn) and by the simulation above on the real pool. The admin wallet
holds no LOFI, so the first deposit has to come from a wallet that does.
