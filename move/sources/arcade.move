/// The on-chain side of Space Surf, a 3D space-dodge game.
///
/// The game runs in the browser. When a run ends, the Space Surf server (the "referee") checks that the run
/// was possible, stores the full run record on Walrus, and signs a ticket with its ed25519 key. The player
/// then submits that ticket from their own Sui wallet. This contract verifies the signature, makes sure the
/// ticket is for this Arcade and belongs to the sender, rejects replays, recomputes the points itself and
/// keeps the Ranks, personal bests, daily streaks, quests and badges. Each run's Walrus blob id is kept with
/// the pilot's best run and emitted in the RunSaved event.
module space_surf::arcade;

use space_surf::badges;
use std::string::{Self, String};
use sui::bcs;
use sui::clock::Clock;
use sui::ed25519;
use sui::event;
use sui::table::{Self, Table};
use sui::vec_map::{Self, VecMap};

// ---------------------------------------------------------------- constants

const NEAR_MISS_POINTS: u64 = 50; // points per near miss, same as the game
const MAX_METERS: u64 = 10_000_000; // sanity ceiling for one run
const BOARD_SIZE: u64 = 100; // pilots kept on the on-chain Ranks
const DAY_MS: u64 = 86_400_000;
const TICKET_PREFIX: vector<u8> = b"spacesurf:v1";
const NO_TIER: u64 = 18446744073709551615;

// ---------------------------------------------------------------- errors

const EPaused: u64 = 1;
const ENoReferee: u64 = 2;
const EBadSignature: u64 = 3;
const EWrongArcade: u64 = 4;
const EWrongPlayer: u64 = 5;
const EAlreadySubmitted: u64 = 6;
const ETooManyNearMisses: u64 = 7;
const EBadTicket: u64 = 8;
const EBadName: u64 = 9;
const ENameTaken: u64 = 10;
const EBadKey: u64 = 11;

// ---------------------------------------------------------------- objects

/// Held by the deployer. Sets the referee key and can pause submissions. Transfer it to hand over the role.
public struct AdminCap has key, store { id: UID }

/// The one shared game object: Ranks, pilots, names and used run ids.
public struct Arcade has key {
    id: UID,
    referee: vector<u8>, // ed25519 public key of the Space Surf server (32 bytes)
    paused: bool,
    pilots: Table<address, Pilot>,
    names: Table<String, address>, // lowercase name -> owner
    used: Table<vector<u8>, bool>, // run ids already submitted
    board: vector<Entry>, // best first, at most BOARD_SIZE
    pilot_count: u64,
    total_runs: u64,
    total_meters: u64,
    total_quests: u64,
}

/// One row of the Ranks. Kept inside Arcade so a single object read shows the whole board.
public struct Entry has copy, drop, store {
    pilot: address,
    name: String,
    ship: String, // "rocket", or "yeti<number>" for a Mystic Yeti
    points: u64,
    meters: u64,
    blob_id: String, // Walrus blob with the full record of this run ("" if it couldn't be stored)
}

/// One player's on-chain record.
public struct Pilot has store {
    name: String,
    best: u64, // best points in one run
    best_meters: u64,
    best_blob: String, // Walrus blob id of the best run
    runs: u64,
    meters: u64, // total metres flown
    near_misses: u64,
    streak: u64, // days in a row with at least one saved run
    best_streak: u64,
    last_day: u64, // UTC day number of the last run
    last_ship: String,
    best_rank: u64, // best position ever reached on the Ranks (1 is top), 0 if never ranked
    quests: Table<String, String>, // quest id -> badge family, each counted once
    days: Table<u64, bool>, // UTC day numbers flown
    values: VecMap<String, u64>, // badge id -> the value its tier is worked out from
}

/// A badge a pilot holds: its tier (0 Bronze .. 3 Platinum) and the value behind it.
public struct Badge has copy, drop, store {
    id: String,
    name: String,
    tier: u8,
    value: u64,
}

public struct QuestDone has copy, drop {
    id: String,
    family: String,
}

/// The fields the referee signs, BCS-encoded in this order (see server/ticket.mjs).
public struct Ticket has copy, drop {
    arcade: address,
    player: address,
    run_id: vector<u8>,
    meters: u64,
    near_misses: u64,
    ship: String,
    lives_used: u64,
    zone: u64,
    day: u64,
    quest_streak: u64,
    days: vector<u64>,
    quests: vector<QuestDone>,
    blob_id: String,
}

// ---------------------------------------------------------------- events

