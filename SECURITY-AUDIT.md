# Security audit: contracts and referee

**Date:** 28 December 2026
**Scope:** the four Move contracts and the server referee.

| Part | Files |
|---|---|
| Arcade (Sui testnet) | `move/sources/arcade.move`, `move/sources/badges.move` |
| Run log (Sui testnet) | `move-log/sources/run_log.move` |
| LOFI Cup prize pool (Sui mainnet) | `move-prize/sources/prize.move` |
| Yeti roles (Sui mainnet) | `move-rank/sources/yeti_rank.move` |
| Referee and server | `server/core.mjs`, `server/ticket.mjs`, `server/runlog.mjs`, `server/rank.mjs`, `server/prize.mjs`, `public/prize.html` (payout page) |

**Method:** I read every file in scope line by line, then ran every test suite. Each issue fixed here has a new test
that fails without the fix.

This is an internal review, written with an AI assistant. It is not a third-party audit.

## Summary

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | Cup: one entry fee could buy many tries at the same world | Medium | **Fixed** |
| 2 | Cup: a week could be paid out before its last runs had landed | Medium | **Fixed** |
| 3 | Yeti roles: one Yeti the chain refuses blocked every role update | Medium (availability) | **Fixed** |
| 4 | The player knows the run's seed, so a bot can compute a perfect run | Medium | Open, inherent; mitigated: bot-like Cup runs are held for review before payout |
| 5 | Trust in the referee key and the prize admin | Trust model | Documented |
| 6 | One key signs tickets and also pays gas on both networks | Low | Open, recommendation |
| 7 | Arcade tickets don't expire | Low | Open, testnet stats only |
| 8 | Sign-in tokens lasted a year | Low | **Fixed** (follow-up): 30 days |
| 9 | The cron secret was compared in non-constant time | Low | **Fixed** |
| 10 | Only the first Cup payment in one transaction started a run | Low | **Fixed** (follow-up) |

**Nothing critical was found.** No finding lets anyone take LOFI from the prize pool, post a score the replay doesn't
back, use someone else's ticket, or lower a Yeti's role.

---

## Fixed

### 1. Cup: one entry fee could buy many tries at the same world (Medium)

**Before:** a Cup entry (one `buy_run` payment) starts a run from a fresh seed. If the start's answer was lost, asking
again with the same payment returned the same run, with no time limit. A player could start the run, fly it, crash,
reload and get the same world again. They could practise it until a good attempt and submit only that one, all for one
entry fee.

**Fix (`server/core.mjs`, `prizeRunFor`):** the same run is handed out again only within 30 seconds of the start, which
is enough for a lost answer. After that, the payment counts as used: "That payment's run has already started. Each Cup
entry is one run." The run that did start can still be finished.

**Test:** `Cup (audit): one payment is one try…` in `test/prize.test.mjs`.

### 2. Cup: a week could be paid out before its last runs had landed (Medium)

**Before:** a Cup payment made just before Monday 00:00 UTC can still start a run in a 15-minute grace period, and a run
token lasts 2 hours. But the payout page (`prize.html`) offered "Pay week N" as soon as the week ended. A run landing
after the payout could change the week's board, so the winners on the board and the wallets paid would disagree.

**Fix:**
- **The board becomes final at a set time:** the week's end, plus the 15-minute grace, plus the 2-hour run lifetime. `/api/prize/week` reports `final` and `finalAt`.
- **The payout page waits:** it shows FINISHING, with the time the week becomes final, instead of a Pay button.
- **The server refuses late runs:** a run that lands after that time is refused, so a final board can't change.
- **Winners can be checked before paying:** each winner on the payout page links to its run's record on Sui and its replay file on Walrus. This also helps with finding 4.

**Tests:** both `Cup (audit)` tests in `test/prize.test.mjs`.

### 3. Yeti roles: one refused Yeti blocked every role update (Medium, availability)

**Before:** role updates are sent to mainnet in one transaction for up to 50 Yetis. The contract refuses any record
lower than the one it holds (`EGoesDown`). If the server's copy of one Yeti was lower than the chain's (say after a
store reset when the chain read also failed), that whole transaction would fail on every retry. No Yeti's role would
ever be saved again.

**Fix (`server/core.mjs`, `flushRanks`):** if the batch fails, the server sends the Yetis one by one. A Yeti the chain
refuses takes the higher of each number from its chain record, then tries once more. Only the Yetis actually recorded
leave the queue; the rest are tried again next time.

**Test:** `Yeti roles (audit)…` in `test/server.test.mjs`. It uses a stand-in contract that refuses lower numbers, as
the real one does.

### 9. The cron secret was compared in non-constant time (Low)

The two cron endpoints (`/api/runlog/flush`, `/api/snapshot`) now compare the secret in constant time.

