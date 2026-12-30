// The whole backend, independent of where it runs: handle(Request) -> Response.
// api/index.mjs runs it as a Vercel Function, server/dev.mjs runs it locally.
import crypto from "node:crypto";
import { verifySuiSignIn, normalizeAddress, suiClient } from "./sui.mjs";
import { readChainBoard } from "./board.mjs";
import { refereeFromSeed, signTicket } from "./ticket.mjs";
import { signRecord, suiRecorder } from "./runlog.mjs";
import { rankChain, STATS } from "./rank.mjs";
import { walrus as makeWalrus, DEFAULT_AGGREGATOR, DEFAULT_PUBLISHER } from "./walrus.mjs";
import Traits from "../public/js/traits.js";
import Sim from "../public/js/sim.js";
import Perks from "../public/js/perks.js";
import Showcase from "../public/js/showcase.js";
import zlib from "node:zlib";
import Quests from "../public/js/quests.js";
import { mutate } from "./store.mjs";
const DAY_S = 86_400;
import { lofi as makeLofi, YETI_IMAGE } from "./lofi.mjs";
import { prizePool as makePrize, splitPrize, formatUnits, LOFI_COIN, LOFI_DECIMALS } from "./prize.mjs";
import { botCheck, trace as pathTrace } from "./botcheck.mjs";
import { check, chainCheck, worst, ago, QUEUE, CRON } from "./health.mjs";

// The game's own distance maths (the same file the browser runs), so the server and the game always agree
const maxMeters = (seconds) => Traits.maxPossibleMeters(seconds) + 5;
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const DAY = 86_400_000;
const TOKEN_TTL = 30 * DAY;         // a sign-in lasts 30 days, then the wallet signs a new one (free)
const RUN_TTL = 2 * 3_600_000;       // a run token is good for 2 hours
const CLOCK_SLACK = 3000;
const MAX_PATH = 2_000_000;           // base64 characters of a run's recorded path (gzip'd: hours of flying)
const BOARD_SIZE = 50;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// Without a Yeti the run is flown by the plain rocket
const PILOTS = ["rocket"];
// Mystic Yeti pilots: "yeti" + the NFT's number. Only a wallet that holds that Yeti on Sui mainnet can fly it.
const YETI_RE = /^yeti([1-9][0-9]{0,4})$/;

