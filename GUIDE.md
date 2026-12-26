# Space Surf, in plain words

**Space Surf is a game where you fly a rocket through space and dodge rocks for as long as you can.**
Every run you fly is checked for cheating and saved on a public blockchain (Sui), so scores can be trusted.

▶ **Play:** https://space-surf.vercel.app (no wallet needed to try it)
▶ **Watch:** [3-minute demo video](https://www.youtube.com/watch?v=nBag4Rc6hZk)

---

## How to play

1. Open the game. A short tour pops up: tap **Fly now**.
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

The game is made for **Mystic Yeti** owners (an NFT collection): your own Yeti rides the rocket.
Anyone can still try it for free as a guest.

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

1. **You fly.** The game writes down every move your rocket makes.
2. **The referee checks it.** Our server plays your exact moves again in the same world. If the moves don't
   work (for example, the rocket moves impossibly fast, or the score was edited), the run is thrown out.
3. **It's saved forever.** The checked run is recorded on **Sui** (a public blockchain, like a shared
   notebook nobody can erase) and the full replay is stored on **Walrus** (public file storage).
4. **Anyone can double-check.** After a run, the game shows links to its record. Anyone can download it and
   replay it themselves.

So the leaderboard only shows runs that really happened.

---

## Words you might see

| Word | What it means |
|---|---|
| **Sui** | A public blockchain: a record book that everyone can read and nobody can secretly change |
| **Walrus** | Public storage for files, built for Sui. It keeps each run's full replay |
| **Wallet** | An app that holds your digital items and proves who you are. You only need one for the leaderboard |
| **Mystic Yeti** | An NFT collection. Owning one lets you fly it in the game |
| **LOFI** | The token used for the Cup's entry fee and prizes |
| **Referee** | The part of our server that replays every run to make sure it's real |

---

Want the technical details (contracts, code, how to run it yourself)? See the full [README](README.md).