---

## Open

### 4. The player knows the run's seed, so a bot can compute a perfect run (Medium, inherent)

The browser needs the seed to draw the world, and the world is deterministic. So a program can work out a near-perfect
path for that world and submit it.

The replay proves the path is **legal**: it fits the world, the rocket's speed limits and the time since the run began.
It doesn't prove a **human** flew it. Every leaderboard where the client runs the game has this problem. It matters
most for the Cup, where LOFI is at stake.

**What limits it today:**
- **Every Cup run is replayable by anyone.** Its seed and full path are public on Walrus.
- **The admin can check winners before paying.** The payout page now links each winner's run (fix 2).
- **A run can't be longer than real time.** Its length can't exceed the time since its run token was issued, so a bot still has to wait out a long run.
- **One entry is one try.** Fix 1 stops anyone rehearsing a paid world.
- **Bot check, with review before payout (follow-up).** Every Cup run is checked for how the rocket moves from one
  1/60 s step to the next (`server/botcheck.mjs`). The game's keyboard and mouse never reach the rocket's top speed and
  slow down gradually; touch eases in and out. A program writing the path moves at top speed or not at all, and stops
  dead. A run is flagged at 90%+ of moves at top speed (people: at most 79% in tests, on touch) or 4+ dead stops a
  minute (people: never 4 in a run). A flagged run stays on the board, marked IN REVIEW, and **a week with a flagged
  run in its top 10 can't be paid** until the wallet holding the pool's `PrizeAdmin` key clears or disqualifies it
  on `/prize.html`, with a chart of the run's motion. Each decision is a signed message from that wallet, checked
  against the key's owner on mainnet. Tested on every run in the testnet run log, on hundreds of runs flown through
  copies of the game's own controls (`test/hands.mjs`, 12 to 120 frames a second), and on the test autopilot.

**Still open:** a bot that copies the game's own steering code passes the check. Next steps, if that happens:
- Reveal the world in chunks as the run goes, so no one sees the whole world in advance.
- Cap Cup prizes for players with no history.

### 5. Trust model (documented in the README)

- **The referee key.** The contracts accept a run when the referee's ed25519 key has signed it. Whoever holds `REFEREE_SEED` could sign a run that never happened. Such a run would still be public and would fail `verify-run.mjs`. The key can be rotated, submissions can be paused, and the key can't move prize funds. See the README section "What you still trust: the referee's key".
- **The prize admin (`PrizeAdmin`).**
  - Chooses the winners and the sponsor part when paying a week. The contract checks that every winner bought a run that week, that each week is paid once and only after it ends, and that the shares add up exactly. It doesn't check winners against the board, which lives off-chain.
  - Can take back **sponsor** deposits at any time. **Run fees can't be withdrawn**: they only go to that week's winners.
  - If the admin never pays a week, that week's run fees stay locked in the pool. No one else can move them.
- **The Yeti role recorder.** It can add progress to any object id; the contract can't check that the id is a Mystic Yeti. The server only records Yetis it has just seen in the player's wallet on mainnet. Numbers can only go up.

### 6. One key signs tickets and also pays gas on both networks (Low)

`REFEREE_SEED` signs arcade tickets, run-log records, Walrus files and snapshots. The same key is also the Sui account
that pays gas for the run log (testnet) and for role updates (mainnet, about 1 SUI).

Each kind of signed message has its own prefix (`spacesurf:v1`, `spacesurf:log:v1`, JSON files), and Sui
transactions are signed over an intent hash. So I found no way to turn one kind of signature into another.

**Recommendation:** use a separate key for gas, so a key that leaks from a spending script can't sign scores, and keep
the mainnet balance low.

### 7. Arcade tickets don't expire (Low)

A signed ticket can be submitted any time later. The streak on the arcade uses the day it's submitted, so a player
could keep tickets back and submit one a day to keep that streak going without flying.

This only affects the testnet arcade's own streak and badges. The server's quests and streak, the Ranks, the Cup and
the roles aren't affected.

**Possible fix (needs a contract upgrade):** have the contract use the ticket's `day` for the streak, or reject a
ticket more than one day old.

### 8. Sign-in tokens lasted a year (Low): fixed in the follow-up

A pilot token is an HMAC-signed bearer token kept in the browser's `localStorage`. It was valid for 365 days. A stolen
token lets someone fly the owner's Yetis on the Ranks under their name. It can't move funds: payments are signed by
the wallet itself.

**Fix:** tokens now last **30 days**. After that the server answers 401, and the game signs the player out and says
"Your sign-in expired (they last 30 days). Connect your wallet again: it's free." Signing in again is one free wallet
signature.

**Still open:** there's no way to revoke a single token before it expires. A per-pilot token version the server can
bump would add that. Player text is escaped before it's shown, which limits the XSS risk.

