# Space Surf

[![Tests](https://github.com/Ultraviolet01/Space-surf/actions/workflows/tests.yml/badge.svg)](https://github.com/Ultraviolet01/Space-surf/actions/workflows/tests.yml)

**A 3D space-dodge game for Mystic Yeti holders where every run is replayed by a referee, recorded on Sui and stored
in full on Walrus.**

Fly your **Mystic Yeti** through five zones, scrape past asteroids for bonus points, pick boost cards and keep a daily
streak. Play **Cruise** for free (weekly Ranks, quests, 26 badges) or enter the **Cup**, where the week's top 10 share
a LOFI prize. Every Yeti climbs **35 lifetime roles**, from Stowaway to Mystic Yeti God, kept on Sui mainnet under the
NFT itself, so the rank goes with the Yeti when it's sold.

| | |
|---|---|
| **Play** | https://space-surf.vercel.app (no wallet needed: the judges' tour opens on the first visit) |
| **Demo video** | https://www.youtube.com/watch?v=nBag4Rc6hZk |
| **Code** | https://github.com/Ultraviolet01/Space-surf |
| **New here?** | [Space Surf, in plain words](GUIDE.md): a 3-minute, no-jargon guide |
| **Technical details** | [TECHNICAL.md](TECHNICAL.md): contracts, the referee, the bot check, testing, deploying |
| **Security** | [Security audit](SECURITY-AUDIT.md): nothing critical; 3 medium issues fixed |
| **Operations** | Live health at [`/api/health`](https://space-surf.vercel.app/api/health), checked every 6 hours; [runbook](OPERATIONS.md) |

## For judges: no wallet needed

Watch the **[3-minute demo video](https://www.youtube.com/watch?v=nBag4Rc6hZk)**, then open
**https://space-surf.vercel.app** (or `/?judge`). The tour card opens by itself, every step works without a wallet,
and **every run you fly is recorded on Sui and Walrus**:

1. **Fly now**: a guest run. The game-over card links to the run's Sui transaction and its replay file on Walrus.
2. **Quests, streak and badges**: today's quests, the streak road and the badges you earn.
3. **Fly a Mystic Yeti**: a test flight on a real one-of-one Yeti with its trait perks, and the role it would earn.
4. **Your Yeti matters**: this week's 5 traits of the week, trait perks and the 35 roles.
5. **Try the Cup**: a free practice run under the Cup's rules, recorded on Sui, just not counted for the prize.
6. **See the Ranks**: the Cruise and Cup weekly boards and the all-time board on Sui.
7. **See the prize**: this week's LOFI prize. It shows 0 LOFI and paid entry stays closed until the first sponsor
   deposit; the free practice run works either way.

It works on phones too: drag to steer, tap a card to pick a boost. [The tour in full detail](TECHNICAL.md#the-judges-tour-step-by-step).

## How to play

```mermaid
flowchart TB
    Start(["🌐 Open the game and<br/>connect your Sui wallet"]) --> Yeti
    Yeti["🟣 Your own Mystic Yeti rides the rocket<br/>its traits give it perks in Cruise"] --> Fly

    subgraph Fly["🚀 Fly: steer, dodge rocks, it keeps getting faster"]
        direction LR
        Z1["Outer Space"] -- "🌀 warp gate" --> Z2["Asteroid Belt"]
        Z2 -- "🌀 warp gate" --> Z3["Galactic Drift"]
        Z3 -- "🌀 warp gate" --> Z4["Deep Cosmic Zone"]
        Z4 -- "🌀 warp gate" --> Z5["Milky Way"]
        Z5 -. "loops back" .-> Z1
    end

    Help["What helps you on the way<br/>✨ Stardust: 100 = an extra life<br/>📯 Golden Horn: rare, worth 50 Stardust<br/>⚡ Power-ups: Dash, Magnet, Slow-Mo, Nova, Radar, Mystery Box<br/>🃏 Boost cards: pick 1 of 3, one free reroll"]
    Help -.-> Fly

    Fly -- "💥 crash: the run ends" --> Check["🧑‍⚖️ The referee replays<br/>every move to check it"]
    Check --> Saved["⛓️ Saved on Sui<br/>replay file on Walrus"]
    Saved --> Cruise["🏁 Cruise: weekly leaderboard,<br/>quests, streaks, badges"]
    Saved --> BotCheck["🤖 Cup runs: bot check<br/>bot-like runs are reviewed<br/>before the prize is paid"]
    BotCheck --> Cup["🏆 Cup: top 10 share<br/>the weekly LOFI prize"]
    Saved --> Rank["🎖️ Your Yeti climbs 35 roles<br/>Stowaway to Mystic Yeti God, kept with the NFT"]
```

- Steer with the mouse, touch or arrow keys. **1 metre = 1 point**, and every **near miss** is **+50**.
- **Stardust**: every 100 is an extra life. **Boost cards**: fill the BOOST bar and pick 1 of 3 (one free reroll).
- Connect a Sui wallet (Slush, Suiet, Phantom or any Wallet Standard wallet) to fly your own Yetis on the Ranks.

## Your Yeti is the core

- **Trait perks (Cruise only).** Its Fur and Head Gear each give a small perk, like starting with a shield or steering
  7% faster. Never extra speed.
- **5 traits of the week.** Every Monday 5 traits are picked automatically; Yetis with any of them earn 2x boost XP
  all week ([season schedule](TECHNICAL.md#season-schedule-december-2026-to-june-2027)).
- **35 lifetime roles.** Rank points come from everything a Yeti does (distance, near misses, days flown ...). They
  are kept in the `yeti_rank` contract on Sui mainnet under the NFT's own id, so a sold Yeti keeps its rank.

## Two modes

| | Cruise | Cup |
|---|---|---|
| Entry | Free | 50 LOFI a run, paid on Sui mainnet |
| Extras | Trait perks, quests, badges, streak lives | None of these: every Yeti flies the same |
| Board | Cruise weekly board and all-time Ranks | Cup weekly board; the top 10 share the week's LOFI prize |
| Records | Sui testnet + Walrus | **Sui mainnet** (permanent) + Walrus |

## Built on the Sui Stack

| Piece | What it does in Space Surf |
|---|---|
| **Sui Move** (4 contracts) | `arcade`: the Ranks, pilot records, quests and 26 badges, with tiers worked out by the contract. `run_log`: a record of every run. `yeti_rank`: each Yeti's lifetime role. `prize`: the weekly LOFI pool |
| **Walrus** | Every run's full file (seed and the rocket's whole path, signed by the referee), so anyone can replay it; plus a signed snapshot of the Ranks every week |
| **Sui wallets** | Wallet Standard sign-in (a free signature, nothing on-chain) and transactions; plain keys and zkLogin accounts both work |
| **Mystic Yeti NFTs and LOFI** | Read from Sui mainnet, including Yetis kept in kiosks. Ownership is checked again at every take-off, so a sold Yeti can't be flown by its old holder |
| **Sui reads** | The Ranks are one shared object, read straight from Sui over gRPC |

## How it stays fair

- **The replay referee.** The browser can be tampered with, so a score is never just believed. The server gives each
  run a random seed, the game sends back the rocket's path, and the server **flies the run again** with the same rules
  (`public/js/sim.js`, shared by the game and the server). Invented, edited, sped-up or copied runs are refused, and
  the score that counts is the replay's, never the game's. This holds for Cruise and Cup runs alike.
- **The Cup's bot check.** Every Cup run is also checked for how the rocket moves. A run that moves like a program is
  marked **IN REVIEW**, and the week's LOFI is paid only after the Cup admin clears or disqualifies it.
- **The contract checks too.** The `arcade` contract only accepts a run signed by the referee's key, from the right
  player, once.
- **The LOFI is safe from the server.** The server holds no key that can move the prize. Only the pool's admin wallet
  pays, once a week has ended, to at most 10 winners who each bought a Cup run that week (the contract checks), and
  run fees can never be withdrawn: they only go to that week's winners.
- **Anyone can check any run** with `node scripts/verify-run.mjs <blob id>`, no trust in the server needed.

### See it on-chain

A guest run flown on the live site on 23 December 2026 (335 m, 6 near misses): its
[record on Sui](https://suiscan.xyz/testnet/tx/6SaKBU94FfBm7sXhskdSW1boA8GoZgzwgyWEAXx1TNEJ) and its
[replay file on Walrus](https://aggregator.walrus-testnet.walrus.space/v1/blobs/dtNanXrzYaHZEpm62eCFtoL2eNyz-qCAsn-mG9aVGVU).
Replaying it from that file:

```sh
$ node scripts/verify-run.mjs dtNanXrzYaHZEpm62eCFtoL2eNyz-qCAsn-mG9aVGVU
signed by the referee 210fbbde05a68a60…: yes
path matches its hash: yes
replay: 335 m, 6 near misses, 15.8 s
record: 335 m, 6 near misses (Guest, demo run)
VERIFIED: the replay gives exactly the recorded run
```

What you still trust is the referee's key; how that's limited is in [TECHNICAL.md](TECHNICAL.md#2-every-ranked-run-on-sui-the-run-log-and-on-walrus-replayable-by-anyone).

## How it works

```mermaid
flowchart TD
    You["🎮 1. You fly a run<br/>in the browser or on a phone"]
    Ref["🧑‍⚖️ 2. The game's server replays it<br/>same world, same rules:<br/>a faked run is refused"]
    You -- "your rocket's path" --> Ref

    subgraph Main["4. Recorded on Sui mainnet: permanent, real LOFI"]
        Cup["🏆 LOFI Cup<br/>Cup run records and prize pool,<br/>top 10 paid each week"]
        Roles["🎖️ Your Yeti's role<br/>35 ranks, kept with the NFT"]
    end

    subgraph Free["3. Recorded on free test networks: demo records"]
        Walrus["📦 Walrus<br/>every run's replay file,<br/>anyone can replay it"]
        Test["📋 Sui testnet<br/>Cruise leaderboard,<br/>quests and run records"]
    end

    Ref -- "Yeti stats" --> Roles
    Ref -- "Cup runs,<br/>after a bot check" --> Cup
    Ref -- "Cruise runs" --> Test
    Ref -- "every run" --> Walrus
```

## Contracts

| Contract | Network | What it holds |
|---|---|---|
| `arcade` | Sui testnet | Cruise Ranks, pilot records, quests and badges. Package `0x4630841d…6cba7bc5`, Arcade [`0x63e151cf…d1169b72`](https://suiscan.xyz/testnet/object/0x63e151cfd98d69a017fec1e8aba90872eceb10c00c834bc7f5ed4aadd1169b72) |
| `run_log` | Sui testnet | Every Cruise and demo run. RunLog [`0x857fc9a4…5333fa`](https://suiscan.xyz/testnet/object/0x857fc9a43663b515c0adeb75f6eea7f9ca27103289aead927ecb343dbe5333fa) |
| `run_log`, the Cup's copy | **Sui mainnet** | Every Cup run, permanent. RunLog [`0xe2762365…7914bb`](https://suiscan.xyz/mainnet/object/0xe2762365e90be44e92b14acdd6dda8a5897222b586cdde90c50fa2c92e7914bb) |
| `yeti_rank` | **Sui mainnet** | Each Yeti's 35-role record. Records [`0xa5b93163…c26131`](https://suiscan.xyz/mainnet/object/0xa5b93163fa12073d885bee34d2de6c1aa81b04ee7e0ca2452a3c5a3cf6c26131) |
| `prize` | **Sui mainnet** | The weekly LOFI Cup pool. Pool [`0xaeb516b1…fe62197c`](https://suiscan.xyz/mainnet/object/0xaeb516b1f79af13336ea72cb9d40dbed40a9e095f5716b4e00587e0cfe62197c) |

Full ids: [TECHNICAL.md](TECHNICAL.md#contracts-and-addresses). Why each one is on its network: [here](TECHNICAL.md#which-contract-is-on-which-network-and-why).

**What's permanent:** everything that decides or moves money is on Sui mainnet: each Cup run's record, every LOFI
payment and payout, and each Yeti's role. The Cruise Ranks and the replay files are on the free test networks:
demo records that a testnet reset or Walrus expiry (about 50 days) can wipe ([details](TECHNICAL.md#whats-permanent-and-what-isnt)).

## What's next

- Permanent records for Cruise runs too (Cup runs are on mainnet already).
- A stronger Cup bot defence: reveal the world in chunks as the run goes, so no one can plan a whole run in advance.
- Platinum badges as Sui objects (NFT trophies) in the pilot's wallet.
- A small SDK so other games can reuse the referee + Walrus + run log pattern.

## Run it yourself

```
npm install
npm run dev              # http://localhost:3000
npm test                 # 72 tests: the referee, the Cup, sign-in, Walrus, storage, quests, failure drills
npm run test:browser     # plays the real game in Chromium
```

Every push runs the JavaScript tests, the Move tests of all four contracts and the browser tests on
[GitHub Actions](https://github.com/Ultraviolet01/Space-surf/actions/workflows/tests.yml). Deploying the contracts
and the site: [TECHNICAL.md](TECHNICAL.md#deploy-the-contract-sui-testnet).
