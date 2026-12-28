/// Space Surf's lifetime Yeti ranks, on Sui mainnet.
///
/// Each Mystic Yeti earns rank points from everything it does in ranked Space Surf runs (Cruise and Cup), not just how
/// far it flies: distance, near misses, Stardust, Golden Horns, boost cards, long runs, days flown and its best run.
/// The points give one of 35 lifetime roles, from Stowaway and Asteroid Chaser up to Galactic Legend and Mystic Yeti God.
///
/// The record is kept here under the Yeti NFT's own object id, not its holder's address, so it belongs to the Yeti for
/// life: when the Yeti is sold or moved, its rank and stats go with it to the new holder.
///
/// Only the game's referee address (the server that replays every run) records progress, and a Yeti's numbers can
/// only ever go up. Anyone can read them: rank_of, points_of, stats_of.
module space_surf_rank::yeti_rank;

use std::string::{Self, String};
use sui::event;
use sui::table::{Self, Table};

const ENotRecorder: u64 = 1;
const EGoesDown: u64 = 2;

/// Rank points needed for each of the 35 ranks (the same as public/js/perks.js RANK_AT)
const RANK_AT: vector<u64> = vector[0, 150, 190, 250, 310, 400, 520, 660, 840, 1100, 1400, 1750, 2250, 2900, 3700, 4750, 6100, 7800, 9950, 13000, 16500, 21000, 27000, 34500, 44000, 56000, 72000, 92000, 120000, 150000, 195000, 245000, 315000, 405000, 520000];
/// The 35 role names, lowest to highest (the same as public/js/perks.js NAMES)
const NAMES: vector<vector<u8>> = vector[b"Stowaway", b"Space Cadet", b"Launch Rookie", b"Stardust Collector", b"Asteroid Chaser", b"Rock Dodger", b"Speed Booster", b"Comet Rider", b"Near-Miss Ninja", b"Warp Jumper", b"Magnet Master", b"Nebula Runner", b"Meteor Chaser", b"Shield Bearer", b"Horn Hunter", b"Nova Blaster", b"Orbit Breaker", b"Slow-Mo Sage", b"Radar Ace", b"Void Walker", b"Star Surfer", b"Belt Breaker", b"Galactic Drifter", b"Deep Space Diver", b"Milky Way Cruiser", b"Warp Master", b"Supernova", b"Pulsar", b"Quasar", b"Black Hole Rider", b"Cosmic Titan", b"Frost Legend", b"Yeti Commander", b"Galactic Legend", b"Mystic Yeti God"];

/// Held by the publisher: changes the recorder address. Transfer it to hand over the role.
public struct AdminCap has key, store { id: UID }

public struct YetiRanks has key {
    id: UID,
    recorder: address,
    yetis: Table<ID, Yeti>,
    /// How many Yetis have a record
    count: u64,
}

/// One Yeti's lifetime record
public struct Yeti has store, copy, drop {
    meters: u64,
    runs: u64,
    long_runs: u64,
    best: u64,
    near_misses: u64,
    stardust: u64,
    horns: u64,
    cards: u64,
    days: u64,
    points: u64,
    rank: u8,
}

public struct Recorded has copy, drop { yeti: ID, points: u64, rank: u8 }
public struct RankUp has copy, drop { yeti: ID, from: u8, to: u8, points: u64 }

fun init(ctx: &mut TxContext) {
    transfer::share_object(YetiRanks { id: object::new(ctx), recorder: ctx.sender(), yetis: table::new(ctx), count: 0 });
    transfer::public_transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

/// Rank points from a Yeti's lifetime stats (the same formula as public/js/perks.js rankPoints)
public fun points_for(meters: u64, long_runs: u64, best: u64, near_misses: u64, stardust: u64, horns: u64, cards: u64, days: u64): u64 {
    meters / 10 + near_misses * 5 + stardust / 5 + horns * 20 + cards * 10 + long_runs * 20 + days * 50 + best / 10
}

/// The rank for this many points (0 Stowaway ... 34 Mystic Yeti God)
public fun rank_for(points: u64): u8 {
    let t = RANK_AT;
    let mut r = 0u8;
    let mut i = 0;
    while (i < t.length()) {
        if (points >= t[i]) r = (i as u8);
        i = i + 1;
    };
    r
}

/// The role's name: "Asteroid Chaser" and so on
public fun rank_name(rank: u8): String {
    let names = NAMES;
    string::utf8(names[(rank as u64).min(34)])
}

/// Sets a Yeti's lifetime stats (the referee's running totals, never lower than before) and works out its points and rank
public fun record(
    ranks: &mut YetiRanks, yeti: ID,
    meters: u64, runs: u64, long_runs: u64, best: u64, near_misses: u64, stardust: u64, horns: u64, cards: u64, days: u64,
    ctx: &TxContext,
) {
    assert!(ctx.sender() == ranks.recorder, ENotRecorder);
    let points = points_for(meters, long_runs, best, near_misses, stardust, horns, cards, days);
    let rank = rank_for(points);
    let next = Yeti { meters, runs, long_runs, best, near_misses, stardust, horns, cards, days, points, rank };
    let mut from = 0u8;
    if (ranks.yetis.contains(yeti)) {
        let y = &mut ranks.yetis[yeti];
        assert!(meters >= y.meters && runs >= y.runs && long_runs >= y.long_runs && best >= y.best && near_misses >= y.near_misses
            && stardust >= y.stardust && horns >= y.horns && cards >= y.cards && days >= y.days, EGoesDown);
        from = y.rank;
        *y = next;
    } else {
        ranks.yetis.add(yeti, next);
        ranks.count = ranks.count + 1;
    };
    if (rank > from) event::emit(RankUp { yeti, from, to: rank, points });
    event::emit(Recorded { yeti, points, rank });
}

public fun set_recorder(_: &AdminCap, ranks: &mut YetiRanks, recorder: address) { ranks.recorder = recorder; }

// ---- reads ----
public fun has(ranks: &YetiRanks, yeti: ID): bool { ranks.yetis.contains(yeti) }
public fun rank_of(ranks: &YetiRanks, yeti: ID): u8 { if (ranks.yetis.contains(yeti)) ranks.yetis[yeti].rank else 0 }
public fun points_of(ranks: &YetiRanks, yeti: ID): u64 { if (ranks.yetis.contains(yeti)) ranks.yetis[yeti].points else 0 }
public fun meters_of(ranks: &YetiRanks, yeti: ID): u64 { if (ranks.yetis.contains(yeti)) ranks.yetis[yeti].meters else 0 }
/// (meters, runs, long_runs, best, near_misses, stardust, horns, cards, days)
public fun stats_of(ranks: &YetiRanks, yeti: ID): (u64, u64, u64, u64, u64, u64, u64, u64, u64) {
    if (!ranks.yetis.contains(yeti)) return (0, 0, 0, 0, 0, 0, 0, 0, 0);
    let y = &ranks.yetis[yeti];
    (y.meters, y.runs, y.long_runs, y.best, y.near_misses, y.stardust, y.horns, y.cards, y.days)
}
public fun count(ranks: &YetiRanks): u64 { ranks.count }
public fun recorder(ranks: &YetiRanks): address { ranks.recorder }

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(ctx) }