**Test:** `a sign-in lasts 30 days…` in `test/server.test.mjs`.

### 10. Only the first Cup payment in one transaction started a run (Low): fixed in the follow-up

If a wallet bought two runs in one transaction, only the first would start a run. The game's own buy button buys one
run per transaction, but another wallet or script could buy several.

**Fix:** the server reads every `RunBought` event for the pilot in the transaction, and each payment starts its own
run. The first payment is kept under `pay/<digest>` as before, the others under `pay/<digest>:<n>`. Each one is still
claimed atomically, flown once, and bound to the pilot who paid. The 30-second rule from fix 1 applies to each.

**Test:** `Cup: a transaction that buys several runs…` in `test/prize.test.mjs`.

---

## Checked and sound

**Arcade (`arcade.move`)**
- Checks the referee's ed25519 signature over the exact ticket bytes, then:
  - the ticket's prefix (`spacesurf:v1`);
  - that the ticket is for this Arcade (`EWrongArcade`) and the sender is its player (`EWrongPlayer`), so a ticket can't be used by someone else or on another arcade;
  - that the run id hasn't been used (`EAlreadySubmitted`).
- Recomputes the points itself.
- Parses tickets strictly: length limits on every field, the day window, at most 40 quests, and no trailing bytes.
- Only the `AdminCap` can change the referee key or pause the arcade.

**Run log (`run_log.move`)**
- Has its own prefix (`spacesurf:log:v1`) and checks the log id.
- Records each run once (`EAlreadyRecorded`).
- Parses records strictly and refuses trailing bytes.

**Prize (`prize.move`)**
- A payment must be exactly the run fee.
- Each week is paid at most once (`EAlreadyPaid`), and only after it has ended (`EWeekNotOver`).
- Winners must have bought a run that week, there are at most 10, and none appears twice.
- The split uses u128 arithmetic, with leftover dust going to first place, so the whole prize is paid out exactly.
- Run fees can never be withdrawn. Only the matching `PrizeAdmin` can act on a pool.

**Yeti roles (`yeti_rank.move`)**
- Only the recorder address can write, every number can only go up, and only the `AdminCap` can change the recorder.

**Referee (`server/core.mjs`)**
- **Sign-in:** the challenge is bound to the address and the network, expires in 5 minutes and can be used once. The signature is checked, with zkLogin supported.
- **Tokens:** session and run tokens are HMAC-SHA256, checked in constant time, with a kind and an expiry.
- **Ranked runs:**
  - Yeti ownership is checked fresh on mainnet at every start.
  - Each run token is bound to one pilot and can be finished once.
  - The path is size-capped before it's unzipped, and the unzip is capped too.
  - The run is replayed under the rules sealed in its token, and can't be longer than the time since it started.
  - Points come only from the replay, never from the browser's numbers.
- **Cup payments:**
  - The payment must be a `RunBought` event from this pool, paid by this pilot, this week (15-minute grace).
  - It is claimed once, atomically, and refused if it belongs to another pilot.
- **Perks are server-sealed:** a Yeti's perks and 2x XP are decided by the server from on-chain traits and sealed in the run token. The browser can't add perks, and the Cup gets none.
- **Demo runs:** capped per IP per day and in total per day, never ranked and never in the Cup.

## Tests after the fixes

| Suite | Result |
|---|---|
| Unit tests (`npm test`) | 62 passed, including the 3 audit tests and 7 follow-up tests (tokens, payments, bot check and review) |
| Move: arcade | 7 passed |
| Move: run log | 6 passed |
| Move: prize | 18 passed |
| Move: yeti_rank | 5 passed |
| Browser: full game (`test/e2e.mjs`) | all checks passed |
| Browser: judges' tour (`test/judge-look.mjs`) | all checks passed |
| Public verifier (`scripts/verify-run.mjs` on the README's example run) | VERIFIED |

All of these except the verifier also run on GitHub Actions on every push (`.github/workflows/tests.yml`): unit
tests, the four Move packages, and both browser tests in Chrome.

## Follow-up (28 December 2026)

An outside review of the repo agreed with this report and listed next steps. Done since then, without needing any
wallet:

- **Finding 8:** sign-in tokens now last 30 days.
- **Finding 10:** every Cup payment in a transaction starts its own run.
- **Browser tests on GitHub:** the full-game and judges' tour tests now run in Chrome on every push.
- **Finding 4:** bot-like Cup runs are flagged and held for the Cup admin's review before the week is paid.

Still waiting on the owner's wallet:

- **Finding 6:** a separate gas key (fund it, then `set_recorder` on the roles contract).
- **Finding 7:** tickets that expire (an upgrade of the testnet arcade contract).
- **Opening the Cup:** its first sponsor deposit.

