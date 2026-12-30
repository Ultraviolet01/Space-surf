# Space Surf, in plain words

**Space Surf is a game where you fly a rocket through space and dodge rocks for as long as you can.**
Every run you fly is checked for cheating and saved on a public blockchain (Sui), so scores can be trusted.

▶ **Play:** https://space-surf.vercel.app
▶ **Watch:** [3-minute demo video](https://www.youtube.com/watch?v=nBag4Rc6hZk)

---

## The game at a glance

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
    Saved --> Cup["🏆 Cup: top 10 share<br/>the weekly LOFI prize"]
    Saved --> Rank["🎖️ Your Yeti climbs 35 roles<br/>Stowaway to Mystic Yeti God, kept with the NFT"]
```

---

## How to play

1. Open the game, connect your Sui wallet and pick one of your Mystic Yetis. Press **PLAY**.
2. Move the mouse (or drag your finger on a phone) to steer the rocket.
3. Dodge the rocks. The game gets faster the longer you survive.
4. When the rocket crashes, the run ends and you see your score.

**Scoring**
- Every metre you fly = **1 point**.
- Flying very close to a rock without hitting it = **50 bonus points**.

**Things that help you**
- **Stardust** (gold sparkles): collect 100 to get an extra life.
- **Power-ups**: speed boosts, a magnet, slow motion and more.
- **Boost cards**: as you fly, a bar fills up. When it's full, the game pauses and you pick 1 of 3 cards,
  like a shield or an extra life. Don't like the cards? You can swap them once for free.
- **Zones**: every minute or two you fly into a new part of space, each with its own kinds of danger.

---

## Two ways to play

| | **Cruise** | **Cup** |
|---|---|---|
| Cost | Free | A small entry fee in LOFI tokens |
| What you get | A spot on the weekly leaderboard, quests, badges and daily streaks | A chance to win the weekly LOFI prize |
| Who wins | Bragging rights | The top 10 players of the week share the prize |

**Fair play in the Cup.** Every Cup run is replayed by the game's server, then checked for how the rocket moves.
People steer smoothly; a program that writes the run for itself tends to jump to full speed and stop dead. A run that
looks like that is marked **IN REVIEW** on the Cup board, and the week's prize is paid only after the Cup's organiser
has looked at it: they either clear it or remove it from that week's board.

The game is made for **Mystic Yeti** owners (an NFT collection): your own Yeti rides the rocket.

---

## Your Yeti matters

- **Perks from its traits.** Your Yeti's fur and head gear each give it a small edge in Cruise. For example, a White or
  Ice Yeti starts every run with a shield, and a Yeti with headphones earns boost cards a bit faster.
  The Cup has no perks, so the prize race is fair for every Yeti.
- **Traits of the week.** Every Monday 5 traits are picked automatically. Yetis that have any of them earn **double boost XP** all week. The full schedule for December 2026 to June 2027 is in the [README](TECHNICAL.md#season-schedule-december-2026-to-june-2027).
- **A role for life: 35 roles.** Your Yeti starts as a **Stowaway** and climbs through roles like **Asteroid Chaser**,
  **Speed Booster**, **Near-Miss Ninja**, **Warp Jumper**, **Horn Hunter**, **Black Hole Rider** and **Galactic Legend**,
  all the way to **Mystic Yeti God**. It moves up by earning points for everything it does: distance, close calls,
  Stardust, Golden Horns, boost cards, and every day you fly. The role is saved on Sui under the Yeti itself, so if you
  sell your Yeti, its role goes with it. A high-role Yeti is worth more.

---

## Why you can trust the scores

In most web games, a clever player could fake their score. Space Surf stops that:

```mermaid
flowchart LR
    A["🚀 You fly a run"] --> B["📝 The game writes down<br/>every move you make"]
    B --> C["🧑‍⚖️ A referee replays<br/>your moves to check them"]
    C --> D["⛓️ The checked run is saved<br/>on Sui and Walrus"]
    D --> E["🏆 Leaderboard<br/>and prizes"]
```

1. **You fly.** Your Mystic Yeti rides the rocket through five zones, joined by warp gates. The game
   writes down every move your rocket makes, and every boost card you pick.
2. **The referee checks it.** Our server plays your exact moves again in the same world. If the moves don't
   work (for example, the rocket moves impossibly fast, or the score was edited), the run is thrown out.
3. **It's saved.** The checked run is recorded on **Sui** (a public blockchain, like a shared notebook) and the
   full replay is stored on **Walrus** (public file storage). Right now the game uses the free test versions of both,
   so these are not permanent: a replay file is kept for about 50 days, and the test blockchain is wiped now and then.
   Your **Yeti's role** is different: it's saved on the real Sui network (mainnet), where it stays for good.
4. **Anyone can double-check.** After a run, the game shows links to its record. Anyone can download it and
   replay it themselves.

**If your connection drops at the end of a run.** The game keeps the run on your device and sends it again by
itself (when the connection is back, or the next time you open the game, for up to 2 hours). A run sent twice is
counted once.

So the leaderboard only shows runs that really happened.

---

## Words you might see

| Word | What it means |
|---|---|
| **Sui** | A public blockchain: a record book that everyone can read and nobody can secretly change |
| **Walrus** | Public storage for files, built for Sui. It keeps each run's full replay |
| **Wallet** | An app that holds your digital items and proves who you are. You only need one for the leaderboard |
| **Mystic Yeti** | An NFT collection. Owning one lets you fly it in the game |
| **Trait** | A feature of your Yeti, like its fur colour or its hat. Traits give your Yeti perks |
| **LOFI** | The token used for the Cup's entry fee and prizes |
| **Referee** | The part of our server that replays every run to make sure it's real |

---

Want the technical details (contracts, code, how to run it yourself)? See the [README](README.md) and the [technical details](TECHNICAL.md).