// newSeed: each run's world. Random in the game; tests pass a fixed sequence, so their runs are the same every time.
export function createApp({ store, secret, now = Date.now, env = process.env, walrus = null, sui = undefined, lofi = undefined, prize = undefined, fetchImpl = (...a) => fetch(...a), replay = Sim.replay, recorder = undefined, yetiRanks = undefined, mainnet = undefined, cupRecorder = undefined,
  newSeed = () => crypto.randomBytes(16).toString("hex"), defer = (p) => { p.catch((e) => console.error("background", e.message)); } }) {
  if (!secret) throw new Error("SESSION_SECRET is required");
  // Sui settings: the network players sign in on, and the arcade contract that keeps the on-chain Ranks
  const NETWORK = env.SUI_NETWORK || "testnet";
  const SUI_RPC = env.SUI_RPC || "";
  const PACKAGE = env.SUI_PACKAGE || "";
  const ARCADE = env.SUI_ARCADE || "";
  const EXPLORER = env.SUI_EXPLORER || "https://suiscan.xyz/" + NETWORK;
  const referee = env.REFEREE_SEED ? refereeFromSeed(env.REFEREE_SEED) : null;
  const ON_CHAIN = !!(referee && PACKAGE && ARCADE);
  // Walrus keeps the full record of every validated run; its blob id goes into the ticket and on-chain
  const store_ = walrus || makeWalrus({ publisher: env.WALRUS_PUBLISHER || DEFAULT_PUBLISHER[NETWORK], aggregator: env.WALRUS_AGGREGATOR || DEFAULT_AGGREGATOR[NETWORK],
    epochs: Number(env.WALRUS_EPOCHS || 5), token: env.WALRUS_PUBLISHER_TOKEN || "" });
  // The run log (move-log/): every ranked run, Cruise and Cup, recorded on Sui by the server, gas paid by the referee's
  // own Sui address. Off until RUNLOG_PACKAGE and RUNLOG_OBJECT are set.
  const LOG = { package: env.RUNLOG_PACKAGE || "", object: env.RUNLOG_OBJECT || "" };
  const LOG_ON = !!(referee && LOG.package && LOG.object);
  // The Cup's run log: the same contract published again on Sui mainnet, for Cup runs only. The records that decide who
  // wins LOFI (paid on mainnet) then stay on a network that isn't reset; Cruise and demo runs stay on the testnet log.
  // Off until CUP_LOG_PACKAGE and CUP_LOG_OBJECT are set (and the run log is on): Cup runs then go to the testnet log.
  const CUP_LOG = { package: env.CUP_LOG_PACKAGE || "", object: env.CUP_LOG_OBJECT || "" };
  const CUP_ON = LOG_ON && !!(CUP_LOG.package && CUP_LOG.object);
  const MAIN_EXPLORER = env.SUI_MAINNET_EXPLORER || "https://suiscan.xyz/mainnet";
  // Where a run is recorded: { kind: "cup" | "run", network, object }
  const logTarget = (full) => (CUP_ON && full && full.mode === "prize" ? { kind: "cup", network: "mainnet", object: CUP_LOG.object } : { kind: "run", network: NETWORK, object: LOG.object });
  const explorerOf = (net) => (net === NETWORK ? EXPLORER : net === "mainnet" ? MAIN_EXPLORER : "https://suiscan.xyz/" + net);
  // Cup runs keep their replay file here as well (Walrus testnet keeps files for about 50 days): GET /api/run/file
  const keepsFile = (full) => !!full && full.mode === "prize";
  const FILE_DAYS = 400;
  const RUN_EPOCHS = Number(env.WALRUS_RUN_EPOCHS || 50);   // how long Walrus keeps each run's record (testnet epochs are a day)
  // A Sui client is only needed to check zkLogin sign-ins; made on first use
  let clientP = sui === undefined ? null : Promise.resolve(sui);
  const getClient = () => (clientP ||= suiClient(NETWORK, SUI_RPC));
  let recorderP = recorder === undefined ? null : Promise.resolve(recorder);
  const getRecorder = () => (!LOG_ON ? Promise.resolve(null) : (recorderP ||= suiClient(NETWORK, SUI_RPC).then((c) =>
    (c ? suiRecorder({ client: c, seedHex: env.REFEREE_SEED, packageId: LOG.package, logId: LOG.object }) : null))));
  let cupRecP = cupRecorder === undefined ? null : Promise.resolve(cupRecorder);
  const getCupRecorder = () => (!CUP_ON ? Promise.resolve(null) : (cupRecP ||= getMainnet().then((c) =>
    (c ? suiRecorder({ client: c, seedHex: env.REFEREE_SEED, packageId: CUP_LOG.package, logId: CUP_LOG.object }) : null))));
  // Lofi the Yeti holdings (Mystic Yetis and LOFI) are read from Sui mainnet, whatever network the game runs on
  let lofiP = lofi === undefined ? null : Promise.resolve(lofi);
  // mainnet client for zkLogin review signatures (tests that pass their own `sui` get that instead: no network)
  let mainP = mainnet !== undefined ? Promise.resolve(mainnet) : sui === undefined ? null : Promise.resolve(sui);
  const getMainnet = () => (mainP ||= suiClient("mainnet", env.SUI_MAINNET_RPC || ""));
  const getLofi = () => (lofiP ||= suiClient("mainnet", env.SUI_MAINNET_RPC || "").then((c) => (c ? makeLofi({ client: c }) : null)));
  // The weekly LOFI prize pool, a separate contract on Sui mainnet (move-prize/). Off until PRIZE_PACKAGE and PRIZE_POOL are set.
  const PRIZE = { package: env.PRIZE_PACKAGE || "", pool: env.PRIZE_POOL || "", coin: env.PRIZE_COIN || LOFI_COIN,
    decimals: Number(env.PRIZE_DECIMALS || LOFI_DECIMALS), symbol: env.PRIZE_SYMBOL || "LOFI",
    // How much of the sponsor balance each week's open prize is: a fixed amount (whole coins), or else a share of the balance
    weekly: env.PRIZE_OPEN_WEEKLY || "", share: Number(env.PRIZE_OPEN_SHARE || 10) };
  let prizeP = prize === undefined ? null : Promise.resolve(prize);
  const getPrize = () => (!(PRIZE.package && PRIZE.pool) ? Promise.resolve(null)
    : (prizeP ||= suiClient("mainnet", env.SUI_MAINNET_RPC || "").then((c) => (c ? makePrize({ client: c, poolId: PRIZE.pool, packageId: PRIZE.package }) : null))));
  // Lifetime Yeti ranks (move-rank/), on Sui mainnet, keyed by each Yeti NFT's object id, so a rank goes with the Yeti
  // when it's sold. The referee's address records them (it needs a little mainnet SUI). Off until RANK_PACKAGE and RANK_OBJECT are set.
  const RANK = { package: env.RANK_PACKAGE || "", object: env.RANK_OBJECT || "" };
  const RANK_ON = !!(referee && RANK.package && RANK.object && env.REFEREE_SEED);
  let rankP = yetiRanks === undefined ? null : Promise.resolve(yetiRanks);
  const getRank = () => (!RANK_ON ? Promise.resolve(null) : (rankP ||= suiClient("mainnet", env.SUI_MAINNET_RPC || "").then((c) =>
    (c ? rankChain({ client: c, seedHex: env.REFEREE_SEED, packageId: RANK.package, ranksId: RANK.object }) : null))));
  async function holdingsOf(id, opts) {
    const l = await getLofi();
    if (!l) throw new HttpError(503, "Can't check Lofi the Yeti holdings right now");
    try { return await l.holdings(id, opts); }
    catch (e) { console.error("lofi", e.message); throw new HttpError(503, "Can't reach Sui mainnet to check your Yetis. Try again."); }
  }

  // ---- tokens: signed, so any server instance can check them without a database ----
  const sign = (payload) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return body + "." + crypto.createHmac("sha256", secret).update(body).digest("base64url");
  };
  const open = (token, kind) => {
    if (typeof token !== "string" || !token.includes(".")) return null;
    const [body, sig] = token.split(".");
    const good = crypto.createHmac("sha256", secret).update(body).digest();
    const got = Buffer.from(sig || "", "base64url");
    if (got.length !== good.length || !crypto.timingSafeEqual(got, good)) return null;
    try {
      const p = JSON.parse(Buffer.from(body, "base64url").toString());
      return p && p.k === kind && p.exp > now() ? p : null;
    } catch { return null; }
  };
  const bearer = (req) => (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const who = (req) => { const p = open(bearer(req), "pilot"); return p ? p.id : null; };
  const needPilot = (req) => { const id = who(req); if (!id) throw new HttpError(401, "Connect your Sui wallet first"); return id; };
  const body = async (req) => { try { return await req.json(); } catch { throw new HttpError(400, "Send JSON"); } };

  const pilotKey = (id) => "pilot/" + id;
  // Keys that only matter for a while get an expiry, so the database doesn't grow with every run forever
  const expire = (key, seconds) => (store.expire ? store.expire(key, seconds).catch((e) => console.error("expire", e.message)) : null);
  // "This run was already submitted": needed only while its run token is still valid
  // A claim starts "working" and turns "kept" just before the first write that can't be repeated (quests, Yeti totals).
  // A try that died before that (the database or the server instance gone mid-way) leaves a "working" claim: after
  // CLAIM_LEASE the run can be taken again, so the game's next send counts it. Returns the claim, or null if it's taken.
  const CLAIM_LEASE = 60_000;
  const claimRun = async (runKey) => {
    const me = { s: "working", at: now(), by: crypto.randomUUID() };
    if (await store.create(runKey, me)) { await expire(runKey, RUN_TTL / 1000 + 3600); return me; }
    const v = await mutate(store, runKey, (c) => (c && c.s === "working" && now() - c.at > CLAIM_LEASE ? me : undefined), null);
    if (v && v.by === me.by) return me;
    if (v && v.s === "working") throw new HttpError(503, "This run is still being saved. Try again in a minute.");
    return null;
  };
  const keepClaim = async (runKey, claim) => {
    const v = await mutate(store, runKey, (c) => (c && c.by === claim.by && c.s === "working" ? { ...c, s: "kept" } : undefined), null);
    if (!v || v.by !== claim.by) throw new HttpError(409, "This run was already submitted");
  };
  // Weekly Ranks, one per mode (weeks start Monday 00:00 UTC)
  const weekKey = (mode, w) => (mode === "prize" ? "wprize/" : "wfree/") + w;
  const WEEK_GRACE = 15 * 60_000;   // a run paid just before Monday 00:00 UTC still counts for the week it was paid in
  // A Cup start whose answer got lost can be asked for again, but only this soon after: later, the run's world (its seed)
  // is known, so handing it out again would let a player practise the same world and enter only their best try
  const AGAIN_MS = 30_000;
  // A week's Cup board is final once its last run can't land any more: the grace for late payments, plus a run's lifetime
  const cupFinalAt = (w) => ((w + 1) * 7 - 3) * DAY + WEEK_GRACE + RUN_TTL;
  const clean = (s) => (typeof s === "string" ? s.trim() : "");

  // ---- accounts: Sui wallet sign-in, then a pilot name ----
  // 1. The game asks for a challenge for its wallet address. 2. The wallet signs that exact text (signPersonalMessage: nothing is
  // broadcast and it costs nothing). 3. The server checks the signature belongs to that address on this chain.
  // The pilot id is the wallet address itself, so the server's records and the on-chain Ranks line up.
  const CHALLENGE_TTL = 5 * 60_000;
  const challengeText = (address, token) => "Sign in to Space Surf\n\nWallet: " + address + "\nNetwork: sui:" + NETWORK +
    "\n\nThis only proves you own this wallet. It sends nothing and costs nothing.\n\nCode: " + token;
  async function challenge(req) {
    const address = normalizeAddress(clean(new URL(req.url).searchParams.get("address")));
    if (!address) throw new HttpError(400, "That isn't a Sui address");
    const token = sign({ k: "chal", a: address, n: crypto.randomBytes(9).toString("base64url"), exp: now() + CHALLENGE_TTL });
    return { message: challengeText(address, token), token, network: NETWORK };
  }
  async function signIn(req) {
    const { token, signature } = await body(req);
    const c = open(token, "chal");
    if (!c) throw new HttpError(401, "The sign-in request expired. Try again.");
    const message = challengeText(c.a, token);
    let good = await verifySuiSignIn({ message, signature, address: c.a });
    if (!good) good = await verifySuiSignIn({ message, signature, address: c.a, client: await getClient() });   // zkLogin accounts
    if (!good) throw new HttpError(401, "The wallet signature didn't match this address. Try again.");
    const used = "chal/" + crypto.createHash("sha256").update(token).digest("hex").slice(0, 32);
    if (!(await store.create(used, 1))) throw new HttpError(409, "That sign-in was already used. Try again.");
    const id = c.a;
    const rec = (await store.read(pilotKey(id))).value;
    return { token: sign({ k: "pilot", id, exp: now() + TOKEN_TTL }), address: id, name: rec?.name || null, best: rec?.best || 0 };
  }
  async function setName(req) {
    const id = needPilot(req);
    const { name } = await body(req);
    const n = clean(name);
    if (!NAME_RE.test(n)) throw new HttpError(400, "Pilot names are 3 to 16 letters, numbers or underscores, starting with a letter");
    const key = "uname/" + n.toLowerCase();
    if (!(await store.create(key, id)) && (await store.read(key)).value !== id) throw new HttpError(409, "That pilot name is taken");
    const rec = await mutate(store, pilotKey(id), (r) => ({ ...r, name: n }), { best: 0 });
    return { name: n, best: rec.best, token: sign({ k: "pilot", id, exp: now() + TOKEN_TTL }) };
  }
  const questKey = (id) => "quest/" + id;
  const blankQuest = () => ({ quest: null, badges: null, streak: null, log: null, lives: 0, pin: null });
  // The signed-in pilot's saved quests, badges, streak and banked streak lives
  async function getQuests(req) {
    const id = needPilot(req);
    return { rec: (await store.read(questKey(id))).value || blankQuest() };
  }
  async function pinBadge(req) {
    const id = needPilot(req);
    const { badge } = await body(req);
    const rec = await mutate(store, questKey(id), (v) => {
      if (badge != null && (typeof badge !== "string" || Quests.tierIndex(badge, v.badges && v.badges[badge]) < 0)) throw new HttpError(400, "You haven't earned that badge yet");
      return { ...v, pin: badge ?? null };
    }, blankQuest());
    return { pin: rec.pin };
  }
  const config = async () => ({ prize: PRIZE.package && PRIZE.pool ? prizeConf() : null, network: NETWORK, rpc: SUI_RPC || null, package: PACKAGE || null, arcade: ARCADE || null, explorer: EXPLORER,
    walrus: store_.enabled, walrusAggregator: store_.url("x") ? store_.url("x").slice(0, -2) : null, onChain: ON_CHAIN,
    runLog: LOG_ON ? { package: LOG.package, object: LOG.object } : null, traitOfWeek: weeklyTrait(),
    cupLog: CUP_ON ? { network: "mainnet", package: CUP_LOG.package, object: CUP_LOG.object, explorer: MAIN_EXPLORER } : null,
    yetiRanks: RANK_ON ? { network: "mainnet", package: RANK.package, object: RANK.object } : null, ranks: Perks.RANKS });
  const weeklyTrait = () => {
    const week = Quests.weekNumber(now()), list = Perks.traitsOfWeek(week);
    // the first one stays in type/value/label for older pages
    return { week, type: list[0].type, value: list[0].value, label: Perks.label(list[0]), endsAt: Quests.nextWeekAt(now()),
      traits: list.map((t) => ({ type: t.type, value: t.value, label: Perks.label(t) })) };
  };

  // ---- runs (same calls the game has always made: start, fly, finish) ----
  async function startRun(req) {
    const id = needPilot(req);
    if (!(await store.read(pilotKey(id))).value?.name) throw new HttpError(403, "Pick a pilot name first");
    const { pilot, mode, payment, rules } = await body(req);
    let p = "rocket", yeti = null;
    const y = typeof pilot === "string" && pilot.match(YETI_RE);
    // The Ranks and the Cup are for Mystic Yeti holders: a ranked run (Cruise or Cup) is flown by one of the wallet's
    // own Yetis (checked below, before any payment, so nobody is turned away after paying). Anyone can fly Cruise with
    // Lofi, the built-in Yeti, but those runs stay off the Ranks (the game doesn't ask for a run session for them).
    if (!y) throw new HttpError(403, mode === "prize" ? "The Cup is for Mystic Yeti holders: pick one of your Yetis to enter"
      : "The Ranks are for Mystic Yeti holders: fly one of your Yetis to get ranked");
    if (y) {
      // Checked fresh at every take-off, so a Yeti that was sold can't be flown by its old holder
      const h = await holdingsOf(id, { fresh: true });
      yeti = h.yetis.find((x) => x.number === Number(y[1]));
      if (!yeti) throw new HttpError(403, "Only the holder of Mystic Yeti #" + y[1] + " can fly it");
      p = pilot;
      await mutate(store, pilotKey(id), (v) => ({ ...v, lofi: h.tier }), { best: 0 });
    }
    // Prize mode: every run is paid for on Sui mainnet first (prize::buy_run). One payment = one run.
    let prize = null;
    if (mode === "prize") prize = await prizeRunFor(id, payment);
    const again = (rid, week) => { const t = open(rid, "run") || {}; return { runId: rid, mode: "prize", week, again: true, seed: t.sd, bankLives: t.bk || 0, perks: [], xpMul: 1 }; };
    if (prize && prize.runId) return again(prize.runId, prize.week);
    // The replay referee: the run's world comes from this seed, and the game sends back the rocket's path, which the
    // server replays (POST /api/run/finish). A Cruise run starts with the pilot's banked streak lives; a Cup run with none.
    const seed = newSeed();
    const bank = prize ? 0 : Math.max(0, Math.floor(((await store.read(questKey(id))).value || {}).lives || 0));
    // The run id is a signed ticket (who, which pilot, when, which mode, the seed), so any server instance can check it later
    const rv = rulesOf(rules), edge = edgeOf(yeti && yeti.traits, rv, prize ? "prize" : "free");
    const runId = sign({ k: "run", id, p, yo: yeti && yeti.id ? String(yeti.id) : undefined, t0: now(), exp: now() + RUN_TTL, sd: seed, bk: bank, rv, ...edge, ...(prize ? { m: "prize", w: prize.week, pay: prize.key } : {}) });
    if (prize && !(await store.create("pay/" + prize.key, { id, week: prize.week, n: prize.n, runId, at: now() }))) {
      // claimed at the same moment by another request: that one's run is the run for this payment
      const a = await prizeRunFor(id, prize.digest);
      if (a.runId) return again(a.runId, a.week);
      throw new HttpError(409, "Another start used that payment at the same moment. Try again.");
    }
    return { runId, mode: prize ? "prize" : "free", seed, bankLives: bank, perks: edge.pk || [], xpMul: edge.xm || 1, ...(prize ? { week: prize.week } : {}) };
  }
  // Checks a Prize run payment: the transaction `digest` must hold a RunBought event from this pool, paid by this
  // pilot, this week. Each payment starts one run; asking again with the same payment (say the first start was lost)
  // gives back that same run until it has been flown.
  // A transaction can hold several Cup payments (several buy_run calls): each is its own run. The first is kept under
  // "pay/<digest>", the others under "pay/<digest>:<n>".
  const payPart = (digest, i) => (i ? digest + ":" + i : digest);
  async function prizeRunFor(id, digest) {
    const pz = await getPrize();
    if (!pz) throw new HttpError(404, "Prize mode isn't open yet");
    if (typeof digest !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,50}$/.test(digest)) throw new HttpError(400, "Pay for the run first");
    const known = (await store.read("pay/" + digest)).value;
    if (known && known.id !== id) throw new HttpError(409, "That payment belongs to another pilot");
    // How many payments the transaction holds, and for which week: known from its first claim, else read from Sui
    let week, count, fresh = false;
    if (known) { week = known.week; count = known.n || 1; }
    else {
      let pays;
      try { pays = pz.runPayments ? await pz.runPayments(digest, id) : [await pz.runPayment(digest, id)].filter(Boolean); }
      catch (e) { console.error("prize payment", e.message); throw new HttpError(503, "Couldn't check your payment on Sui mainnet. Try again in a moment: your payment is safe."); }
      if (!pays.length) throw new HttpError(402, "No Prize run payment from your wallet was found in that transaction");
      week = pays[0].week; count = pays.length; fresh = true;
    }
    // The first payment in it that hasn't started a run yet (or whose start, moments ago, lost its answer)
    let started = false, free = -1;
    for (let i = 0; i < count && free < 0; i++) {
      const seen = i === 0 ? known : (await store.read("pay/" + payPart(digest, i))).value;
      if (!seen) { free = i; break; }
      if (seen.done) continue;
      if (seen.runId && now() - (seen.at || 0) <= AGAIN_MS) return { runId: seen.runId, week: seen.week, digest };
      started = true;
    }
    if (free < 0) throw new HttpError(409, started ? "That payment's run has already started. Each Cup entry is one run."
      : "That payment's run was already flown. Each Prize run is paid separately.");
    if (fresh || free > 0) {
      const st = await readPrize(pz, Quests.weekNumber(now()), true).catch(() => null);
      if (st && (BigInt(st.runFee) <= 0n || BigInt(st.sponsor) <= 0n)) throw new HttpError(409, "The Cup opens once its prize pool is funded. Your payment is safe: it flies as soon as the Cup opens this week.");
    }
    const cur = Quests.weekNumber(now());
    const late = week === cur - 1 && now() - Quests.nextWeekAt(now() - 7 * DAY) < WEEK_GRACE;
    if (week !== cur && !late) throw new HttpError(409, "That payment was for an earlier week");
    return { week, digest, key: payPart(digest, free), n: count };   // startRun claims it, atomically, with the new run
  }
  async function flyRun(req) {
    needPilot(req);
    return {};   // the run time is checked against the ticket's start time, which can only be earlier than take-off
  }

  // The replay referee: the run is flown again here, from its seed and the rocket's recorded path, through the game's
  // own rules (public/js/sim.js). Distance, near misses, pickups and lives all come from this replay; what the game
  // reports is only compared with it. Returns { rp, path } or { reason }.
  // The game rules a run is flown by (sim.js): the page says which it runs, and the run's ticket keeps it, so a page
  // opened before an update (older rules) is still replayed under the rules it really flew by
  const rulesOf = (v) => (Number(v) === 3 ? 3 : Number(v) === 2 ? 2 : 1);
  // A Yeti's Cruise edge (js/perks.js): its trait perks, and double boost XP if it has this week's trait. Only for
  // pages on rules 3 (older pages don't know perks), and never in the Cup, where every Yeti flies the same.
  const edgeOf = (traits, rv, mode) => {
    if (rv < 3 || mode === "prize" || !traits) return {};
    const pk = Perks.perksOf(traits);
    const xm = Perks.weeklyMatch(traits, Perks.traitsOfWeek(Quests.weekNumber(now()))) ? 2 : 1;
    return { pk: pk.length ? pk : undefined, xm: xm === 2 ? 2 : undefined };
  };
  function replayPath(r, b) {
    if (!r.sd) return { reason: "This run started on an older version of the game. Refresh and fly again" };
    let path;
    try {
      if (typeof b.path !== "string" || b.path.length > MAX_PATH) throw new Error("size");
      path = Buffer.from(b.path, "base64");
      if (b.z) path = zlib.gunzipSync(path, { maxOutputLength: Sim.MAX_STEPS * 2 });
    } catch { return { reason: "The run's path is missing or unreadable" }; }
    const rp = replay(r.sd, r.bk || 0, new Uint8Array(path.buffer, path.byteOffset, path.length), r.rv || 1, { perks: r.pk, xpMul: r.xm });
    if (!rp.ok) return { reason: rp.reason };
    if (rp.durationMs > now() - r.t0 + CLOCK_SLACK) return { reason: "The run is longer than the time since it started" };
    if (rp.extraSteps > 1) return { reason: "The replay crashed before the run ended (step " + rp.steps + "): the run doesn't match its world" };
    return { rp, path };
  }
  // The pilot as the records show it: "Mystic Yeti #3437" for a holder's own Yeti (with the NFT's Sui object id), a test
  // flight's Yeti as such, else Lofi (the built-in Yeti)
  const yetiOf = (p, objectId, demo) => {
    const m = /^yeti(\d+)$/.exec(p || "");
    if (!m) return { ship: "Lofi", yeti: null };
    const yeti = { collection: "Mystic Yetis", number: Number(m[1]), objectId: objectId || null };
    return { ship: (demo && !objectId ? "Mystic Yeti #" + m[1] + " (test flight)" : "Mystic Yeti #" + m[1]), yeti };
  };
  const fullRecord = (runHex, { player, mode, week, name, ship, yo, points, rp, path, bk }) => {
    const gz = zlib.gzipSync(path).toString("base64");
    const who = yetiOf(ship, yo, mode === "demo");
    return { runId: runHex, player, mode, week, name, ship: who.ship, pilot: ship, yeti: who.yeti, meters: rp.meters, nearMisses: rp.nearMisses, points, durationMs: rp.durationMs, steps: rp.steps,
      stardust: rp.stardust, powerups: rp.powerups, horns: rp.horns, livesUsed: rp.livesUsed, bankLives: bk || 0, bankLivesUsed: rp.bankLivesUsed, seed: rp.seed,
      rules: rp.rules || 1, boosts: rp.boosts || [], perks: rp.perks || [], traitOfWeek: rp.xpMul === 2 || undefined,
      pathHash: crypto.createHash("sha256").update(path).digest("hex"), path: gz.length <= 900_000 ? gz : null, finishedMs: now() };
  };

  // ---- demo runs: guests, judges, the tour, Cup practice and test flights ----
  // Not ranked and not in the Cup, but flown from a server seed, replayed by the referee and recorded in the run log
  // (as demo runs), so anyone can see a run land on Sui and Walrus without a wallet. Capped per day, as the server pays.
  const DEMO_DAILY = Number(env.DEMO_RUNS_PER_DAY || 300), DEMO_PER_IP = Number(env.DEMO_RUNS_PER_IP || 30);
  async function startDemo(req) {
    if (!LOG_ON) return { runId: null, reason: "off" };
    const id = who(req);
    const b = await body(req).catch(() => ({}));
    const day = Quests.dayNumber(now());
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
    const ipKey = "demoip/" + day + "/" + crypto.createHash("sha256").update(secret + ip).digest("hex").slice(0, 20);
    const mine = await mutate(store, ipKey, (n) => n + 1, 0);
    if (mine === 1) await expire(ipKey, 2 * DAY_S);
    if (mine > DEMO_PER_IP) return { runId: null, reason: "limit" };
    const all = await mutate(store, "demoday/" + day, (n) => n + 1, 0);
    if (all === 1) await expire("demoday/" + day, 2 * DAY_S);
    if (all > DEMO_DAILY) return { runId: null, reason: "limit" };
    const seed = newSeed();
    const pilot = typeof b.pilot === "string" && /^[a-z0-9_-]{1,24}$/i.test(b.pilot) ? b.pilot : "lofi";
    const bank = Math.max(0, Math.min(9, Math.floor(Number(b.bankLives) || 0)));
    const mode = b.mode === "prize" ? "prize" : "free", rv = rulesOf(b.rules);
    // A test flight on a showcase Yeti gets that Yeti's real perks, so anyone can feel them without holding one
    const show = /^yeti(\d+)$/.exec(pilot) && Showcase.find((y) => "yeti" + y.number === pilot);
    const edge = edgeOf(show && show.traits, rv, mode);
    const runId = sign({ k: "demo", id: id || null, p: pilot, t0: now(), exp: now() + RUN_TTL, sd: seed, bk: bank, rv, ...edge, m: mode });
    return { runId, seed, bankLives: bank, demo: true, perks: edge.pk || [], xpMul: edge.xm || 1 };
  }
  async function finishDemo(b, r) {
    const runKey = "done/" + crypto.createHash("sha256").update(b.runId).digest("hex").slice(0, 32);
    const claim = await claimRun(runKey);
    if (!claim) throw new HttpError(409, "This run was already submitted");
    const flown = replayPath(r, b);
    await keepClaim(runKey, claim);
    if (flown.reason) return { status: "rejected", mode: "demo", reason: flown.reason, meters: 0 };
    const { rp, path } = flown;
    rp.seed = r.sd;
    const points = Traits.computeScore(rp.meters, rp.nearMisses);
    const name = r.id ? ((await store.read(pilotKey(r.id))).value?.name || "Guest") : "Guest";
    const onchain = await keepRun(fullRecord(runKey.slice(5), { player: r.id || "0x0", mode: "demo", week: Quests.weekNumber(now()), name, ship: r.p, points, rp, path, bk: r.bk }));
    return { status: "validated", mode: "demo", meters: rp.meters, points, nearMisses: rp.nearMisses, onchain };
  }

  async function finishRun(req) {
    const b0 = await body(req);
    const demo = open(b0 && b0.runId, "demo");
    if (demo) return finishDemo(b0, demo);
    const id = needPilot(req);
    const b = b0;
    const { runId } = b;
    const r = open(runId, "run");
    if (!r) throw new HttpError(404, "Run session not found or expired");
    if (r.id !== id) throw new HttpError(403, "This run belongs to another pilot");
    const runKey = "done/" + crypto.createHash("sha256").update(runId).digest("hex").slice(0, 32);
    // The game sends a run again when its first answer was lost (a dropped connection, the server busy): the same
    // run with the same path gets the same answer, once counted. Anything else for a run already in is refused.
    const sent = crypto.createHash("sha256").update(String(b.path || "") + "|" + String(b.z || "")).digest("hex").slice(0, 32);
    const prev = (await store.read("result/" + runKey.slice(5))).value;
    if (prev && prev.id === id && prev.sent === sent) return { ...prev.out, resent: true };
    const claim = await claimRun(runKey);
    if (!claim) throw new HttpError(409, "This run was already submitted");
    const out = await settleRun(id, r, b, runKey, claim);
    await store.put("result/" + runKey.slice(5), { id, sent, out }).then(() => expire("result/" + runKey.slice(5), RUN_TTL / 1000 + 3600))
      .catch((e) => console.error("result", e.message));
    return out;
  }
  // A claimed run: replayed, then kept (everything before keepClaim can be done again safely)
  async function settleRun(id, r, b, runKey, claim) {
    const reject = (reason) => ({ status: "rejected", reason, meters: 0 });
    const flown = replayPath(r, b);
    if (flown.reason) { await keepClaim(runKey, claim); return reject(flown.reason); }   // refused for good: never taken again
    const { rp, path } = flown;
    const meters = rp.meters, durationMs = rp.durationMs;
    if (Number.isInteger(b.meters) && b.meters !== meters) console.warn("replay", id.slice(0, 10), "game said", b.meters, "m, replay", meters, "m");
    // Quests, badges, the streak and streak lives are kept per pilot account, so they follow the player to any device
    const run = { meters, durationMs, stardust: rp.stardust, powerups: rp.powerups, horns: rp.horns, nearMisses: rp.nearMisses, livesUsed: rp.livesUsed,
      bankLivesUsed: rp.bankLivesUsed };
    // Points: 1 per metre + 50 per near miss (the game's own rule, from traits.js)
    const points = Traits.computeScore(meters, run.nearMisses);
    const runHex = runKey.slice(5);
    // The run's full record: kept for Walrus (with its seed and path, so anyone can replay it) and the on-chain run log
    const name = (await store.read(pilotKey(id))).value?.name || "Pilot";
    rp.seed = r.sd;
    const onchain = await keepRun(fullRecord(runHex, { player: id, mode: r.m === "prize" ? "prize" : "free", week: r.m === "prize" ? r.w : Quests.weekNumber(now()),
      name, ship: r.p, yo: r.yo, points, rp, path, bk: r.bk }));
    await keepClaim(runKey, claim);
    const yetiLife = r.yo ? await bumpYeti(r.yo, rp).catch((e) => { console.error("yeti rank", e.message); return null; }) : null;
    if (r.m === "prize") {
      // Cup runs get a bot check: a flagged run still counts, but its prize waits for the Cup admin's review
      const bot = botCheck(r.sd, r.bk || 0, new Uint8Array(path.buffer, path.byteOffset, path.length), r.rv || 1, { perks: r.pk, xpMul: r.xm });
      if (bot.flags.length) {
        // kept for the reviewer (the run log drops its copy of the path once the run's file is on Walrus)
        await store.put("cupcheck/" + runHex, { run: runHex, player: id, name, week: r.w, meters, points, durationMs, seed: r.sd, bk: r.bk || 0, rules: r.rv || 1,
          path: zlib.gzipSync(path).toString("base64"), check: bot, at: now() });
        await expire("cupcheck/" + runHex, 90 * DAY_S);
      }
      return { ...(await finishPrizeRun(id, r, runKey, run, points, bot)), onchain, yetiLife };
    }
    let earned = null;
    const qrec = await mutate(store, questKey(id), (v) => {
      const spent = Math.min(v.lives || 0, run.bankLivesUsed);
      const out = Quests.progressRun({ ...v, lives: (v.lives || 0) - spent }, Quests.runStats(run), now());
      earned = out.result;
      return { ...out.rec, pin: v.pin || null };
    }, blankQuest());

    const rec = await mutate(store, pilotKey(id), (v) => (points > (v.best || 0) ? { ...v, best: points } : undefined), { best: 0 });
    const board = await mutate(store, "board", (b) => {
      const i = b.findIndex((e) => e.id === id);
      if (i >= 0 && b[i].points >= points) return undefined;   // not a new best: the board keeps the old entry
      if (i >= 0) b.splice(i, 1);
      b.push({ id, name, pilot: r.p, points, meters, at: now(), run: runKey.slice(5), blobId: "", lofi: rec.lofi || null });
      b.sort((a, c) => c.points - a.points || a.at - c.at);
      return b.slice(0, 100);
    }, []);
    const rank = board.findIndex((e) => e.id === id) + 1 || null;
    // Free mode's weekly Ranks
    await weekBoard("free", Quests.weekNumber(now()), { id, name, pilot: r.p, points, meters, lofi: rec.lofi || null, ...(r.xm === 2 ? { tw: true } : {}) });
    // Saving on-chain is a second step (POST /api/run/seal): it stores the run on Walrus and signs the ticket.
    // Keeping it out of this call means the game-over card never waits for Walrus.
    let chain = null;
    if (ON_CHAIN && meters > 0) {
      const day = Quests.dayNumber(now());
      await store.put("seal/" + runHex, {
        player: id, fields: {
          arcade: ARCADE, player: id, runId: runHex, meters, nearMisses: run.nearMisses, pilot: r.p, livesUsed: run.livesUsed,
          zone: Traits.zoneAt(meters).number, day, questStreak: Quests.currentStreak(qrec.streak, now()), days: qrec.days || [day],
          quests: (qrec.recent || []).map((e) => ({ id: e.q, family: e.f })),
        },
        record: { name, points, durationMs, stardust: run.stardust, powerups: run.powerups, horns: run.horns, finishedAt: new Date(now()).toISOString(),
          questsCompleted: (earned && earned.completed ? earned.completed.map((q) => q.id || q) : []) },
        sealed: null,
      });
      chain = { run: runHex };
    }
    return { status: "validated", meters, points, nearMisses: run.nearMisses, rank, best: rec.best, quests: { result: earned, rec: qrec }, chain, onchain, yetiLife };
  }

  // ---- every ranked run: its full record on Walrus, and a record in the run log on Sui ----
  // Keeps a validated run's full record and, with the run log on, queues it to be recorded on Sui after the response
  // (the game-over card never waits for Walrus or Sui). Returns what the game shows about it.
  async function keepRun(full) {
    if (!LOG_ON && !ON_CHAIN) return null;
    // create, not put: a run sent again never resets a record that's already queued or on Sui
    if (!(await store.create("log/" + full.runId, { full, blobId: null, digest: null, tries: 0 }))) return LOG_ON ? { run: full.runId, state: "queued" } : null;
    if (!LOG_ON) { await expire("log/" + full.runId, 7 * DAY_S); return null; }
    await mutate(store, "logq", (q) => [...q, full.runId].slice(-5000), []);
    defer(flushLog());
    return { run: full.runId, state: "queued" };
  }
  // A run's Walrus file, signed by the referee: the same fields always give the same bytes (and so the same blob id)
  function docBytes(fields) {
    const tg = logTarget(fields);
    const doc = { v: 2, game: "space-surf", network: NETWORK, arcade: ARCADE || null, runLog: tg.object || null, ...(tg.kind === "cup" ? { runLogNetwork: tg.network } : {}), ...fields,
      pathFormat: fields.path ? "gzip, then 2 signed bytes per 1/60 s step: the rocket's move along x and y in hundredths; the pair (-128, n) is a boost card action (0-2 pick, 3 skip, 4 reroll). Replay with public/js/sim.js under the record's rules version" : undefined,
      referee: referee.publicHex };
    const sig = crypto.sign(null, Buffer.from(JSON.stringify(doc)), referee.privateKey).toString("hex");
    return Buffer.from(JSON.stringify({ record: doc, sig }));
  }
  const runFields = (full) => ({ ...full, finishedAt: new Date(full.finishedMs).toISOString() });
  async function storeDoc(fields) {
    try { return await store_.store(docBytes(fields), { epochs: RUN_EPOCHS, timeoutMs: 60_000 }); }
    catch (e) { console.error("walrus", e.message); return ""; }   // the run still counts and records, just without a blob
  }
  // The blob id a run's file will get, worked out before it's stored, so the Sui record needn't wait for the upload
  // (10-20 s on testnet). "" if that can't be done here: the file is then stored first, as before.
  async function plannedBlob(runHex, e) {
    if (!store_.idOf || !e.full || !e.full.path) return "";
    try {
      const blobId = await store_.idOf(docBytes(runFields(e.full)));
      await mutate(store, "log/" + runHex, (v) => (v.blobId ? undefined : { ...v, blobId, stored: false }), e);
      await mutate(store, "upq", (q) => (q.includes(runHex) ? undefined : [...q, runHex].slice(-5000)), []);
      return blobId;
    } catch (err) { console.error("walrus id", err.message); return ""; }
  }
  // Stores a run's file whose blob id is already on Sui (stored: false), once. Kept on the queue until it's in.
  const uploading = new Map();   // runHex -> its upload in progress here (asked twice, it's stored once)
  function uploadRun(runHex) {
    if (!uploading.has(runHex)) uploading.set(runHex, doUpload(runHex).finally(() => uploading.delete(runHex)));
    return uploading.get(runHex);
  }
  async function doUpload(runHex) {
    const e = (await store.read("log/" + runHex)).value;
    if (!e || e.stored !== false || !e.full || !e.full.path) { await mutate(store, "upq", (q) => q.filter((x) => x !== runHex), []); return false; }
    const got = await storeDoc(runFields(e.full));
    if (!got) return false;
    if (got !== e.blobId) console.error("walrus: stored as " + got + ", planned " + e.blobId);
    await mutate(store, "log/" + runHex, (v) => ({ ...v, stored: true, full: v.full && !keepsFile(v.full) ? { ...v.full, path: null } : v.full }), e);
    await mutate(store, "upq", (q) => q.filter((x) => x !== runHex), []);
    return true;
  }
  // The run's Walrus record, stored once (the id is kept with the run). extra: the Arcade save's quest fields, if any
  async function runBlob(runHex, entry, extra = {}) {
    if (entry.blobId) { if (entry.stored === false) defer(uploadRun(runHex)); return entry.blobId; }
    const blobId = await storeDoc({ ...extra, ...entry.full, finishedAt: new Date(entry.full.finishedMs).toISOString() });
    // Once the path is on Walrus the server's own copy isn't needed (only its hash is kept)
    if (blobId) await mutate(store, "log/" + runHex, (v) => (v.blobId ? undefined : { ...v, blobId, full: keepsFile(v.full) ? v.full : { ...v.full, path: null } }), entry);
    return blobId;
  }
  // Records queued runs on Sui: one flush at a time, up to 10 runs in one transaction
  async function flushLog() {
    const rcd = await getRecorder();
    if (!rcd) return { recorded: 0 };
    const me = crypto.randomUUID();
    const lock = await mutate(store, "loglock", (v) => (v.until > now() ? undefined : { until: now() + 90_000, by: me }), { until: 0 });
    if (lock.by !== me) return { recorded: 0, busy: true };
    let recorded = 0;
    try {
      for (let round = 0; round < 3; round++) {
        const q = (await store.read("logq")).value || [];
        if (!q.length) break;
        const batch = [];
        for (const runHex of q.slice(0, 10)) {
          const e = (await store.read("log/" + runHex)).value;
          if (e && !e.digest) batch.push({ runHex, e });
        }
        // The file's blob id goes in the Sui record: worked out here in about a second (the upload follows), or, if that
        // can't be done, by storing the file first
        await Promise.all(batch.map(async (b) => {
          if (!store_.enabled || b.e.blobId) return;
          b.e.blobId = (await plannedBlob(b.runHex, b.e)) || (await runBlob(b.runHex, b.e));
          if ((await store.read("log/" + b.runHex)).value?.stored === false) defer(uploadRun(b.runHex));
        }));
        const done = new Map();   // runHex -> { digest ("" for a run the log already had), network, log }
        // One transaction per log: Cup runs to the Cup's run log on mainnet (when it's set up), the rest to the testnet log
        for (const kind of ["run", "cup"]) {
          const group = batch.filter((b) => logTarget(b.e.full).kind === kind);
          if (!group.length) continue;
          const tg = logTarget(group[0].e.full);
          const rc = kind === "cup" ? await getCupRecorder().catch(() => null) : rcd;
          const signed = group.map(({ e }) => signRecord(referee, { ...e.full, log: tg.object, blobId: e.blobId || "" }));
          const mark = (b, digest) => done.set(b.runHex, { digest, network: tg.network, log: tg.object });
          const send = (items) => (rc ? rc.submit(items) : Promise.reject(new Error("No Sui " + tg.network + " client for the run log")));
          try {
            const d = await send(signed); group.forEach((b) => mark(b, d));
          } catch (err) {
            // One bad run mustn't hold up the rest: try them one by one
            console.error("runlog", tg.network, err.message);
            for (let i = 0; i < group.length; i++) {
              try { mark(group[i], await send([signed[i]])); }
              catch (e1) {
                if (/EAlreadyRecorded|abort.*\b4\b|MoveAbort.*, 4\)/.test(e1.message)) mark(group[i], "");
                else await mutate(store, "log/" + group[i].runHex, (v) => ({ ...v, tries: (v.tries || 0) + 1, error: e1.message.slice(0, 300) }), group[i].e);
              }
            }
          }
        }
        for (const [runHex, d] of done) {
          // The path stays only while its file is still to be stored on Walrus, or for a Cup run (kept here too)
          const v = await mutate(store, "log/" + runHex, (v) => ({ ...v, digest: d.digest, network: d.network, runLog: d.log, recordedAt: now(),
            full: v.full && v.stored !== false && !keepsFile(v.full) ? { ...v.full, path: null } : v.full }), {});
          // GET /api/run/onchain answers for half a year; a Cup run's file is kept for over a year
          await expire("log/" + runHex, (keepsFile(v.full) ? FILE_DAYS : 180) * DAY_S);
        }
        recorded += [...done.values()].length;
        // Off the queue: recorded runs, and runs that failed 8 times (kept, with their error, for a look by hand)
        const drop = new Set([...done.keys()]);
        const failed = batch.filter((b) => !done.has(b.runHex) && (b.e.tries || 0) + 1 >= 8).map((b) => b.runHex);
        failed.forEach((x) => drop.add(x));
        // listed for GET /api/health and POST /api/ops/retry, which sends them again (say once the referee has gas again)
        if (failed.length) await mutate(store, "logfailed", (v) => [...v.filter((x) => !failed.includes(x)), ...failed].slice(-1000), []);
        for (const runHex of q.slice(0, 10)) if (!batch.find((b) => b.runHex === runHex)) drop.add(runHex);   // gone or already done
        await mutate(store, "logq", (v) => v.filter((x) => !drop.has(x)), []);
        if (!done.size) break;
      }
    } finally {
      await mutate(store, "loglock", (v) => (v.by === me ? { until: 0 } : undefined), { until: 0 });
    }
    return { recorded };
  }
  // GET /api/run/onchain?run=<id>: where a run's record is. Asking also nudges a stalled flush along.
  async function runOnchain(req) {
    const run = new URL(req.url).searchParams.get("run") || "";
    if (!/^[0-9a-f]{32}$/.test(run)) throw new HttpError(400, "Bad run");
    const e = (await store.read("log/" + run)).value;
    if (!e) throw new HttpError(404, "No record of that run");
    if (LOG_ON && e.digest === null && (e.tries || 0) < 8) defer(flushLog());
    const stored = !!e.blobId && e.stored !== false;
    if (e.stored === false && e.digest !== null && now() - (e.recordedAt || 0) > 45_000) defer(uploadRun(run));   // a stalled upload: try again
    // where it went (runs recorded before the Cup's log existed went to the testnet log), or where it will go
    const tg = e.network ? { network: e.network, object: e.runLog } : e.digest !== null ? { network: NETWORK, object: LOG.object } : logTarget(e.full);
    return { run, state: !LOG_ON ? "off" : e.digest !== null ? "recorded" : (e.tries || 0) >= 8 ? "failed" : "queued",
      digest: e.digest || null, txUrl: e.digest ? explorerOf(tg.network) + "/tx/" + e.digest : null, blobId: e.blobId || null, blobUrl: stored ? store_.url(e.blobId) : null,
      fileState: !e.blobId ? "none" : stored ? "stored" : "uploading", file: e.full && e.full.path && keepsFile(e.full) ? "/api/run/file?run=" + run : null,
      runLog: tg.object || null, network: tg.network };
  }
  // GET /api/run/file?run=<id>: a Cup run's replay file, signed by the referee: the same record as on Walrus, kept here
  // for over a year (Walrus testnet keeps files for about 50 days). Check it with scripts/verify-run.mjs <run id>.
  async function runFile(req) {
    const run = new URL(req.url).searchParams.get("run") || "";
    if (!/^[0-9a-f]{32}$/.test(run)) throw new HttpError(400, "Bad run");
    const e = (await store.read("log/" + run)).value;
    if (!e || !e.full || !e.full.path || !keepsFile(e.full)) throw new HttpError(404, "The server doesn't keep that run's file: Cup runs only (other runs are on Walrus)");
    return new Response(docBytes(runFields(e.full)), { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
  }
  // Vercel Cron (daily) and anyone holding CRON_SECRET: record whatever is still queued
  // ---- lifetime Yeti ranks ----
  // Every ranked run adds to its Yeti's totals (kept under the NFT's object id). A rank-up goes to Sui mainnet at once;
  // other changes wait for the daily cron, all Yetis in one transaction. Returns what the game-over card shows.
  const yetiStats = (y) => Object.fromEntries(STATS.map((k) => [k, (y && y[k]) || 0]));
  const lifeView = (y) => {
    const st = yetiStats(y), points = Perks.rankPoints(st), r = Perks.rankOf(points), nx = Perks.RANKS[r + 1];
    return { ...st, points, rank: r, rankName: Perks.RANKS[r].name, next: nx ? { name: nx.name, at: nx.at } : null, at: Perks.RANKS[r].at };
  };
  async function bumpYeti(objectId, rp) {
    const key = "yeti/" + objectId;
    if (RANK_ON && !(await store.read(key)).value) {
      // First run seen here for this Yeti: start from its on-chain record, if it has one (say the store was reset)
      const chainRec = await getRank().then((c) => c && c.read(objectId)).catch(() => null);
      if (chainRec) await store.create(key, { ...yetiStats(chainRec), lastDay: -1, chain: { rank: chainRec.rank, points: chainRec.points } });
    }
    const before = (await store.read(key)).value || {};
    const day = Quests.dayNumber(now());
    const v = await mutate(store, key, (y) => ({ ...y,
      meters: (y.meters || 0) + rp.meters, runs: (y.runs || 0) + 1, longRuns: (y.longRuns || 0) + (rp.meters >= Perks.LONG_RUN_M ? 1 : 0),
      best: Math.max(y.best || 0, rp.meters), nearMisses: (y.nearMisses || 0) + (rp.nearMisses || 0), stardust: (y.stardust || 0) + (rp.stardust || 0),
      horns: (y.horns || 0) + (rp.horns || 0), cards: (y.cards || 0) + ((rp.boosts && rp.boosts.length) || 0),
      days: (y.days || 0) + (y.lastDay === day ? 0 : 1), lastDay: day }), {});
    const was = Perks.rankOf(Perks.rankPoints(yetiStats(before))), life = lifeView(v);
    if (RANK_ON) {
      await mutate(store, "rankq", (q) => (q.includes(objectId) ? undefined : [...q, objectId].slice(-5000)), []);
      if (life.rank > ((v.chain && v.chain.rank) || 0)) defer(flushRanks());
    }
    return { ...life, rankUp: life.rank > was, onChain: RANK_ON };
  }
  async function flushRanks() {
    const rc = await getRank();
    if (!rc) return { ranks: 0 };
    const me = crypto.randomUUID();
    const lock = await mutate(store, "ranklock", (v) => (v.until > now() ? undefined : { until: now() + 90_000, by: me }), { until: 0 });
    if (lock.by !== me) return { ranks: 0, busy: true };
    try {
      const q = ((await store.read("rankq")).value || []).slice(0, 50);
      if (!q.length) return { ranks: 0 };
      const items = [];
      for (const oid of q) {
        const y = (await store.read("yeti/" + oid)).value;
        if (y && y.runs) items.push({ yeti: oid, ...yetiStats(y) });
      }
      const done = [];   // [item, digest]
      try { if (items.length) { const d = await rc.submit(items); items.forEach((it) => done.push([it, d])); } }
      catch (e) {
        // One Yeti the chain refuses (its record there is higher than ours, say after the store was reset) mustn't hold up
        // the rest: one by one, and a refused one takes the higher of each number from the chain, then tries once more
        console.error("yeti ranks batch", e.message);
        for (const it of items) {
          try { done.push([it, await rc.submit([it])]); continue; } catch (e1) { console.error("yeti rank", it.yeti, e1.message); }
          const c = await rc.read(it.yeti).catch(() => null);
          if (!c) continue;
          const v = await mutate(store, "yeti/" + it.yeti, (y) => ({ ...y, ...Object.fromEntries(STATS.map((k) => [k, Math.max(y[k] || 0, c[k] || 0)])) }), {});
          const merged = { yeti: it.yeti, ...yetiStats(v) };
          try { done.push([merged, await rc.submit([merged])]); } catch (e2) { console.error("yeti rank", it.yeti, e2.message); }
        }
      }
      for (const [it, digest] of done) { const lv = lifeView(it); await mutate(store, "yeti/" + it.yeti, (y) => ({ ...y, chain: { points: lv.points, rank: lv.rank, digest } }), {}); }
      // Off the queue: the recorded ones, and any with nothing to record; the rest are tried again next time
      const sent = new Set(done.map(([it]) => it.yeti)), have = new Set(items.map((it) => it.yeti));
      await mutate(store, "rankq", (x) => x.filter((o) => !(q.includes(o) && (sent.has(o) || !have.has(o)))), []);
      return { ranks: done.length, digest: done.length ? done[0][1] : null, failed: items.length - done.length };
    } catch (e) { console.error("yeti ranks", e.message); return { ranks: 0, error: e.message }; }
    finally { await mutate(store, "ranklock", (v) => (v.by === me ? { until: 0 } : undefined), { until: 0 }); }
  }
  // The cron secret, compared in constant time
  const cronOk = (req) => {
    const want = env.CRON_SECRET;
    if (!want) return false;
    const got = crypto.createHash("sha256").update(req.headers.get("authorization") || "").digest();
    return crypto.timingSafeEqual(got, crypto.createHash("sha256").update("Bearer " + want).digest());
  };
  async function cronFlush(req) {
    if (!cronOk(req)) throw new HttpError(401, "Not allowed");
    return queueWork();
  }
  async function queueWork() {
    const r = await flushLog();
    const ranks = await flushRanks();
    // and store any run file that is still waiting (its blob id is on Sui already)
    let uploaded = 0;
    for (const runHex of ((await store.read("upq")).value || []).slice(0, 20)) if (await uploadRun(runHex)) uploaded++;
    await mutate(store, "ops/cron", (v) => ({ ...v, flushAt: now() }), {});   // for the health check: the daily job ran
    return { ...r, uploaded, yetiRanks: ranks };
  }

  // ---- operations: live health of every outside service, and recovery ----
  // GET /api/health: one line per check (ok, warn, fail or off) and the worst of them; 503 when one fails, so an uptime
  // monitor can watch this URL. Answers are reused for a minute (the database check writes one small key).
  let healthLast = null;
  let refAddr = null;
  const refereeAddress = async () => {
    if (refAddr) return refAddr;
    const { Ed25519PublicKey } = await import("@mysten/sui/keypairs/ed25519");
    return (refAddr = new Ed25519PublicKey(Buffer.from(referee.publicHex, "hex")).toSuiAddress());
  };
  async function health(req) {
    const fresh = new URL(req.url).searchParams.get("fresh") === "1" && cronOk(req);
    if (fresh || !healthLast || now() - healthLast.at > 60_000 || Date.now() - healthLast.real > 60_000) {
      healthLast = { at: now(), real: Date.now(), p: runHealth() };
      healthLast.p.catch(() => { healthLast = null; });
    }
    const out = await healthLast.p;
    return json(out, out.status === "fail" ? 503 : 200);
  }
  async function runHealth() {
    const t = (name, fn, ms) => check(name, fn, { timeoutMs: ms || 8000 });
    const readList = async (key) => (await store.read(key)).value || [];
    const checks = await Promise.all([
      t("database", async () => {
        // A key of its own each time: two checks at once can't read each other's probe (a false "fail")
        const n = crypto.randomUUID(), key = "ops/probe/" + n;
        await store.put(key, { n, at: now() });
        const back = (await store.read(key)).value;
        await expire(key, 300);
        if (!back || back.n !== n) return { status: "fail", detail: "Wrote a probe key but read back something else" };
        return { status: "ok", detail: (store.kind === "redis" ? "Upstash Redis" : "The database") + ": wrote a key and read it back" };
      }),
      t("walrus", async () => {
        if (!store_.enabled) return { status: "off", detail: "No Walrus publisher is set" };
        if (!store_.ping) return { status: "off", detail: "This Walrus client can't be checked" };
        const snap = (await readList("snapshots"))[0];
        const p = await store_.ping(snap && snap.blobId);
        const bad = [];
        if (p.publisher && !p.publisher.ok) bad.push("the publisher (uploads) doesn't answer: " + (p.publisher.error || "HTTP " + p.publisher.status));
        if (p.aggregator && !p.aggregator.ok) bad.push((p.aggregator.read ? "the aggregator can't hand back the latest Ranks snapshot (" + snap.day + ")" : "the aggregator (downloads) doesn't answer") +
          ": " + (p.aggregator.error || "HTTP " + p.aggregator.status));
        if (bad.length) return { status: "fail", detail: bad.join("; ") };
        return { status: "ok", detail: "Publisher up (" + p.publisher.ms + " ms); " + (p.aggregator ? (p.aggregator.read ? "read back the latest Ranks snapshot, " + p.aggregator.bytes + " bytes" : "aggregator up") + " (" + p.aggregator.ms + " ms)" : "no aggregator set") };
      }, 12000),
      t("walrus-uploads", async () => {
        if (!store_.enabled) return { status: "off", detail: "No Walrus publisher is set" };
        const q = await readList("upq");
        if (!q.length) return { status: "ok", detail: "No run files waiting to be stored", waiting: 0 };
        const e = (await store.read("log/" + q[0])).value;
        const age = e ? Math.max(0, now() - (e.recordedAt || (e.full && e.full.finishedMs) || now())) : 0;
        return { status: age > QUEUE.failMs ? "fail" : age > QUEUE.warnMs ? "warn" : "ok", waiting: q.length, oldestMs: age,
          detail: q.length + " run file(s) waiting to be stored on Walrus, the oldest for " + ago(age) + " (retried by the daily job and whenever the game asks about the run)" };
      }),
      t("run-log", async () => {
        if (!LOG_ON) return { status: "off", detail: "The run log is off (RUNLOG_PACKAGE, RUNLOG_OBJECT, REFEREE_SEED)" };
        const [q, failed] = await Promise.all([readList("logq"), readList("logfailed")]);
        let age = 0;
        if (q.length) { const e = (await store.read("log/" + q[0])).value; age = e && e.full ? Math.max(0, now() - e.full.finishedMs) : 0; }
        const status = age > QUEUE.failMs ? "fail" : failed.length || age > QUEUE.warnMs ? "warn" : "ok";
        return { status, waiting: q.length, failed: failed.length, oldestMs: age,
          detail: q.length + " run(s) waiting to be recorded on Sui" + (q.length ? ", the oldest for " + ago(age) : "") + "; " + failed.length +
            " gave up after 8 tries" + (failed.length ? " (POST /api/ops/retry sends them again)" : "") };
      }),
      // Where Cup runs are recorded. The Cup's records decide who wins LOFI, so with the Cup set up and its mainnet run
      // log not configured this fails loudly, rather than Cup runs going to the testnet log without anyone noticing.
      t("cup-log", async () => {
        if (!(PRIZE.package && PRIZE.pool)) return { status: "off", detail: "The Cup isn't set up (PRIZE_PACKAGE, PRIZE_POOL)" };
        if (!LOG_ON) return { status: "off", detail: "The run log is off (RUNLOG_PACKAGE, RUNLOG_OBJECT, REFEREE_SEED)" };
        const id = (x) => x.slice(0, 10) + "…" + x.slice(-6);
        if (!CUP_ON) {
          const missing = ["CUP_LOG_PACKAGE", "CUP_LOG_OBJECT"].filter((k) => !env[k]).join(" and ");
          return { status: "fail", network: NETWORK, object: LOG.object,
            detail: "Cup runs would be recorded on the " + NETWORK + " run log, not on mainnet: " + missing + " not set (TECHNICAL.md, the Cup's run log)" };
        }
        return { status: "ok", network: "mainnet", package: CUP_LOG.package, object: CUP_LOG.object,
          detail: "Cup runs are recorded on Sui mainnet, in run log " + id(CUP_LOG.object) + " (package " + id(CUP_LOG.package) + "); Cruise and demo runs on " + NETWORK };
      }),
      t("yeti-roles", async () => {
        if (!RANK_ON) return { status: "off", detail: "Yeti roles on mainnet are off (RANK_PACKAGE, RANK_OBJECT)" };
        const q = await readList("rankq");
        return { status: q.length > 50 ? "warn" : "ok", waiting: q.length,
          detail: q.length + " Yeti(s) waiting for a role update on mainnet (rank-ups go at once, the rest with the daily job, 50 at a time)" };
      }),
      t("sui-" + NETWORK, async () => {
        const c = await getClient();
        if (!c) return { status: "off", detail: "No Sui client" };
        const objects = [];
        if (ON_CHAIN) objects.push({ label: "arcade", id: ARCADE, type: PACKAGE + "::arcade::Arcade" });
        if (LOG_ON) objects.push({ label: "run log", id: LOG.object, type: LOG.package + "::run_log::RunLog" });
        return chainCheck(c, NETWORK, objects, LOG_ON ? { label: "the referee (run log gas)", address: await refereeAddress() } : null);
      }, 10000),
      t("sui-mainnet", async () => {
        const objects = [];
        if (PRIZE.package && PRIZE.pool) objects.push({ label: "Cup prize pool", id: PRIZE.pool, type: PRIZE.package + "::prize::Pool<" + PRIZE.coin + ">" });
        if (RANK_ON) objects.push({ label: "Yeti roles", id: RANK.object, type: RANK.package + "::yeti_rank::YetiRanks" });
        if (CUP_ON) objects.push({ label: "Cup run log", id: CUP_LOG.object, type: CUP_LOG.package + "::run_log::RunLog" });
        if (!objects.length) return { status: "off", detail: "Nothing on mainnet is set up" };
        const c = await getMainnet();
        if (!c) return { status: "off", detail: "No Sui mainnet client" };
        const gas = [RANK_ON && "Yeti role", CUP_ON && "Cup run log"].filter(Boolean).join(" and ");
        return chainCheck(c, "mainnet", objects, gas ? { label: "the referee (" + gas + " gas)", address: await refereeAddress() } : null);
      }, 10000),
      t("cup-prize", async () => {
        const pz = await getPrize();
        if (!pz) return { status: "off", detail: "The Cup's prize pool isn't set up (PRIZE_PACKAGE, PRIZE_POOL)" };
        const w = Quests.weekNumber(now()), f = (v) => formatUnits(v, PRIZE.decimals) + " " + PRIZE.symbol;
        const st = await pz.state(w, { fresh: true });
        const notes = [BigInt(st.runFee) <= 0n ? "closed: no run fee set" : BigInt(st.sponsor) <= 0n ? "closed until the pool is funded (no sponsor deposit yet)"
          : "open: run fee " + f(st.runFee) + ", sponsor balance " + f(st.sponsor)], warns = [];
        notes.push("paid out so far " + f(st.totalPaid));
        for (const pw of [w - 1, w - 2]) {
          if (pw < 0 || now() <= cupFinalAt(pw)) continue;
          const ps = await pz.state(pw);
          const board = (await store.read(weekKey("prize", pw))).value || [];
          if (!ps.paid && (board.length || ps.players.length)) warns.push("week " + pw + " has ended and isn't paid yet (" + board.length + " pilot(s) on its board): pay it on /prize.html");
        }
        for (const rw of [w, w - 1]) {
          const rv = await cupReview(rw), board = (await store.read(weekKey("prize", rw))).value || [];
          const pending = board.filter((e) => reviewOf(rv, e) === "pending").length;
          if (pending) warns.push(pending + " bot-flagged Cup run(s) in week " + rw + " wait for review on /prize.html");
        }
        return { status: warns.length ? "warn" : "ok", detail: [...notes, ...warns].join("; "), week: w, sponsor: String(st.sponsor), runFee: String(st.runFee), totalPaid: String(st.totalPaid) };
      }, 12000),
      t("daily-jobs", async () => {
        const c = (await store.read("ops/cron")).value || {}, warns = [], notes = [];
        if (LOG_ON || RANK_ON) {
          if (!c.flushAt) warns.push("the daily queue job hasn't run yet");
          else (now() - c.flushAt > CRON.flushMs ? warns : notes).push("the daily queue job ran " + ago(now() - c.flushAt) + " ago");
        }
        if (store_.enabled) {
          const snap = (await readList("snapshots"))[0], at = snap ? Date.parse(snap.takenAt) : 0;
          if (!at) warns.push("no weekly Ranks snapshot yet");
          else (now() - at > CRON.snapshotMs ? warns : notes).push("the weekly Ranks snapshot ran " + ago(now() - at) + " ago");
        }
        return { status: warns.length ? "warn" : notes.length ? "ok" : "off", detail: [...warns, ...notes].join("; ") || "No daily jobs are needed" };
      }),
    ]);
    return { status: worst(checks), checkedAt: new Date(now()).toISOString(), game: "space-surf", network: NETWORK, checks };
  }
  // GET /api/ops/failed (cron secret): run records the run log gave up on, with their last error
  async function opsFailed(req) {
    if (!cronOk(req)) throw new HttpError(401, "Not allowed");
    const failed = (await store.read("logfailed")).value || [];
    const runs = await Promise.all(failed.slice(-100).map(async (run) => {
      const e = (await store.read("log/" + run)).value;
      return e ? { run, player: e.full && e.full.player, mode: e.full && e.full.mode, points: e.full && e.full.points, tries: e.tries || 0, error: e.error || null, recorded: !!e.digest } : { run, gone: true };
    }));
    return { count: failed.length, runs };
  }
  // POST /api/ops/retry (cron secret): puts those runs back on the queue with a fresh 8 tries, then runs the queue job
  // (run log, Walrus uploads, Yeti roles) at once. Safe to repeat: a run the log already has is never recorded twice.
  async function opsRetry(req) {
    if (!cronOk(req)) throw new HttpError(401, "Not allowed");
    const failed = (await store.read("logfailed")).value || [];
    let requeued = 0;
    for (const run of failed) {
      const e = (await store.read("log/" + run)).value;
      if (!e || e.digest) continue;
      await mutate(store, "log/" + run, (v) => ({ ...v, tries: 0, retriedAt: now() }), e);
      requeued++;
    }
    await mutate(store, "logq", (q) => [...q, ...failed.filter((x) => !q.includes(x))].slice(-5000), []);
    await mutate(store, "logfailed", (v) => v.filter((x) => !failed.includes(x)), []);
    return { requeued, ...(await queueWork()) };
  }

  // Puts a run on a weekly board if it beats the pilot's best there; returns the board
  function weekBoard(mode, w, entry) {
    return mutate(store, weekKey(mode, w), (b) => {
      const i = b.findIndex((e) => e.id === entry.id);
      if (i >= 0 && b[i].points >= entry.points) return undefined;
      if (i >= 0) b.splice(i, 1);
      b.push({ ...entry, at: now() });
      b.sort((a, c) => c.points - a.points || a.at - c.at);
      return b.slice(0, 200);
    }, []);
  }
  // A Prize run: a plain, fair run. No quests, streak or banked lives; it goes on the Prize board of the week it was
  // paid for, which decides that week's LOFI prize. Prize runs aren't saved to the testnet arcade.
  async function finishPrizeRun(id, r, runKey, run, points, bot = { flags: [] }) {
    await mutate(store, "pay/" + r.pay, (v) => ({ ...v, done: true, points }), { id });
    const rec = (await store.read(pilotKey(id))).value || {};
    if (now() > cupFinalAt(r.w)) return { status: "rejected", mode: "prize", reason: "Week " + r.w + "'s Cup is closed", meters: 0 };
    const out = { status: "validated", mode: "prize", meters: run.meters, points, nearMisses: run.nearMisses, week: r.w, quests: null, chain: null };
    if ((await cupReview(r.w)).dq[id]) return { ...out, rank: null, best: points, note: "Your Cup runs for this week were disqualified after review" };
    const flags = bot.flags.length ? bot.flags : undefined;
    const board = await weekBoard("prize", r.w, { id, name: rec.name || "Pilot", pilot: r.p, points, meters: run.meters, lofi: rec.lofi || null, run: runKey.slice(5), flags });
    const rank = board.findIndex((e) => e.id === id) + 1 || null;
    const mine = board[rank - 1];
    return { ...out, rank, best: mine ? mine.points : points, ...(flags ? { inReview: true } : {}) };
  }

  // Stores the run's full record on Walrus, then signs the ticket (with the blob id in it) for the player's wallet.
  // Safe to call again: the first result is kept, so the same run never gets two blobs or two tickets.
  async function sealRun(req) {
    const id = needPilot(req);
    const { run } = await body(req);
    if (typeof run !== "string" || !/^[0-9a-f]{32}$/.test(run)) throw new HttpError(400, "Bad run");
    const key = "seal/" + run;
    const rec = (await store.read(key)).value;
    if (!rec) throw new HttpError(404, "That run can't be saved on-chain");
    if (rec.player !== id) throw new HttpError(403, "This run belongs to another pilot");
    if (rec.sealed) return rec.sealed;
    let blobId = "";
    if (store_.enabled) {
      // The same Walrus record the run log uses (seed and path included): stored once, by whichever needs it first
      const full = (await store.read("log/" + run)).value;
      blobId = full ? await runBlob(run, full, { ...rec.fields, ...rec.record })
        : await storeDoc({ ...rec.fields, ...rec.record });   // (a run from before the run log)
    }
    const { ticket, sig } = signTicket(referee, { ...rec.fields, blobId });
    const sealed = { package: PACKAGE, arcade: ARCADE, network: NETWORK, ticket, sig, blobId, blobUrl: store_.url(blobId) };
    const saved = await mutate(store, key, (v) => (v.sealed ? undefined : { ...v, sealed }), rec);
    // If this run is the pilot's best on the server's board, link its Walrus record there too
    if (blobId && saved.sealed === sealed) {
      await mutate(store, "board", (b) => {
        const e = b.find((x) => x.run === run);
        if (!e || e.blobId === blobId) return undefined;
        e.blobId = blobId;
        return b;
      }, []);
    }
    return saved.sealed || sealed;
  }

  async function leaderboard(req) {
    const b = (await store.read("board")).value || [];
    const entry = (e, rank) => ({ rank, username: e.name, pilot: e.pilot, points: e.points, meters: e.meters, submittedAt: e.at, blobId: e.blobId || "", lofi: e.lofi || null });
    const id = who(req);
    let me = null;
    if (id) {
      const i = b.findIndex((e) => e.id === id);
      me = i >= 0 ? entry(b[i], i + 1) : { rank: null, username: (await store.read(pilotKey(id))).value?.name || null };
    }
    return { entries: b.slice(0, BOARD_SIZE).map((e, k) => entry(e, k + 1)), me };
  }

  // ---- weekly leaderboard snapshots on Walrus ----
  // Vercel Cron calls GET /api/snapshot every week (see vercel.json) with "Authorization: Bearer <CRON_SECRET>".
  // The board (read from Sui when the contract is set up, else the server's board) is stored on Walrus as a
  // referee-signed file, and listed by GET /api/snapshots. One snapshot per UTC day at most.
  const SNAP_EPOCHS = Number(env.WALRUS_SNAPSHOT_EPOCHS || 50);
  async function boardForSnapshot() {
    if (ON_CHAIN) {
      try {
        const client = await getClient();
        if (client) { const c = await readChainBoard(client, ARCADE); return { source: "sui", ...c }; }
      } catch (e) { console.error("snapshot: chain read failed", e.message); }
    }
    const b = (await store.read("board")).value || [];
    return { source: "server", entries: b.map((e, i) => ({ rank: i + 1, address: e.id, name: e.name, pilot: e.pilot, points: e.points, meters: e.meters, blobId: e.blobId || "" })) };
  }
  async function takeSnapshot(req) {
    if (!cronOk(req)) throw new HttpError(401, "Not allowed");
    if (!store_.enabled) throw new HttpError(503, "Walrus is not configured");
    const day = Quests.dayNumber(now());
    const lock = "snapday/" + day, me = crypto.randomUUID();
    // Claim today's snapshot; a failed attempt ("failed") can be retried, a running or finished one can't
    if ((await mutate(store, lock, (v) => (v && v !== "failed" ? undefined : me), null)) !== me) return { status: "exists", day };
    try {
      const board = await boardForSnapshot();
      const doc = { v: 1, game: "space-surf", kind: "leaderboard-snapshot", network: NETWORK, arcade: ARCADE || null,
        takenAt: new Date(now()).toISOString(), day, ...board, referee: referee ? referee.publicHex : null };
      const text = JSON.stringify(doc);
      const sig = referee ? crypto.sign(null, Buffer.from(text), referee.privateKey).toString("hex") : null;
      const blobId = await store_.store(Buffer.from(JSON.stringify({ snapshot: doc, sig })), { epochs: SNAP_EPOCHS });
      const item = { day, takenAt: doc.takenAt, blobId, source: board.source, count: board.entries.length,
        top: board.entries.slice(0, 3).map((e) => ({ name: e.name, points: e.points })) };
      await mutate(store, "snapshots", (list) => [item, ...list.filter((x) => x.day !== day)].slice(0, 104), []);
      await mutate(store, "ops/cron", (v) => ({ ...v, snapshotAt: now() }), {});
      await store.put(lock, "done");
      return { status: "stored", ...item, url: store_.url(blobId) };
    } catch (e) {
      await store.put(lock, "failed").catch(() => {});   // let a retry run today
      if (e instanceof HttpError) throw e;
      console.error("snapshot", e);
      throw new HttpError(502, "Couldn't store the snapshot on Walrus: " + e.message);
    }
  }
  async function listSnapshots() {
    const list = (await store.read("snapshots")).value || [];
    return { snapshots: list.map((x) => ({ ...x, url: store_.url(x.blobId) })) };
  }

  // ---- Lofi the Yeti ----
  // The signed-in wallet's Mystic Yetis (each one is a pilot only that wallet can fly) and its LOFI tier.
  async function holder(req) {
    const id = needPilot(req);
    const h = await holdingsOf(id, { fresh: new URL(req.url).searchParams.has("fresh") });
    await mutate(store, pilotKey(id), (v) => (v.lofi === h.tier ? undefined : { ...v, lofi: h.tier }), { best: 0 });
    const yetis = await Promise.all(h.yetis.map(async (y) => {
      const life = y.id ? (await store.read("yeti/" + y.id)).value : null;
      return { number: y.number, name: y.name, pilot: "yeti" + y.number, traits: y.traits || {}, perks: Perks.perksOf(y.traits || {}),
        objectId: y.id || null, life: { ...lifeView(life), onChain: !!(life && life.chain) } };
    }));
    return { yetis, lofi: h.lofi, tier: h.tier };
  }
  // LOFI tiers of pilots by address, for the on-chain Ranks (which only know addresses)
  async function holderTiers(req) {
    const list = (new URL(req.url).searchParams.get("addresses") || "").split(",").filter((a) => /^0x[0-9a-f]{64}$/.test(a)).slice(0, 100);
    const out = {};
    await Promise.all(list.map(async (a) => { const v = (await store.read(pilotKey(a))).value; if (v && v.lofi) out[a] = v.lofi; }));
    return { tiers: out };
  }
  // Yeti art, served from our own origin so the game can draw it into its WebGL textures
  async function yetiImage(req) {
    const n = Number(new URL(req.url).searchParams.get("n"));
    if (!Number.isInteger(n) || n < 1 || n > 99999) throw new HttpError(400, "Bad Yeti number");
    // The image site now and then answers with its HTML page instead of the image: only an image counts, and it gets a second try
    let r = null;
    for (let i = 0; i < 2 && !r; i++) {
      try {
        const x = await fetchImpl(YETI_IMAGE(n), { signal: AbortSignal.timeout(15000) });
        if (x.ok && /^image\//.test(x.headers.get("content-type") || "")) r = x;
      } catch {}
    }
    if (!r) throw new HttpError(502, "Couldn't load that Yeti's image");
    return new Response(await r.arrayBuffer(), { status: 200, headers: { "content-type": r.headers.get("content-type") || "image/png",
      "cache-control": "public, max-age=86400, s-maxage=604800, immutable" } });
  }

  // ---- weekly Ranks (one board per mode) ----
  async function ranks(req) {
    const q = new URL(req.url).searchParams;
    const mode = q.get("mode") === "prize" ? "prize" : "free";
    const cur = Quests.weekNumber(now());
    const w = q.has("week") ? Number(q.get("week")) : cur;
    if (!Number.isInteger(w) || w < 0 || w > cur) throw new HttpError(400, "Bad week");
    const b = (await store.read(weekKey(mode, w))).value || [];
    const rv = mode === "prize" ? await cupReview(w) : null;
    const entry = (e, rank) => ({ rank, username: e.name, address: e.id, pilot: e.pilot, points: e.points, meters: e.meters, submittedAt: e.at, lofi: e.lofi || null, ...(e.tw ? { tw: true } : {}),
      ...(rv && reviewOf(rv, e) === "pending" ? { inReview: true } : {}) });
    const id = who(req);
    let me = null;
    if (id) { const i = b.findIndex((e) => e.id === id); me = i >= 0 ? entry(b[i], i + 1) : { rank: null, username: (await store.read(pilotKey(id))).value?.name || null }; }
    return { mode, week: w, current: w === cur, endsAt: ((w + 1) * 7 - 3) * DAY, players: b.length, entries: b.slice(0, BOARD_SIZE).map((e, k) => entry(e, k + 1)), me };
  }

  // ---- Prize mode's weekly LOFI prize ----
  // Week w's prize: a part of the sponsor balance plus every run fee paid that week, split among the top 10 of that
  // week's Prize board (players who bought a run that week). Amounts are raw coin units (strings).
  function prizePlan(w, st, board, rv = { runs: {}, dq: {} }) {
    const sponsor = BigInt(st.sponsor);
    let part = PRIZE.weekly ? BigInt(Math.round(Number(PRIZE.weekly) * 100)) * 10n ** BigInt(PRIZE.decimals) / 100n : sponsor * BigInt(Math.round(PRIZE.share * 100)) / 10000n;
    if (part > sponsor) part = sponsor;
    const paid = new Set(st.players.map((a) => normalizeAddress(a)));
    const top = board.filter((e) => paid.has(normalizeAddress(e.id)) && !rv.dq[e.id]).slice(0, 10);
    if (!top.length) part = 0n;
    const fees = BigInt(st.fees), total = part + fees;
    const shares = top.length ? splitPrize(total, top.length) : [];
    const winners = top.map((e, i) => ({ rank: i + 1, address: e.id, name: e.name, pilot: e.pilot, points: e.points, lofi: e.lofi || null, run: e.run || null, amount: String(shares[i]),
      ...(e.flags ? { flags: e.flags, review: reviewOf(rv, e) } : {}) }));
    // A winning run the bot check flagged holds the week's payout until the Cup admin clears or disqualifies it
    const pending = winners.filter((e) => e.review === "pending").length;
    return {
      week: w, paid: st.paid, sponsorAmount: String(part), feesAmount: String(fees), total: String(total), players: st.players.length, runs: Number(st.runs || 0),
      winners, review: { pending, disqualified: Object.keys(rv.dq).length }, ready: !pending,
    };
  }
  const prizeConf = () => ({ enabled: true, network: "mainnet", package: PRIZE.package, pool: PRIZE.pool, coin: PRIZE.coin, decimals: PRIZE.decimals, symbol: PRIZE.symbol });
  const readPrize = async (pz, w, fresh) => {
    try { return await pz.state(w, { fresh }); }
    catch (e) { console.error("prize", e.message); throw new HttpError(503, "Couldn't read the prize pool on Sui mainnet. Try again in a moment."); }
  };
  async function prizeInfo(req) {
    const pz = await getPrize();
    const w = Quests.weekNumber(now());
    if (!pz) return { enabled: false, week: w, endsAt: Quests.nextWeekAt(now()) };
    const st = await readPrize(pz, w, new URL(req.url).searchParams.get("fresh") === "1");
    const board = (await store.read(weekKey("prize", w))).value || [];
    const plan = prizePlan(w, st, board, await cupReview(w));
    const id = who(req);
    let me = null;
    if (id) { const i = board.findIndex((e) => e.id === id); me = { address: id, rank: i >= 0 ? i + 1 : null, points: i >= 0 ? board[i].points : 0 }; }
    const f = (v) => formatUnits(v, PRIZE.decimals);
    // The Cup takes entries once it has a run fee and a funded prize (a sponsor deposit): no Cup with an empty prize
    const waiting = BigInt(st.runFee) <= 0n ? "fee" : BigInt(st.sponsor) <= 0n ? "deposit" : null;
    return { ...prizeConf(), open: !waiting, waiting, week: w, endsAt: Quests.nextWeekAt(now()), sponsor: String(st.sponsor), runFee: String(st.runFee),
      totalPaid: String(st.totalPaid), totalDeposited: String(st.totalDeposited), plan, me,
      text: { sponsor: f(st.sponsor), runFee: f(st.runFee), total: f(plan.total), fees: f(plan.feesAmount), sponsorPart: f(plan.sponsorAmount), totalPaid: f(st.totalPaid) } };
  }
  // A week's winners for the admin's payout (prize.html): final once its last Cup run can't land any more
  async function prizeWeek(req) {
    const pz = await getPrize();
    if (!pz) throw new HttpError(404, "The prize pool isn't set up yet");
    const w = Number(new URL(req.url).searchParams.get("w"));
    const cur = Quests.weekNumber(now());
    // the current week too (not payable yet), so flagged Cup runs can be reviewed as they come in
    if (!Number.isInteger(w) || w < 0 || w > cur) throw new HttpError(400, "Pick this week or one that has ended");
    const st = await readPrize(pz, w, true);
    const board = (await store.read(weekKey("prize", w))).value || [];
    const rv = await cupReview(w);
    const plan = prizePlan(w, st, board, rv);
    // flagged runs below the prize places too, so the admin can look at them before they move up
    const flagged = board.filter((e) => e.flags && !rv.dq[e.id]).map((e) => ({ address: e.id, name: e.name, points: e.points, run: e.run, flags: e.flags, review: reviewOf(rv, e) }));
    return { ...prizeConf(), currentWeek: cur, startsAt: ((w * 7) - 3) * DAY, endsAt: ((w + 1) * 7 - 3) * DAY, finalAt: cupFinalAt(w), final: now() >= cupFinalAt(w),
      sponsor: String(st.sponsor), plan, flagged, disqualified: Object.entries(rv.dq).map(([address, d]) => ({ address, ...d })) };
  }

  // ---- Cup review: bot-flagged runs wait for the Cup admin before payout ----
  // "cupreview/<week>": { runs: { <run>: { decision, by, at } }, dq: { <address>: { run, name, points, at } } }
  const cupReview = async (w) => { const v = (await store.read("cupreview/" + w)).value || {}; return { runs: v.runs || {}, dq: v.dq || {} }; };
  const reviewOf = (rv, e) => (!e.flags ? null : rv.runs[e.run] ? rv.runs[e.run].decision : "pending");
  const REVIEW_TTL = 10 * 60_000;
  // The admin's wallet signs one decision: "Space Surf Cup review / Pool / Week / Run / Decision / Time" (signPersonalMessage:
  // nothing is sent to the chain). Only the wallet holding this pool's PrizeAdmin key, the one that pays, can decide.
  async function reviewRun(req) {
    const pz = await getPrize();
    if (!pz) throw new HttpError(404, "The prize pool isn't set up yet");
    const { address: addr, message, signature } = await body(req);
    const address = normalizeAddress(clean(addr));
    if (!address || typeof message !== "string" || message.length > 600) throw new HttpError(400, "Sign a review decision first");
    const lines = message.split("\n"), f = Object.fromEntries(lines.slice(1).map((l) => l.split(": ")).filter((x) => x.length === 2));
    if (lines[0] !== "Space Surf Cup review" || normalizeAddress(f.Pool || "") !== normalizeAddress(PRIZE.pool)) throw new HttpError(400, "That isn't a review of this Cup");
    const w = Number(f.Week), run = f.Run, decision = f.Decision, at = Number(f.Time);
    if (!Number.isInteger(w) || !/^[0-9a-f]{32}$/.test(run || "") || !["clear", "disqualify"].includes(decision)) throw new HttpError(400, "Bad review decision");
    if (!(Math.abs(now() - at) < REVIEW_TTL)) throw new HttpError(400, "That signature is too old. Sign the decision again");
    if (!(await verifySuiSignIn({ message, signature, address, client: await getMainnet() }))) throw new HttpError(401, "The signature doesn't match the wallet");
    let admin;
    try { admin = await pz.isAdmin(address); }
    catch (e) { console.error("prize admin", e.message); throw new HttpError(503, "Couldn't check the admin key on Sui mainnet. Try again in a moment."); }
    if (!admin) throw new HttpError(403, "Only the wallet holding this Cup's admin key can review runs");
    const st = await readPrize(pz, w, true);
    if (st.paid) throw new HttpError(409, "Week " + w + " was already paid");
    const board = (await store.read(weekKey("prize", w))).value || [];
    const e = board.find((x) => x.run === run);
    const rv = await cupReview(w);
    if (!e) {
      if (Object.values(rv.dq).some((d) => d.run === run)) return { week: w, run, decision: "disqualify", already: true };
      throw new HttpError(404, "That run isn't on week " + w + "'s Cup board");
    }
    await mutate(store, "cupreview/" + w, (v) => {
      v.runs = v.runs || {}; v.dq = v.dq || {};
      v.runs[run] = { decision, by: address, at: now() };
      if (decision === "disqualify") v.dq[e.id] = { run, name: e.name, points: e.points, at: now() };
      return v;
    }, {});
    // A disqualified pilot leaves the week's board (and later runs that week don't go on it); the next pilots move up
    if (decision === "disqualify") await mutate(store, weekKey("prize", w), (b) => b.filter((x) => x.id !== e.id), []);
    return { week: w, run, decision };
  }
  // A flagged Cup run's motion and bot check, for the reviewer: where the rocket was over the run
  async function runTrace(req) {
    const run = new URL(req.url).searchParams.get("run") || "";
    if (!/^[0-9a-f]{32}$/.test(run)) throw new HttpError(400, "Bad run");
    const rec = (await store.read("cupcheck/" + run)).value;
    if (!rec) throw new HttpError(404, "No flagged Cup run under that id");
    const raw = zlib.gunzipSync(Buffer.from(rec.path, "base64"));
    return { run, name: rec.name, meters: rec.meters, points: rec.points, durationMs: rec.durationMs, week: rec.week, check: rec.check,
      trace: pathTrace(new Uint8Array(raw.buffer, raw.byteOffset, raw.length)) };
  }

  // ---- router ----
  const routes = {
    "GET /api/config": config,
    "GET /api/auth/challenge": challenge,
    "POST /api/auth/sui": signIn,
    "POST /api/pilot": setName,
    "POST /api/run/start": startRun,
    "POST /api/run/fly": flyRun,
    "POST /api/run/finish": finishRun,
    "POST /api/run/demo": startDemo,
    "POST /api/run/seal": sealRun,
    "GET /api/run/onchain": runOnchain,
    "GET /api/run/file": runFile,
    "GET /api/runlog/flush": cronFlush,
    "GET /api/quests": getQuests,
    "POST /api/quests/pin": pinBadge,
    "GET /api/leaderboard": leaderboard,
    "GET /api/snapshot": takeSnapshot,
    "POST /api/snapshot": takeSnapshot,
    "GET /api/snapshots": listSnapshots,
    "GET /api/holder": holder,
    "GET /api/holder/tiers": holderTiers,
    "GET /api/yeti/image": yetiImage,
    "GET /api/ranks": ranks,
    "GET /api/prize": prizeInfo,
    "GET /api/prize/week": prizeWeek,
    "POST /api/prize/review": reviewRun,
    "GET /api/prize/trace": runTrace,
    "GET /api/health": health,
    "GET /api/ops/failed": opsFailed,
    "POST /api/ops/retry": opsRetry,
  };

  async function handle(req) {
    const url = new URL(req.url);
    const fn = routes[req.method + " " + url.pathname];
    if (!fn) return json({ error: "Not found" }, 404);
    try { const out = await fn(req); return out instanceof Response ? out : json(out); }
    catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      // the database not answering: a clear "try again", never a 500 (nothing half-done is kept, see finishRun)
      if (e && e.name === "StoreError") { console.error("store", e.message); return json({ error: "The game's database isn't answering right now. Try again in a minute." }, 503); }
      console.error(e);
      return json({ error: "Something went wrong" }, 500);
    }
  }

  return { handle };
}