public struct RunSaved has copy, drop {
    pilot: address,
    run_id: vector<u8>,
    meters: u64,
    near_misses: u64,
    points: u64,
    new_quests: u64,
    blob_id: String,
}

public struct NameSet has copy, drop {
    pilot: address,
    name: String,
}

public struct RefereeSet has copy, drop {
    key: vector<u8>,
}

// ---------------------------------------------------------------- setup and admin

fun init(ctx: &mut TxContext) {
    transfer::share_object(new_arcade(ctx));
    transfer::transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

fun new_arcade(ctx: &mut TxContext): Arcade {
    Arcade {
        id: object::new(ctx),
        referee: vector[],
        paused: false,
        pilots: table::new(ctx),
        names: table::new(ctx),
        used: table::new(ctx),
        board: vector[],
        pilot_count: 0,
        total_runs: 0,
        total_meters: 0,
        total_quests: 0,
    }
}

/// Sets the server's ed25519 public key (32 bytes). Runs can be saved once this is set.
public fun set_referee(_: &AdminCap, arcade: &mut Arcade, key: vector<u8>) {
    assert!(key.length() == 32, EBadKey);
    arcade.referee = key;
    event::emit(RefereeSet { key });
}

/// Stops or restarts score submissions (for emergencies).
public fun set_paused(_: &AdminCap, arcade: &mut Arcade, paused: bool) {
    arcade.paused = paused;
}

// ---------------------------------------------------------------- players

/// Gives the sender a pilot name: 3 to 16 letters, digits or _, starting with a letter, unique ignoring case.
public fun set_name(arcade: &mut Arcade, name: String, ctx: &mut TxContext) {
    let sender = ctx.sender();
    assert!(valid_name(name.as_bytes()), EBadName);
    let key = lower(&name);
    if (arcade.names.contains(key)) {
        assert!(*arcade.names.borrow(key) == sender, ENameTaken);
    } else {
        arcade.names.add(key, sender);
    };
    get_or_new(arcade, sender, ctx);
    let old = arcade.pilots.borrow(sender).name;
    if (!old.is_empty()) {
        let old_key = lower(&old);
        if (old_key != key) { arcade.names.remove(old_key); };
    };
    arcade.pilots.borrow_mut(sender).name = name;
    // keep the Ranks row in step
    let mut i = 0;
    while (i < arcade.board.length()) {
        let e = &mut arcade.board[i];
        if (e.pilot == sender) { e.name = name; break };
        i = i + 1;
    };
    event::emit(NameSet { pilot: sender, name });
}

/// Records a run. `ticket` is the BCS bytes the referee signed and `signature` its ed25519 signature.
/// Returns the points the run is worth.
public fun submit_run(
    arcade: &mut Arcade,
    ticket: vector<u8>,
    signature: vector<u8>,
    clock: &Clock,
    ctx: &mut TxContext,
): u64 {
    let here = object::id_address(arcade);
    submit(arcade, here, ticket, signature, clock.timestamp_ms() / DAY_MS, ctx)
}

fun submit(
    arcade: &mut Arcade,
    here: address,
    ticket: vector<u8>,
    signature: vector<u8>,
    today: u64,
    ctx: &mut TxContext,
): u64 {
    assert!(!arcade.paused, EPaused);
    assert!(arcade.referee.length() == 32, ENoReferee);
    assert!(ed25519::ed25519_verify(&signature, &arcade.referee, &ticket), EBadSignature);
    let t = parse_ticket(ticket);
    let sender = ctx.sender();
    assert!(t.arcade == here, EWrongArcade);
    assert!(t.player == sender, EWrongPlayer);
    assert!(!arcade.used.contains(t.run_id), EAlreadySubmitted);
    assert!(t.near_misses <= max_near_misses(t.meters), ETooManyNearMisses);
    arcade.used.add(t.run_id, true);

    let points = points(t.meters, t.near_misses);
    get_or_new(arcade, sender, ctx);
    let (is_best, name) = {
        let p = arcade.pilots.borrow_mut(sender);
        p.runs = p.runs + 1;
        p.meters = p.meters + t.meters;
        p.near_misses = p.near_misses + t.near_misses;
        p.last_ship = t.ship;
        update_streak(p, today);
        let is_best = points > p.best;
        if (is_best) {
            p.best = points;
            p.best_meters = t.meters;
            p.best_blob = t.blob_id;
        };
        (is_best, p.name)
    };
    if (is_best) {
        place_on_board(arcade, Entry { pilot: sender, name, ship: t.ship, points, meters: t.meters, blob_id: t.blob_id });
    };
    arcade.total_runs = arcade.total_runs + 1;
    arcade.total_meters = arcade.total_meters + t.meters;

    // Season quests and badges
    let rank = rank_of(arcade, sender);
    let new_quests = {
        let p = arcade.pilots.borrow_mut(sender);
        let mut days = t.days;
        days.push_back(t.day);
        record_days(p, days);
        let n = record_quests(p, &t.quests);
        raise(p, b"streak", t.quest_streak);
        record_feats(p, t.meters, t.near_misses, t.lives_used, t.zone);
        if (rank > 0 && (p.best_rank == 0 || rank < p.best_rank)) { p.best_rank = rank; };
        n
    };
    arcade.total_quests = arcade.total_quests + new_quests;

    event::emit(RunSaved {
        pilot: sender,
        run_id: t.run_id,
        meters: t.meters,
        near_misses: t.near_misses,
        points,
        new_quests,
        blob_id: t.blob_id,
    });
    points
}

// ---------------------------------------------------------------- reads

/// The game's scoring rule: 1 per metre plus 50 per near miss.
public fun points(meters: u64, near_misses: u64): u64 { meters + NEAR_MISS_POINTS * near_misses }

/// The most near misses a run of this length can have (same rule as the server).
public fun max_near_misses(meters: u64): u64 { meters / 5 + 3 }

public fun board(arcade: &Arcade): &vector<Entry> { &arcade.board }
public fun referee(arcade: &Arcade): vector<u8> { arcade.referee }
public fun paused(arcade: &Arcade): bool { arcade.paused }
public fun pilot_count(arcade: &Arcade): u64 { arcade.pilot_count }
public fun total_runs(arcade: &Arcade): u64 { arcade.total_runs }

/// A player's position on the Ranks (1 is top), or 0 if not in the top BOARD_SIZE.
public fun rank_of(arcade: &Arcade, addr: address): u64 {
    let mut i = 0;
    while (i < arcade.board.length()) {
        if (arcade.board[i].pilot == addr) return i + 1;
        i = i + 1;
    };
    0
}

public fun best_of(arcade: &Arcade, addr: address): u64 {
    if (arcade.pilots.contains(addr)) arcade.pilots.borrow(addr).best else 0
}

public fun best_blob_of(arcade: &Arcade, addr: address): String {
    if (arcade.pilots.contains(addr)) arcade.pilots.borrow(addr).best_blob else string::utf8(b"")
}

public fun streak_of(arcade: &Arcade, addr: address): u64 {
    if (arcade.pilots.contains(addr)) arcade.pilots.borrow(addr).streak else 0
}

public fun runs_of(arcade: &Arcade, addr: address): u64 {
    if (arcade.pilots.contains(addr)) arcade.pilots.borrow(addr).runs else 0
}

public fun meters_of(arcade: &Arcade, addr: address): u64 {
    if (arcade.pilots.contains(addr)) arcade.pilots.borrow(addr).meters else 0
}

public fun name_of(arcade: &Arcade, addr: address): String {
    if (arcade.pilots.contains(addr)) arcade.pilots.borrow(addr).name else string::utf8(b"")
}

public fun quests_done_of(arcade: &Arcade, addr: address): u64 {
    if (arcade.pilots.contains(addr)) arcade.pilots.borrow(addr).quests.length() else 0
}

/// The badges a pilot holds, in the game's order.
public fun badges_of(arcade: &Arcade, addr: address): vector<Badge> {
    let mut out = vector[];
    if (!arcade.pilots.contains(addr)) return out;
    let p = arcade.pilots.borrow(addr);
    let defs = badges::all();
    let mut i = 0;
    while (i < defs.length()) {
        let d = &defs[i];
        let id = badges::id(d);
        let v = if (id == b"chain") p.runs else if (id == b"topgun") p.best_rank else value(p, id);
        let t = tier_for(d, v);
        if (t != NO_TIER) {
            out.push_back(Badge { id: string::utf8(id), name: string::utf8(badges::name(d)), tier: (t as u8), value: v });
        };
        i = i + 1;
    };
    out
}

public fun entry_pilot(e: &Entry): address { e.pilot }
public fun entry_points(e: &Entry): u64 { e.points }
public fun entry_name(e: &Entry): String { e.name }
public fun entry_blob(e: &Entry): String { e.blob_id }
public fun badge_id(b: &Badge): String { b.id }
public fun badge_tier(b: &Badge): u8 { b.tier }

// ---------------------------------------------------------------- ticket

fun parse_ticket(bytes: vector<u8>): Ticket {
    let mut r = bcs::new(bytes);
    assert!(r.peel_vec_u8() == TICKET_PREFIX, EBadTicket);
    let arcade = r.peel_address();
    let player = r.peel_address();
    let run_id = r.peel_vec_u8();
    assert!(run_id.length() >= 8 && run_id.length() <= 64, EBadTicket);
    let meters = r.peel_u64();
    assert!(meters <= MAX_METERS, EBadTicket);
    let near_misses = r.peel_u64();
    let ship = peel_string(&mut r, 16);
    assert!(!ship.is_empty(), EBadTicket);
    let lives_used = r.peel_u64();
    assert!(lives_used <= 99, EBadTicket);
    let zone = r.peel_u64();
    assert!(zone >= 1 && zone <= 1000, EBadTicket);
    let day = r.peel_u64();
    let quest_streak = r.peel_u64();
    let days = r.peel_vec_u64();
    assert!(days.length() <= 7, EBadTicket);
    let mut i = 0;
    while (i < days.length()) {
        let d = days[i];
        assert!(d <= day && d + 7 > day, EBadTicket);
        i = i + 1;
    };
    let n = r.peel_vec_length();
    assert!(n <= 40, EBadTicket);
    let mut quests = vector[];
    let mut j = 0;
    while (j < n) {
        let id = peel_string(&mut r, 40);
        let family = peel_string(&mut r, 16);
        quests.push_back(QuestDone { id, family });
        j = j + 1;
    };
    let blob_id = peel_string(&mut r, 64);
    assert!(r.into_remainder_bytes().is_empty(), EBadTicket);
    Ticket { arcade, player, run_id, meters, near_misses, ship, lives_used, zone, day, quest_streak, days, quests, blob_id }
}

fun peel_string(r: &mut bcs::BCS, max: u64): String {
    let b = r.peel_vec_u8();
    assert!(b.length() <= max, EBadTicket);
    string::utf8(b)
}

// ---------------------------------------------------------------- helpers

fun get_or_new(arcade: &mut Arcade, addr: address, ctx: &mut TxContext) {
    if (arcade.pilots.contains(addr)) return;
    arcade.pilots.add(addr, Pilot {
        name: string::utf8(b""),
        best: 0,
        best_meters: 0,
        best_blob: string::utf8(b""),
        runs: 0,
        meters: 0,
        near_misses: 0,
        streak: 0,
        best_streak: 0,
        last_day: 0,
        last_ship: string::utf8(b""),
        best_rank: 0,
        quests: table::new(ctx),
        days: table::new(ctx),
        values: vec_map::empty(),
    });
    arcade.pilot_count = arcade.pilot_count + 1;
}

/// Puts a pilot's new best on the Ranks: drops their old row, inserts best-first (earlier entry wins a tie),
/// and keeps at most BOARD_SIZE rows.
fun place_on_board(arcade: &mut Arcade, e: Entry) {
    let board = &mut arcade.board;
    let mut i = 0;
    while (i < board.length()) {
        if (board[i].pilot == e.pilot) { board.remove(i); break };
        i = i + 1;
    };
    let mut at = 0;
    while (at < board.length() && board[at].points >= e.points) at = at + 1;
    if (at >= BOARD_SIZE) return;
    board.insert(e, at);
    if (board.length() > BOARD_SIZE) { board.pop_back(); };
}

fun update_streak(p: &mut Pilot, day: u64) {
    if (p.streak > 0 && day == p.last_day) {
        // already counted today
    } else if (p.streak > 0 && day == p.last_day + 1) {
        p.streak = p.streak + 1;
    } else {
        p.streak = 1;
    };
    p.last_day = day;
    if (p.streak > p.best_streak) p.best_streak = p.streak;
}

fun value(p: &Pilot, id: vector<u8>): u64 {
    let k = string::utf8(id);
    if (p.values.contains(&k)) *p.values.get(&k) else 0
}

fun set_value(p: &mut Pilot, id: vector<u8>, v: u64) {
    let k = string::utf8(id);
    if (p.values.contains(&k)) { *p.values.get_mut(&k) = v; } else { p.values.insert(k, v); };
}

fun raise(p: &mut Pilot, id: vector<u8>, v: u64) {
    if (v > value(p, id)) set_value(p, id, v);
}

/// The month badge id for a UTC day number ("m202612"), or empty outside the season.
fun month_badge(day: u64): vector<u8> {
    let start = badges::season_start_day();
    if (day < start || day >= start + badges::season_days()) return vector[];
    let months = badges::months();
    let mut i = months.length();
    while (i > 0) {
        i = i - 1;
        if (day >= badges::month_start(&months[i])) return badges::month_id(&months[i]);
    };
    vector[]
}

/// Counts each new day flown toward its month badge, and each new month toward Full Season.
fun record_days(p: &mut Pilot, days: vector<u64>) {
    let mut i = 0;
    while (i < days.length()) {
        let d = days[i];
        if (!p.days.contains(d)) {
            p.days.add(d, true);
            let m = month_badge(d);
            if (!m.is_empty()) {
                let n = value(p, m) + 1;
                set_value(p, m, n);
                if (n == 1) { let s = value(p, b"season") + 1; set_value(p, b"season", s); };
            };
        };
        i = i + 1;
    };
}

/// Counts each quest once toward its family badge. Returns how many were new.
fun record_quests(p: &mut Pilot, quests: &vector<QuestDone>): u64 {
    let defs = badges::all();
    let mut added = 0;
    let mut i = 0;
    while (i < quests.length()) {
        let q = &quests[i];
        if (is_family(&defs, *q.family.as_bytes()) && !p.quests.contains(q.id)) {
            p.quests.add(q.id, q.family);
            let f = *q.family.as_bytes();
            let n = value(p, f) + 1;
            set_value(p, f, n);
            added = added + 1;
        };
        i = i + 1;
    };
    added
}

fun is_family(defs: &vector<badges::BadgeDef>, id: vector<u8>): bool {
    let mut i = 0;
    while (i < defs.length()) {
        let d = &defs[i];
        if (badges::id(d) == id) return badges::kind(d) == badges::kind_family();
        i = i + 1;
    };
    false
}

/// Keeps the best single-run values (the same rules as runFeats in quests.js).
fun record_feats(p: &mut Pilot, meters: u64, near_misses: u64, lives_used: u64, zone: u64) {
    raise(p, b"graze", near_misses);
    if (lives_used == 0) raise(p, b"ghost", meters);
    if (meters >= 1000) raise(p, b"hairs", near_misses * 1000 / meters);
    raise(p, b"explorer", if (zone > 5) 5 else zone);
    if (zone > 5) raise(p, b"looper", zone);
}

/// The tier a value reaches for a badge (0 Bronze .. 3 Platinum), or NO_TIER if none.
fun tier_for(d: &badges::BadgeDef, v: u64): u64 {
    let steps = badges::steps(d);
    let lower = badges::lower(d);
    let mut t = 0;
    let mut i = 0;
    while (i < steps.length()) {
        let n = steps[i];
        if ((lower && v > 0 && v <= n) || (!lower && v >= n)) t = t + 1;
        i = i + 1;
    };
    if (t == 0) NO_TIER else t - 1
}

fun valid_name(b: &vector<u8>): bool {
    let n = b.length();
    if (n < 3 || n > 16) return false;
    if (!is_letter(b[0])) return false;
    let mut i = 1;
    while (i < n) {
        let c = b[i];
        if (!(is_letter(c) || (c >= 48 && c <= 57) || c == 95)) return false;
        i = i + 1;
    };
    true
}

fun is_letter(c: u8): bool { (c >= 65 && c <= 90) || (c >= 97 && c <= 122) }

fun lower(s: &String): String {
    let b = s.as_bytes();
    let mut out = vector[];
    let mut i = 0;
    while (i < b.length()) {
        let c = b[i];
        out.push_back(if (c >= 65 && c <= 90) c + 32 else c);
        i = i + 1;
    };
    string::utf8(out)
}

// ---------------------------------------------------------------- tests

#[test_only]
public fun new_for_testing(ctx: &mut TxContext): (Arcade, AdminCap) {
    (new_arcade(ctx), AdminCap { id: object::new(ctx) })
}

#[test_only]
public fun share_for_testing(arcade: Arcade) { transfer::share_object(arcade) }

#[test_only]
public fun destroy_cap_for_testing(cap: AdminCap) { let AdminCap { id } = cap; id.delete(); }

/// Runs submit_run's checks with a fixed Arcade address and day, so tests can use pre-signed fixture tickets.
#[test_only]
public fun submit_for_testing(
    arcade: &mut Arcade,
    here: address,
    ticket: vector<u8>,
    signature: vector<u8>,
    today: u64,
    ctx: &mut TxContext,
): u64 {
    submit(arcade, here, ticket, signature, today, ctx)
}
