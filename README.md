# Space Surf

[![Tests](https://github.com/Ultraviolet01/Space-surf/actions/workflows/tests.yml/badge.svg)](https://github.com/Ultraviolet01/Space-surf/actions/workflows/tests.yml)

**A 3D space-dodge game where every run is refereed, signed, saved on Sui, and recorded in full on Walrus.**

Fly your **Mystic Yeti** through five zones, scrape past asteroids for bonus points and keep a daily streak. Connect a **Sui wallet** and every finished run is stored on **Walrus** and saved to Space Surf's
`arcade` Move contract on **Sui testnet**, which checks each run itself and keeps the public Ranks, pilot records,
quests and 26 badges on-chain.

**Your Yeti is the core.** Its Fur and Head Gear give it perks in Cruise, 5 traits each week earn double boost XP,
and every Yeti climbs **35 lifetime roles (Stowaway, Asteroid Chaser … Mystic Yeti God)**, earned from everything it does, not just distance, and
kept on Sui mainnet under the NFT itself, so the rank goes with the Yeti when it's sold.

| | |
|---|---|
| **Play** | https://space-surf.vercel.app (no wallet needed: the judges' tour opens on the first visit) |
| **New here?** | Read [Space Surf, in plain words](GUIDE.md): a 3-minute, no-jargon guide |
| **Demo video** | https://www.youtube.com/watch?v=nBag4Rc6hZk |
| **Code** | https://github.com/Ultraviolet01/Space-surf |
| **Security** | [Security audit of the contracts and referee](SECURITY-AUDIT.md): nothing critical; 3 medium issues fixed |
| **Fair play (Cup)** | Every Cup run gets a [bot check](#the-cups-bot-check-flagged-runs-are-reviewed-before-payout): a run that moves like a program is marked **IN REVIEW**, and the week's LOFI is paid only after the Cup admin clears or disqualifies it |
| **Network** | Sui testnet + Walrus testnet for runs and the Cruise Ranks (free to play and to store; **demo records, not permanent**: [what's kept and for how long](#whats-permanent-and-what-isnt)); Sui mainnet for the Yeti roles, the Cup's LOFI and the Cup's run records (permanent) |
| **Operations** | Live health of every outside service at [`/api/health`](https://space-surf.vercel.app/api/health), checked every 6 hours ([Live health workflow](https://github.com/Ultraviolet01/Space-surf/actions/workflows/health.yml)); [runbook: what to do when something fails](OPERATIONS.md) |
| **Package / Arcade object** | `0x4630841d68a3e999abb75d76b4377d71931f9e51745f2a9f7e81607d6cba7bc5` / `0x63e151cfd98d69a017fec1e8aba90872eceb10c00c834bc7f5ed4aadd1169b72` |
| **Run log, Sui testnet (Cruise and demo runs)** | package `0x635c614ecc78b668758bb88e40f7a44d296f04f1504ece6b4d5091b48b367d92`, RunLog object [`0x857fc9a4…5333fa`](https://suiscan.xyz/testnet/object/0x857fc9a43663b515c0adeb75f6eea7f9ca27103289aead927ecb343dbe5333fa), recorded by `0x7298a86b…1df405` |
| **Cup run log (Sui mainnet)** | Package [`0x06b50143…b2323c`](https://suiscan.xyz/mainnet/object/0x06b50143adbd5fce767ca5fefeb45aced2f7fd00ca11c60f3c33333417b2323c), run log [`0xe2762365…7914bb`](https://suiscan.xyz/mainnet/object/0xe2762365e90be44e92b14acdd6dda8a5897222b586cdde90c50fa2c92e7914bb) (`move-log/`, `run_log`, the same contract as the testnet run log): every Cup run, recorded where it can't be reset |
| **Yeti roles (Sui mainnet)** | Package [`0x982763fd…07b467`](https://suiscan.xyz/mainnet/object/0x982763fd9e8c7f7bb05bd7cc406f92bef76033040b17ecb8388d4a746507b467), records object [`0xa5b93163…c26131`](https://suiscan.xyz/mainnet/object/0xa5b93163fa12073d885bee34d2de6c1aa81b04ee7e0ca2452a3c5a3cf6c26131) (`move-rank/`, `yeti_rank`): each Yeti's 35-role lifetime record, keyed by the NFT's object id |
| **LOFI Cup prize pool (Sui mainnet)** | package `0x2d28129a3fd0758c8479132a0817b14d0e3f008004629eeb3c70e0dc28e5e38d`, pool `0xaeb516b1f79af13336ea72cb9d40dbed40a9e095f5716b4e00587e0cfe62197c` |

> **Short description:** Space Surf is an arcade space-dodge game whose leaderboard lives in a Sui Move contract. A
> server referee replays every ranked run from its seed and the rocket's recorded path, stores the full run record on Walrus and signs a ticket
> holding the Walrus blob id; the player's own wallet submits it; the contract verifies the signature, Arcade, sender
> and replay itself, then updates the on-chain Ranks, quests and badges. Cup runs, which win real LOFI, also get a bot
> check: a run that moves like a program is held for the Cup admin's review before the week is paid.

---

## For judges: no wallet needed
Watch the **[3-minute demo video](https://www.youtube.com/watch?v=nBag4Rc6hZk)**, then open
**https://space-surf.vercel.app** (or `/?judge`). The tour card pops up as soon as the page loads, for anyone who isn't
flying their own Yeti; every step works without a wallet, and **every run you fly is recorded on Sui and Walrus**:

1. **Fly now**: a guest run with boost cards, short zones and quests. When it ends, the game-over card links to the
   run's Sui transaction and its replay file on Walrus.
2. **Quests, streak and badges**: today's quests, the streak road, banked lives and the badges you earn.
3. **Fly a Mystic Yeti**: a one-off test flight on a one-of-one showcase Yeti (real Yeti, real art), with its trait
   perks. The game-over card shows the role this run would earn a real Yeti (for example "Stowaway, 64 pts, 86 pts to
   Space Cadet"); nothing is saved for a showcase Yeti. Back home, the rocket's rider is Lofi again. The game itself is
   for Mystic Yeti holders: a connected wallet without one can't play.
4. **Your Yeti matters**: the step lists **this week's 5 traits of the week** right on the tour card, and opens the
   page on trait perks, traits of the week (2x XP) and the 35 lifetime roles kept on Sui mainnet with the NFT.
5. **Try the Cup**: a free practice run under the weekly LOFI Cup's rules (no perks, no streak lives, no quests). Like
   every run here it's **recorded on Sui and Walrus** (as a demo run, with the same game-over links); it just doesn't
   count for the Cup's board or prize.
6. **See the Ranks**: the Cruise and Cup weekly boards (★ marks a trait of the week) and the all-time board on Sui.
7. **See the prize**: this week's LOFI prize and who's winning it. Until the prize pool gets its first sponsor deposit
   it shows 0 LOFI and paid Cup entry is closed; the free practice run works either way.

**Fair play in the Cup:** every Cup run is replayed, then checked for how the rocket moves. A run that moves like a
program (top speed, dead stops) is marked **IN REVIEW** on the Cup board, and the week is paid only after the Cup
admin looks at it ([how it works](#the-cups-bot-check-flagged-runs-are-reviewed-before-payout)). You can run the same check on any run yourself: `node
scripts/verify-run.mjs <blob id>` prints a `bot check:` line next to the replay result.

**Where the traits of the week show up:** on the tour card (step 4), on the home screen under the pilot (★ This week,
2x XP, or ★ your trait · trait of the week when your Yeti has one), as a ★ tag on the weekly Ranks, and in How to play.

The tour works on phones too: drag to steer, tap a card to pick a boost.

With a Sui wallet on **testnet** you also get the full loop: ranked runs, saving runs on Sui with their record on
Walrus, and your own Mystic Yetis (read from mainnet, same address) as pilots. Without the `?judge` link, the home screen
has **No wallet? Play as guest** under PLAY and a **Tour** button at the bottom.

## How to play (2 minutes)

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

## Your Mystic Yeti is the core: trait perks, trait of the week, lifetime rank

Space Surf is built around the Mystic Yeti NFT. A Yeti isn't just a picture on the rocket: its traits change how it
flies, and it earns a rank that belongs to the NFT itself.

**Trait perks (Cruise only).** Every Yeti gets one perk from its **Fur** and a smaller one from its **Head Gear**, read
from the NFT's on-chain attributes (`public/js/perks.js`). Each is a smaller version of a boost card, never extra speed:

| Fur | Perk | Head Gear | Perk |
|---|---|---|---|
| White, Blue, Ice, Water | **Frost Hull**: start every run with a shield | Hats (Cowboy, Bucket hats, Toboggan, Plushie, Spinner, MCGA, Mushrooms) | **Stash**: start 20 Stardust towards an extra life |
| BAYC Gold, Orange, Beige | **Gold Rush**: Stardust pulled in from further | Crown, Halo, Viking Helmet, Arrow Head, Satellite Dish, Storm Cloud, Fishbowl | **Horn Hunter**: the first Golden Horn comes sooner |
| Gray, Circuit Board, Cosmic Outline | **Nimble**: steers 7% faster | Headphones, Headband, Bandanas, Masks | **Fast Learner**: +10% boost XP |
| Pink, Fuscia, Light Purple | **Daredevil**: near misses count from 15% further | | |
| Super Saiyan 4, RGB, Tie Dye | **Supercharged**: power-ups last 15% longer | | |
| Emerald, Cave Painting | **Lucky Charm**: power-ups turn up 15% more often | | |

The 54 one-of-ones get Frost Hull and Fast Learner. A trait missing from the table still gets a perk, always the same one.

**5 traits of the week, every Monday for the whole season.** Every Monday at 00:00 UTC, 5 traits become the traits of
the week, automatically: no one has to set them. Yetis with **any** of the 5 earn **2x boost XP** in Cruise all week (so
more boost cards), and their runs carry a ★ on the weekly Ranks. The schedule is fixed in `public/js/perks.js`
(`traitsOfWeek`): it walks every Fur, every Head Gear and the one-of-ones in a set shuffled order, 5 a week, so all 43
come round every ~9 weeks and each comes up about 3 times in the season. `GET /api/config` gives this week's 5.

#### Season schedule: December 2026 to June 2027

**December 2026**

| Week of (Monday) | The 5 traits of the week (2x boost XP in Cruise) |
|---|---|
| 28 Dec | Gray Yin And Yang Bandana · Pink Fur · Crown · Blue Fur · Cowboy Hat |

**January 2027**

| Week of (Monday) | The 5 traits of the week (2x boost XP in Cruise) |
|---|---|
| 4 Jan | Blue Headband (SUI OG) · Cosmic Outline Fur · Mushrooms · White Fur · Cave Painting Fur |
| 11 Jan | Headphones · Circuit Board Fur · Spinner Hat · One-of-one Yetis · Emerald Fur |
| 18 Jan | Fishbowl · Gray Fur · Make Crypto Great Again Hat · Obito Mask · Tie Dye Fur |
| 25 Jan | Storm Cloud · Beige Fur · Russian Toboggan · Hanya Mask · RGB Fur |

**February 2027**

| Week of (Monday) | The 5 traits of the week (2x boost XP in Cruise) |
|---|---|
| 1 Feb | Satallite Dish · Orange Fur · Lofi Plushie Hat · MF Doom Mask · Super Saiyan 4 Fur |
| 8 Feb | Arrow Head · BAYC Gold Fur · Cheetah Bucket Hat · Tie Dye Bandana · Light Purple Fur |
| 15 Feb | Viking Helmet · Water Fur · Snakeskin Bucket Hat · Red Yin And Yang Bandana · Fuscia Fur |
| 22 Feb | Halo · Ice Fur · Lofi Bucket Hat · Gray Yin And Yang Bandana · Pink Fur |

**March 2027**

| Week of (Monday) | The 5 traits of the week (2x boost XP in Cruise) |
|---|---|
| 1 Mar | Crown · Blue Fur · Cowboy Hat · Blue Headband (SUI OG) · Cosmic Outline Fur |
| 8 Mar | Mushrooms · White Fur · Cave Painting Fur · Headphones · Circuit Board Fur |
| 15 Mar | Spinner Hat · One-of-one Yetis · Emerald Fur · Fishbowl · Gray Fur |
| 22 Mar | Make Crypto Great Again Hat · Obito Mask · Tie Dye Fur · Storm Cloud · Beige Fur |
| 29 Mar | Russian Toboggan · Hanya Mask · RGB Fur · Satallite Dish · Orange Fur |

**April 2027**

| Week of (Monday) | The 5 traits of the week (2x boost XP in Cruise) |
|---|---|
| 5 Apr | Lofi Plushie Hat · MF Doom Mask · Super Saiyan 4 Fur · Arrow Head · BAYC Gold Fur |
| 12 Apr | Cheetah Bucket Hat · Tie Dye Bandana · Light Purple Fur · Viking Helmet · Water Fur |
| 19 Apr | Snakeskin Bucket Hat · Red Yin And Yang Bandana · Fuscia Fur · Halo · Ice Fur |
| 26 Apr | Lofi Bucket Hat · Gray Yin And Yang Bandana · Pink Fur · Crown · Blue Fur |

**May 2027**

| Week of (Monday) | The 5 traits of the week (2x boost XP in Cruise) |
|---|---|
| 3 May | Cowboy Hat · Blue Headband (SUI OG) · Cosmic Outline Fur · Mushrooms · White Fur |
| 10 May | Cave Painting Fur · Headphones · Circuit Board Fur · Spinner Hat · One-of-one Yetis |
| 17 May | Emerald Fur · Fishbowl · Gray Fur · Make Crypto Great Again Hat · Obito Mask |
| 24 May | Tie Dye Fur · Storm Cloud · Beige Fur · Russian Toboggan · Hanya Mask |
| 31 May | RGB Fur · Satallite Dish · Orange Fur · Lofi Plushie Hat · MF Doom Mask |

**June 2027**

| Week of (Monday) | The 5 traits of the week (2x boost XP in Cruise) |
|---|---|
| 7 Jun | Super Saiyan 4 Fur · Arrow Head · BAYC Gold Fur · Cheetah Bucket Hat · Tie Dye Bandana |
| 14 Jun | Light Purple Fur · Viking Helmet · Water Fur · Snakeskin Bucket Hat · Red Yin And Yang Bandana |
| 21 Jun | Fuscia Fur · Halo · Ice Fur · Lofi Bucket Hat · Gray Yin And Yang Bandana |
| 28 Jun | Pink Fur · Crown · Blue Fur · Cowboy Hat · Blue Headband (SUI OG) |

(Generated from the game's own code, `Perks.traitsOfWeek`, so this is exactly what the game and the referee use.)

**Fair play.** The **Cup has no perks and no 2x XP**: every Yeti flies the LOFI prize race exactly the same. In Cruise
the server decides a run's perks from the Yeti's traits as it reads them from Sui mainnet, and seals them in the signed
run id (rules version 3), so the replay referee flies the run with exactly those perks. A page can't give itself a perk,
and `verify-run.mjs` replays perk runs too.

**35 lifetime roles, tied to the NFT.** Every Yeti climbs through 35 roles, from **Stowaway** and **Asteroid Chaser**
to **Galactic Legend** and **Mystic Yeti God**. A Yeti moves up by earning rank points in ranked runs (Cruise or Cup),
and points come from everything it does, not just distance:

| Earns rank points | Points |
|---|---|
| Distance flown | 1 per 10 m |
| Near misses | 5 each |
| Stardust | 1 per 5 |
| Golden Horns | 20 each |
| Boost cards picked | 10 each |
| Long runs (500 m or more) | 20 each |
| **Days flown** (showing up counts) | 50 each |
| Best run | 1 per 10 m |

The 35 roles, and the rank points each one needs:

| # | Role | Rank points | # | Role | Rank points |
|---|---|---|---|---|---|
| 1 | **Stowaway** | 0 | 19 | **Radar Ace** | 9,950 |
| 2 | **Space Cadet** | 150 | 20 | **Void Walker** | 13,000 |
| 3 | **Launch Rookie** | 190 | 21 | **Star Surfer** | 16,500 |
| 4 | **Stardust Collector** | 250 | 22 | **Belt Breaker** | 21,000 |
| 5 | **Asteroid Chaser** | 310 | 23 | **Galactic Drifter** | 27,000 |
| 6 | **Rock Dodger** | 400 | 24 | **Deep Space Diver** | 34,500 |
| 7 | **Speed Booster** | 520 | 25 | **Milky Way Cruiser** | 44,000 |
| 8 | **Comet Rider** | 660 | 26 | **Warp Master** | 56,000 |
| 9 | **Near-Miss Ninja** | 840 | 27 | **Supernova** | 72,000 |
| 10 | **Warp Jumper** | 1,100 | 28 | **Pulsar** | 92,000 |
| 11 | **Magnet Master** | 1,400 | 29 | **Quasar** | 120,000 |
| 12 | **Nebula Runner** | 1,750 | 30 | **Black Hole Rider** | 150,000 |
| 13 | **Meteor Chaser** | 2,250 | 31 | **Cosmic Titan** | 195,000 |
| 14 | **Shield Bearer** | 2,900 | 32 | **Frost Legend** | 245,000 |
| 15 | **Horn Hunter** | 3,700 | 33 | **Yeti Commander** | 315,000 |
| 16 | **Nova Blaster** | 4,750 | 34 | **Galactic Legend** | 405,000 |
| 17 | **Orbit Breaker** | 6,100 | 35 | **Mystic Yeti God** | 520,000 |
| 18 | **Slow-Mo Sage** | 7,800 |  | |  |

One good 2 km run is about 650 points (Speed Booster); Mystic Yeti God takes 520,000.

The record is kept under the Yeti NFT's **object id**, not the holder's address, both on the server and in the
`yeti_rank` contract on **Sui mainnet** (`move-rank/`). The contract stores the Yeti's stats and works out the points
and rank itself, with the same formula as `public/js/perks.js` (a test checks they match). So **when a Yeti is sold, its
rank and all its stats go with it** to the new holder. Only the referee's address can record (numbers can only go up; a
rank-up is sent at once, everything else in a daily batch), and anyone can read `rank_of`, `points_of` and `stats_of`
by the Yeti's object id. The pilot picker shows each Yeti's rank and perks, and the game-over card shows its lifetime
record and the points to the next rank.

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
   The run id also keeps the **rules version** the run was flown by (3: Yeti trait perks and the trait of the week;
   2: short zones and boost cards; 1: runs from before them), so every run, old or new, is replayed under its own
   rules. With rules 3 it also holds the Yeti's perks and the 2x XP flag, worked out by the server.
4. **The replay.** The server rebuilds the world from the seed and flies the path through it. A run is refused if the
   rocket ever moves faster than it can fly, if the path keeps going after the replay has crashed (the path doesn't fit
   this world: invented, or from another run), or if it lasts longer than the time since the run started. The distance,
   near misses, Stardust, power-ups and lives on the Ranks, the Cup board and the ticket are the replay's, never the
   game's own numbers.

What a replay can't tell apart: a very good player from a bot. It does stop invented scores, edited results, sped-up
runs and runs replayed from elsewhere. For the Cup, where LOFI is at stake, there's a **bot check** on top (below).

### The Cup's bot check: flagged runs are reviewed before payout
A run can be perfectly legal and still be flown by a program that knows the run's seed. So every Cup run also gets
`server/botcheck.mjs`, which looks at **how the rocket moves from one 1/60 s step to the next**:

| | Moves at the rocket's top speed | Stops dead from full speed |
|---|---|---|
| Keyboard and mouse (game.js) | never: their limits are 56% and 80% of it | never: they slow down gradually |
| Touch (game.js) | on long swipes: at most 79% of moves in our tests | never 4 in a run: it eases to a stop |
| A program writing the path (the test autopilot) | 95% to 99% of moves | 6 to 30 times a minute |

The numbers come from every run in the testnet run log, and from hundreds of runs flown through copies of the game's
own keyboard, mouse and touch code at 12 to 120 frames a second, with slow frames and fast fingers (`test/hands.mjs`).
A Cup run is **flagged** when 90% or more of its moves are at top speed, or when it stops dead 4 or more times a minute.

A flag doesn't refuse the run: it stays on the Cup board with an **IN REVIEW** tag. But a week with a flagged run in its
top 10 **can't be paid** until the Cup admin reviews it on `/prize.html`: what the check found, and a chart of how the
rocket moved (a person's lines curve in and out of moves; a program's jump and hold flat). The admin **clears** it (a
person) or **disqualifies** it (the pilot leaves that week's board, their later runs that week don't count, and the next
pilots move up; their run fees stay in the prize). Each decision is signed by the wallet that holds the pool's
`PrizeAdmin` key (`POST /api/prize/review`, a free personal-message signature), and the server checks that key's owner on
mainnet. `node scripts/verify-run.mjs <blob id>` shows the same check for any run.

What it can't catch: a bot that copies the game's own steering code. It's a tripwire for the simple case, with a person
making the call, not proof.

### 2. Every ranked run on Sui (the run log) and on Walrus, replayable by anyone
Every ranked run, Cruise and Cup, is recorded on Sui by the server, with no wallet step for the player. Cruise and
demo runs go to the run log on Sui testnet; Cup runs, which decide who wins LOFI, go to the Cup's own copy of the
same contract on **Sui mainnet**, which isn't reset ([what's permanent](#whats-permanent-and-what-isnt)):

1. Once the replay referee accepts a run, the server queues it, and the game-over card shows **Recording on Sui**.
2. In the background (after the response, so the card never waits) the server stores the run's **full record on
   Walrus**: the result, the pilot and the Yeti flown (its number and the NFT's Sui object id), **the seed and the
   rocket's whole path**, all signed by the referee.
3. It then sends a signed record of the run (player, the Yeti flown, e.g. `Mystic Yeti #3437`, mode, week, distance,
   near misses, points, time, seed, a SHA-256
   of the path and the Walrus blob id) to the **run log contract** (`move-log/`, `run_log::record`), up to 10 runs per
   transaction. The contract checks the referee's ed25519 signature and that each run is recorded only once, keeps
   counts, and emits a `RunRecorded` event per run. Gas is paid by the referee's own Sui address (the same key; on
   mainnet for Cup runs, about 0.0026 SUI each).
4. The card then links **Recorded on Sui ↗** (the transaction) and **replay file on Walrus ↗**.

**Judges and guests too.** A run without a wallet (a guest, a judge on the tour, Cup practice, a test flight) gets a
seed from the server as well (`POST /api/run/demo`), is replayed the same way, and is recorded in the run log as a
**demo** run (mode 2, player `0x0` when no wallet is connected): not on the Ranks or in the Cup, but on Sui and Walrus,
so anyone can watch a run land on-chain without a wallet. The server pays for these, so they are capped per visitor
and per day (`DEMO_RUNS_PER_IP`, default 30; `DEMO_RUNS_PER_DAY`, default 300).

Anyone can check a run without trusting the server: `node scripts/verify-run.mjs <blob id>` downloads the record,
checks the signature and the path's hash, and replays the run through the game's own rules. For a Cup run,
`node scripts/verify-run.mjs <run id>` does the same with the copy the server keeps for over a year (Walrus testnet
keeps files for about 50 days); the file is signed by the referee, and its seed and path hash are in the run's
record on mainnet, so the server can't hand back a different run.

**Security audit:** the contracts and the referee were reviewed line by line on 28 December 2026. Three medium issues were found and fixed, nothing critical, and two low ones were fixed in a follow-up; findings, fixes and open items are in [SECURITY-AUDIT.md](SECURITY-AUDIT.md).

**What you still trust: the referee's key.** The contract checks a run's ticket, not the run itself: Move can't
replay a 3D game. It accepts a ticket only if the referee's ed25519 key signed it, so a modified browser can't post
a score, but whoever holds that key (`REFEREE_SEED`, kept only in the server's environment) could sign a made-up one.
What limits that:

- **Every ranked run is public and checkable.** Its full record (seed and path) is on Walrus and its blob id is in the
  ticket on Sui, so a signed run that doesn't replay to its own numbers is visible to anyone running `verify-run.mjs`.
- **The key can be replaced.** The Arcade's `AdminCap` holder can rotate the referee key and pause submissions
  (`set_referee`, `set_paused`); the run log has its own `set_referee` and the Yeti role contract `set_recorder`, for the same reason.
- **No one can spend with it.** The referee key signs tickets and pays gas. It can't move the LOFI prize pool: only
  the pool's own admin wallet pays winners.
- **Numbers only go up.** The Yeti role contract refuses any record lower than the one it holds, so a bad key could add
  points but never wipe a Yeti's history.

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
**A second run, with boost cards (rules v2).** A judge-tour test flight on Mystic Yeti #2973, 25 December 2026:
1,683 m, with the Magnetic Hull and Guardian Angel cards picked during the run.

| | |
|---|---|
| Recorded on Sui (testnet) | [transaction `HZoTKTdv…ZMQf`](https://suiscan.xyz/testnet/tx/HZoTKTdvj9cwADPS91x5gfJV65ethigVHJ2UTRz4ZMQf) |
| Replay file on Walrus (testnet) | [blob `AGwoePca…W36g`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/AGwoePcaFfc_U9TdAqqY5IpdW1zYv9UMMDY_QI5W36g) |

```sh
$ node scripts/verify-run.mjs AGwoePcaFfc_U9TdAqqY5IpdW1zYv9UMMDY_QI5W36g
signed by the referee 210fbbde05a68a60…: yes
path matches its hash: yes
replay: 1683 m, 0 near misses, 67.7 s
record: 1683 m, 0 near misses (Guest, Mystic Yeti #2973 (test flight), demo run, rules v2, boosts: magnet, guardian)
VERIFIED: the replay gives exactly the recorded run
```
The card picks are part of the recorded path, so the replay takes the same cards at the same moments.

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
  these under **Past weeks · on Walrus**, so past standings can still be read after testnet resets the chain, for as
  long as Walrus testnet keeps them (50 epochs, about 50 days: [not permanent](#whats-permanent-and-what-isnt)). The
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

## Architecture

How a run travels, in four steps:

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

<details>
<summary>The same, with every part of the code (for developers)</summary>

```mermaid
flowchart TB
    subgraph Client["Browser: desktop or phone"]
        UI["UI and judges' tour<br/>ui.js"]
        Sim["Gameplay rules + boost cards<br/>sim.js, deterministic 1/60 s steps"]
        Render["3D view and steering<br/>game.js + three.js"]
        Wallet["Sui wallet<br/>Wallet Standard"]
    end
    subgraph Vercel["Server on Vercel: server/core.mjs"]
        Session["Run sessions<br/>random seed, rules version"]
        Referee["Replay referee<br/>the same sim.js in Node"]
        Bot["Bot check, Cup runs<br/>botcheck.mjs"]
        Queue["Run log queue<br/>signed with the referee key"]
        Redis[("Upstash Redis")]
    end
    subgraph Testnet["Sui testnet + Walrus testnet: Cruise and demo runs, every replay file (not permanent)"]
        Walrus[("Walrus<br/>signed record: seed + full path")]
        RunLog[("run_log contract<br/>every Cruise and demo run")]
        Arcade[("arcade contract<br/>Ranks, pilots, quests, badges")]
    end
    subgraph Mainnet["Sui mainnet: holders, Yeti roles and the Cup"]
        Yetis[("Mystic Yeti NFTs<br/>LOFI balances")]
        Roles[("yeti_rank contract<br/>35 lifetime roles per Yeti")]
        Prize[("prize contract<br/>weekly LOFI Cup pool")]
        CupLog[("run_log contract, the Cup's copy<br/>every Cup run, permanent")]
    end
    Anyone(["Anyone: scripts/verify-run.mjs<br/>downloads and replays any run"])
    Admin(["Cup admin: prize.html<br/>reviews flagged runs, pays the week"])

    UI --> Sim --> Render
    UI -- "1 get a seed" --> Session
    UI -- "2 send the path" --> Referee
    Session --- Redis
    Referee -- "accepted" --> Queue
    Queue -- "3 store record" --> Walrus
    Queue -- "4 record + blob id" --> RunLog
    Queue -- "4 Cup runs" --> CupLog
    Wallet -- "5 submit_run<br/>signed ticket" --> Arcade
    Session -- "holds this Yeti?<br/>Cup fee paid?" --> Mainnet
    Wallet -- "buy_run in LOFI" --> Prize
    Queue -- "Yeti stats<br/>role-ups at once, rest daily" --> Roles
    Referee -- "Cup runs" --> Bot
    Bot -- "flagged: payout held<br/>until reviewed" --> Admin
    Admin -- "pay_week" --> Prize
    Walrus --> Anyone
```

</details>

### Which contract is on which network, and why

Each contract is on the network listed. `run_log` is published twice, as two separate packages: one on testnet for
Cruise and demo runs, one on mainnet for Cup runs.

| Contract | Network | Why there |
|---|---|---|
| `arcade` (Ranks, pilot records, quests, badges) | **Sui testnet** | Every ranked run is saved by the player's own wallet. On testnet that's free, so anyone can play and save runs without paying gas. |
| `run_log` (every Cruise and demo run, with its Walrus blob id) | **Sui testnet** | One transaction per run, paid by the referee. Testnet SUI and Walrus testnet storage are free, so recording every free run costs nothing. |
| `run_log`, the Cup's copy (every Cup run) | **Sui mainnet** | These records decide who wins LOFI, so they sit next to the prize pool on a network that isn't reset. Cup runs are paid, so the referee's gas (about 0.0026 SUI a run) is small next to the entry fee. |
| `yeti_rank` (35 lifetime roles) | **Sui mainnet** | The roles belong to the Yeti NFT, and the NFTs live on mainnet. Mainnet is permanent (testnet is reset from time to time), so a Yeti keeps its role for life and it goes with the Yeti when it's sold. |
| `prize` (LOFI Cup pool) | **Sui mainnet** | The Cup is paid in real LOFI and pays real LOFI, which only exists on mainnet. |

The game reads the Mystic Yeti NFTs and LOFI balances from mainnet too. A Sui address is the same on both networks, so
one wallet works for everything.

### What's permanent and what isn't

The testnet leaderboard and the replay records are **demo records for this stage of the game, not permanent
production records**. Sui testnet is reset now and then (every object on it goes, the Arcade and run log included), and
Walrus testnet keeps a file only for the epochs it was paid for (an epoch is a day there) and can be wiped too.

| Record | Where | How long it lasts |
|---|---|---|
| Cruise Ranks, pilot records, quests, badges (`arcade`) | Sui testnet | Until the next testnet reset. The server keeps its own copy of the Ranks and quests in its database, so play goes on; the on-chain copy starts again after a reset. |
| Cruise and demo runs' records (`run_log`) | Sui testnet | Until the next testnet reset |
| **Cup runs' records** (`run_log`, the Cup's own copy) | **Sui mainnet** | Permanent: player, week, replayed points, seed and path hash, signed by the referee and checked by the contract |
| Every run's replay file | Walrus testnet | 50 epochs, about 50 days (`WALRUS_RUN_EPOCHS`), or less if Walrus testnet is wiped |
| Cup runs' replay files, a second copy | The server's database (`GET /api/run/file?run=<id>`) | Over a year; the same referee-signed file, checked against the path hash on mainnet by `scripts/verify-run.mjs <run id>` |
| Weekly Ranks snapshots | Walrus testnet | 50 epochs, about 50 days (`WALRUS_SNAPSHOT_EPOCHS`) |
| Cup weekly boards, bot reviews, used payments | The server's database (Upstash Redis) | Kept with no expiry; flagged Cup runs' paths 90 days |
| Cup run fees, deposits and payouts (`RunBought`, `Deposited`, `WeekPaid` events) | **Sui mainnet** | Permanent |
| Yeti roles (`yeti_rank`) | **Sui mainnet** | Permanent, under the NFT itself |

So everything that decides or moves money is on mainnet: each Cup run's record (who flew, for which week, the
replayed points), every LOFI movement, including who each week's prize went to (`WeekPaid` lists every winner and
amount), and each Yeti's role. A testnet reset can't change or erase who won a Cup week: `scripts/cup-board.mjs`
rebuilds any week's board from the mainnet records alone and checks it against the winners the server would pay.
The Cup's run log is the same `run_log` contract as on testnet, published again on mainnet; the server sends Cup runs
there (gas from the referee's mainnet address) and everything else to testnet. It is switched on by
`CUP_LOG_PACKAGE` and `CUP_LOG_OBJECT` (published on 30 December 2026, [run log
`0xe2762365…7914bb`](https://suiscan.xyz/mainnet/object/0xe2762365e90be44e92b14acdd6dda8a5897222b586cdde90c50fa2c92e7914bb); without them Cup runs go to the testnet log),
and `/api/config` shows which (`cupLog`). Cruise and demo records stay on
testnet: making those permanent would cost SUI and WAL for every free run
([Moving to mainnet later](#moving-to-mainnet-later)).

### If one network is down

The game reads from both networks, and each part fails on its own, without showing anything inconsistent:

| What's down | What happens |
|---|---|
| Sui **mainnet** (Yetis, LOFI, roles, Cup) | The server can't check who holds which Yeti, so ranked runs don't start ("Can't check holdings right now") rather than trusting the browser. Guest and demo runs still work. Role updates and Cup run records wait in their queues and are sent once mainnet is back; the game keeps showing its own copy of each Yeti's record in the meantime. Cup review decisions wait too: the server checks the admin key on mainnet. |
| Sui **testnet** (Arcade, run log for Cruise and demo runs) | Runs are still replayed and checked. Run-log records wait in the queue and are retried (up to 8 times, then kept aside for a look by hand); a player's "save on Sui" transaction fails in their wallet and can be sent again. |
| **Walrus** testnet | The replay file's blob id is worked out on the server first, so the run is still logged on Sui with the right id; the upload stays on its own queue and is retried until the file is stored. Until then, the run's Walrus link doesn't open yet. |
| **Redis** | Runs can't start: sessions and queues live there. A run that ends during the outage gets a clear "try again" (503): the game keeps it on the device and sends it again by itself, and the server counts a run sent twice only once. |

Each of these is a live check at [`/api/health`](https://space-surf.vercel.app/api/health), and each was rehearsed in
`test/ops.test.mjs` (the service goes down, then comes back). [OPERATIONS.md](OPERATIONS.md) says what to do for each.

### A run, step by step

```mermaid
sequenceDiagram
    autonumber
    actor P as Player
    participant G as Game (browser)
    participant S as Server (referee)
    participant W as Walrus
    participant L as Sui run log
    participant A as Sui arcade
    P->>G: Fly now or PLAY
    G->>S: POST /api/run/start (wallet) or /api/run/demo (no wallet)
    S-->>G: signed run id with a random seed
    Note over G: The world comes from the seed.<br/>The rocket's position is recorded every 1/60 s,<br/>and boost card picks are written into the path.
    G->>S: POST /api/run/finish with the path
    S->>S: replay the path through sim.js
    opt Cup run
        S->>S: bot check (server/botcheck.mjs)
        Note over S: Moves like a program? The run still counts,<br/>marked IN REVIEW, and the week is paid only after<br/>the Cup admin clears or disqualifies it.
    end
    S-->>G: the replay's result (never the game's own numbers)
    S->>W: referee-signed record: seed, path, result
    W-->>S: blob id
    S->>L: run_log::record (signed, with the blob id)
    G-->>P: Recorded on Sui and replay file on Walrus links
    opt Ranked run with a wallet
        G->>S: POST /api/run/seal
        S-->>G: ticket signed by the referee
        G->>A: submit_run(ticket, signature) from the player's wallet
        A->>A: checks signature, sender, Arcade, replays and ranges
    end
```

| What | Where |
|---|---|
| The contract | `move/sources/arcade.move` (runs, tickets, Ranks, badges, admin), `move/sources/badges.move` (generated) |
| The prize contract (mainnet) | `move-prize/sources/prize.move` (pool, `buy_run`, `pay_week`); `public/prize.html` publishes it, sponsors it and pays winners |
| The run log contract | `move-log/sources/run_log.move` (every ranked and demo run, recorded by the server; published on testnet for Cruise and demo runs and on mainnet for Cup runs), tests in `move-log/tests/`; `server/runlog.mjs` signs and sends the records |
| Contract tests | `move/tests/arcade_tests.move` (a full session, plus forged, replayed, wrong-Arcade and stolen tickets refused), `move/tests/fixtures.move` (tickets signed by the real server code, generated) |
| Game, quests, UI | `public/js/` (`sim.js`: the gameplay rules, shared with the replay referee; `game.js`: drawing and steering; `boosts.js`: the boost card screen; `quests.js`, `ui.js`) |
| Yeti perks, trait of the week, ranks | `public/js/perks.js` (shared by the game and the server); `move-rank/sources/yeti_rank.move` (lifetime ranks on mainnet, tests in `move-rank/tests/`); `server/rank.mjs` sends rank updates; `scripts/deploy-rank.mjs` publishes it |
| Verify any run | `scripts/verify-run.mjs <blob id>`: downloads the record from Walrus, checks the signature and path hash, replays it, and runs the bot check (`<run id>` for a Cup run's copy kept by the server) |
| Cup bot check and review | `server/botcheck.mjs` (how the rocket moves step to step); `POST /api/prize/review` and `GET /api/prize/trace` in `server/core.mjs`; the review panel in `public/prize.html`; tests in `test/botcheck.test.mjs` and `test/prize.test.mjs`, with `test/hands.mjs` flying runs on copies of the game's keyboard, mouse and touch steering |
| Sui wallets (connect, sign, transactions, reads) | `public/js/wallet.js`, with `public/vendor/sui.js` built from the official SDK (`src/sui-browser.mjs`) |
| Referee API, tickets, Walrus | `server/core.mjs`, `server/ticket.mjs` (BCS ticket), `server/sui.mjs` (sign-in check), `server/walrus.mjs`, `server/board.mjs` (reads the Ranks from Sui) |
| Storage | `server/store.mjs` (Upstash Redis with compare-and-swap) |

**Why a database as well?** Redis holds sign-in challenges, run sessions (the referee must see a run start before it
signs its end), runs waiting to be saved, and streak lives, which are spent during play. Scores, quests, badges and
ranks are on Sui, and every saved run's details are on Walrus: on the test networks for now, so they are demo records
that last about 50 days, not permanent ones ([what's permanent and what isn't](#whats-permanent-and-what-isnt)).

## Quality and testing
- **On every push:** GitHub Actions runs the JavaScript tests, the tests of all four Move packages and both browser
  tests below in Chrome ([Tests workflow](https://github.com/Ultraviolet01/Space-surf/actions/workflows/tests.yml)).
- **Contract:** `sui move test` in `move/`: a full session and every refusal, using tickets signed by the server's own
  code (`move/tests/fixtures.move`, regenerated by `npm run gen` and checked by `npm test`).
- **Yeti ranks:** `sui move test` in `move-rank/`: the points formula and the 35 role names, ranks follow the Yeti, numbers never go down, only the recorder writes.
- **JavaScript:** `npm test` (72 tests): API, the replay referee (honest, edited and invented paths, Cruise and Cup), boost cards and
  rerolls, sign-in with real Sui signatures, tickets (BCS round trip), Walrus client, storage, Vercel entry, quests and
  badges, the Cup's bot check (runs flown on copies of the game's keyboard, mouse and touch code are never flagged; the
  autopilot always is) and its review (only the admin key's wallet decides; flagged winners hold the payout).
  The tests fly fixed worlds (`test/seeds.mjs` stands in for the server's random seeds), so they give the same
  result on every machine and every run.
- **Failure drills:** `test/ops.test.mjs` takes each outside service down and brings it back: Walrus (runs still
  count and are recorded; files are stored later under the same ids), Sui for the run log (records set aside after 8
  tries, then sent once with `/api/ops/retry`), the database (a clear 503, and the run the game sends again counts
  once, also when the database dies half-way), 40 runs landing on one board at once, slow and failing database
  calls, a wrong network, wrong object or empty gas wallet (the health check fails loudly), and two server instances
  checking the database at once (each reads back its own probe). `test/prize.test.mjs` checks that Cup runs go to the
  Cup's mainnet log and Cruise runs to testnet, and that a Cup run's kept file matches its mainnet path hash.
- **Live:** [`/api/health`](https://space-surf.vercel.app/api/health), run every 6 hours by the
  [Live health workflow](https://github.com/Ultraviolet01/Space-surf/actions/workflows/health.yml);
  `node scripts/ops.mjs walrus-drill` (a real upload and read-back on Walrus testnet through a publisher outage) and
  `node scripts/prize-check.mjs --admin <address>` (the real mainnet pool, and a simulation of the admin's payout).
  See [OPERATIONS.md](OPERATIONS.md).
- **Browser:** `npm run test:browser` plays the real game in Chromium with a stand-in Sui wallet registered through the
  Wallet Standard (signing with a real key) and a stand-in Walrus publisher: connect, fly, store on Walrus, auto-save
  (checks the exact `set_name` + `submit_run` transaction), Ranks, a run kept on the device through a dropped
  connection and sent again once it's back (counted once), quests, disconnect.
- **No wallet:** `node test/judge-look.mjs` (with `CHROME=`) walks the `?judge` tour: a guest run with a showcase Yeti, a
  free Cup practice run, on desktop and a phone. `node test/judge-video.mjs` records a 30-second video of it (kept out of the repo).

## Roadmap
- Permanent records for every run: Cup runs are on mainnet already; Cruise and demo runs, and the replay files on
  Walrus mainnet, would cost SUI and WAL for every free run.
- A stronger Cup bot defence, for bots that copy the game's own steering: reveal the world in chunks as the run goes,
  so no one can plan against the whole world in advance.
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

**The Cup's run log (Sui mainnet).** The same package, published again on mainnet for Cup runs only, so the records
that decide the LOFI prize are on a network that isn't reset. The referee's mainnet address publishes it and pays for
each Cup record (it already pays for Yeti roles there):
```sh
cd move-log && sui move build --dump-bytecode-as-base64 -e mainnet > ../runlog-mainnet-pkg.json && cd ..
SUI_NETWORK=mainnet OWNER=0x<admin address> node scripts/deploy-runlog.mjs runlog-mainnet-pkg.json
```
It ends with two dry runs on the new log (a referee-signed Cup record goes through; one signed for another log is
refused) and prints `CUP_LOG_PACKAGE` and `CUP_LOG_OBJECT`: set them on Vercel and redeploy. A publish on mainnet
costs about 1.06 SUI (December 2026: a fixed 1.0301 SUI computation charge, plus storage), so the address needs more
than that; the script checks first and says how much to send. Each Cup record then costs about 0.0026 SUI.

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

## Two modes: Cruise and the Cup

The game has **two modes**, picked above PLAY on the home screen, each with its own **weekly board** (Ranks tabs:
Cruise, Cup, All time). In code and the API they are `free` and `prize`. Boost cards and short zones are in both.

- **Space Surf is for Mystic Yeti holders.** A holder flies one of their own Yetis, and only those runs are ranked (the
  server refuses a run session for any pilot that isn't a Yeti the wallet holds). If a connected wallet holds no Mystic
  Yeti, PLAY is faded and off in both modes. Before a wallet is connected, **Lofi** (the Lofi Yeti, drawn in the
  collection's style: white fur, headphones, Lofi hoodie) rides the rocket, so everyone sees what the game looks like,
  and the guest run and `?judge` tour still work, unranked.
- **Cruise** (free): quests, badges, the streak and banked streak lives. Cruise runs go on the Cruise weekly board
  and the all-time Ranks (and can be saved on Sui testnet). No LOFI prize.
- **Cup** (paid entry, **Mystic Yeti holders only**): a Cup run is flown by one of the wallet's own Yetis (the server
  checks the pilot is a Yeti the wallet holds, before it looks at the payment). Each run costs the pool's run fee in
  LOFI (`buy_run`, on mainnet, from the player's wallet); the server checks the payment's `RunBought` event before the
  run can take off (one run per payment, `/api/run/start` with `mode: "prize"`). Cup runs are plain (no banked lives,
  no quests, no on-chain save) and go only on the Cup weekly board. Every Cup run also gets the
  [bot check](#the-cups-bot-check-flagged-runs-are-reviewed-before-payout): a run that moves like a program is marked IN REVIEW and its prize waits for the Cup admin.

## Weekly LOFI prize pool

A separate contract on **Sui mainnet** (`move-prize/`, module `prize`) holds the prize, in LOFI
(`0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI`). The game and its Ranks stay on testnet;
winners are paid to the same address on mainnet.

| | |
|---|---|
| Package | `0x2d28129a3fd0758c8479132a0817b14d0e3f008004629eeb3c70e0dc28e5e38d` |
| Pool | `0xaeb516b1f79af13336ea72cb9d40dbed40a9e095f5716b4e00587e0cfe62197c` |
| Run fee | 50 LOFI |
| Status | published; the Cup opens once the pool's first sponsor deposit lands |

- **Weeks** run Monday 00:00 UTC to Monday 00:00 UTC (the same numbering as the weekly quests). The server keeps a weekly
  board of each pilot's best validated run (`week/<n>` in the store).
- **The prize**: each week, a part of the sponsor balance plus **every run fee paid that week**, shared by the top 10
  of the Cup board: 30 · 20 · 12 · 8 · 6 · 6 · 5 · 5 · 4 · 4%. The sponsor part is `PRIZE_OPEN_WEEKLY` (a fixed amount
  of LOFI per week, capped by the pool), or else `PRIZE_OPEN_SHARE` percent of the sponsor balance (default 10). Anyone
  can sponsor (deposit) from `/prize.html`. Run fees can never be withdrawn: they only go to that week's winners.
- **Payout**: once a week has ended, the admin opens `/prize.html`, connects the wallet holding the pool's
  `PrizeAdmin`, reviews any run the bot check flagged (above), checks the winners and signs `pay_week`. A week can be paid once, only after it ends, to at most 10
  winners, each of whom must have bought a Prize run that week (the contract checks). The server never holds a key that
  can move the LOFI.
- **Bot check before payout**: a week with a bot-flagged run in its top 10 shows **TO REVIEW** on `/prize.html`, and
  its Pay button stays off until the admin's wallet clears or disqualifies each one (decisions are kept under
  `cupreview/<week>`; a flagged run's path is kept 90 days under `cupcheck/<run>` for the review chart). The current
  week is listed too, so flagged runs can be reviewed as they come in. See [the bot check](#the-cups-bot-check-flagged-runs-are-reviewed-before-payout).
- **In the game**: the **Prize** panel shows this week's prize, the run fee, the live top 10 with what each would win
  and the countdown. A run waiting for review carries an **IN REVIEW** tag there and on the Cup board.

Setting it up (once): open `/prize.html` with no pool configured and press **Publish the contract & create the pool**.
Your wallet (on mainnet, with a little SUI for gas) publishes `move-prize` (the bytecode in `public/prize-bytecode.json`,
built with `sui move build --dump-bytecode-as-base64` in `move-prize/`) and creates the pool; you get the `PrizeAdmin`
and the `UpgradeCap`. Put the two ids it shows into `PRIZE_PACKAGE` and `PRIZE_POOL` and redeploy, then set a run fee
(Admin on `/prize.html`) to open the Cup. Contract tests:
`cd move-prize && sui move test`.
