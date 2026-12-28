/// Space Surf's lifetime Yeti ranks, on Sui mainnet.
///
/// Each Mystic Yeti earns a rank by the metres it has flown in ranked Space Surf runs (Cruise and Cup). The rank is
/// kept here under the Yeti NFT's own object id, not its holder's address, so it belongs to the Yeti for life: when
/// the Yeti is sold or moved, its rank, metres and best run go with it to the new holder.
///
/// Only the game's referee address (the server that replays every run) records progress, and a Yeti's numbers can
/// only ever go up. Anyone can read them: rank_of, meters_of, runs_of, best_of.
module space_surf_rank::yeti_rank;

use std::string::{Self, String};
use sui::event;
use sui::table::{Self, Table};

const ENotRecorder: u64 = 1;
const EGoesDown: u64 = 2;
const ELengths: u64 = 3;

/// Rank thresholds in metres flown (the same as public/js/perks.js):
/// Cadet 0, Pilot 5 km, Ace 25 km, Captain 100 km, Commander 250 km, Legend 500 km
const THRESHOLDS: vector<u64> = vector[0, 5_000, 25_000, 100_000, 250_000, 500_000];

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
    best: u64,
    rank: u8,
}

public struct Recorded has copy, drop { yeti: ID, meters: u64, runs: u64, best: u64, rank: u8 }
public struct RankUp has copy, drop { yeti: ID, from: u8, to: u8, meters: u64 }

fun init(ctx: &mut TxContext) {
    transfer::share_object(YetiRanks { id: object::new(ctx), recorder: ctx.sender(), yetis: table::new(ctx), count: 0 });
    transfer::public_transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

/// The rank for this many metres (0 Cadet ... 5 Legend)
public fun rank_for(meters: u64): u8 {
    let t = THRESHOLDS;
    let mut r = 0u8;
    let mut i = 0;
    while (i < t.length()) {
        if (meters >= t[i]) r = (i as u8);
        i = i + 1;
    };
    r
}

public fun rank_name(rank: u8): String {
    let names = vector[b"Cadet", b"Pilot", b"Ace", b"Captain", b"Commander", b"Legend"];
    string::utf8(names[(rank as u64).min(names.length() - 1)])
}

/// Sets a Yeti's lifetime totals (the referee's running totals, never lower than before) and works out its rank
public fun record(ranks: &mut YetiRanks, yeti: ID, meters: u64, runs: u64, best: u64, ctx: &TxContext) {
    assert!(ctx.sender() == ranks.recorder, ENotRecorder);
    let rank = rank_for(meters);
    if (ranks.yetis.contains(yeti)) {
        let y = &mut ranks.yetis[yeti];
        assert!(meters >= y.meters && runs >= y.runs && best >= y.best, EGoesDown);
        let from = y.rank;
        y.meters = meters; y.runs = runs; y.best = best; y.rank = rank;
        if (rank > from) event::emit(RankUp { yeti, from, to: rank, meters });
    } else {
        ranks.yetis.add(yeti, Yeti { meters, runs, best, rank });
        ranks.count = ranks.count + 1;
        if (rank > 0) event::emit(RankUp { yeti, from: 0, to: rank, meters });
    };
    event::emit(Recorded { yeti, meters, runs, best, rank });
}

/// Several Yetis in one call
public fun record_many(ranks: &mut YetiRanks, yetis: vector<ID>, meters: vector<u64>, runs: vector<u64>, best: vector<u64>, ctx: &TxContext) {
    let n = yetis.length();
    assert!(meters.length() == n && runs.length() == n && best.length() == n, ELengths);
    let mut i = 0;
    while (i < n) {
        record(ranks, yetis[i], meters[i], runs[i], best[i], ctx);
        i = i + 1;
    };
}

public fun set_recorder(_: &AdminCap, ranks: &mut YetiRanks, recorder: address) { ranks.recorder = recorder; }

// ---- reads ----
public fun has(ranks: &YetiRanks, yeti: ID): bool { ranks.yetis.contains(yeti) }
public fun rank_of(ranks: &YetiRanks, yeti: ID): u8 { if (ranks.yetis.contains(yeti)) ranks.yetis[yeti].rank else 0 }
public fun meters_of(ranks: &YetiRanks, yeti: ID): u64 { if (ranks.yetis.contains(yeti)) ranks.yetis[yeti].meters else 0 }
public fun runs_of(ranks: &YetiRanks, yeti: ID): u64 { if (ranks.yetis.contains(yeti)) ranks.yetis[yeti].runs else 0 }
public fun best_of(ranks: &YetiRanks, yeti: ID): u64 { if (ranks.yetis.contains(yeti)) ranks.yetis[yeti].best else 0 }
public fun count(ranks: &YetiRanks): u64 { ranks.count }
public fun recorder(ranks: &YetiRanks): address { ranks.recorder }

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(ctx) }
