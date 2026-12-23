/// Space Surf's run log: every ranked run (Cruise and Cup), recorded on Sui.
///
/// The game server replays each run from its seed and the rocket's recorded path (the replay referee), stores the
/// run's full record on Walrus (seed and path included, so anyone can replay it), then records it here. Each record
/// is signed by the referee's ed25519 key and checked on-chain, so the log holds only runs the referee replayed;
/// anyone may relay a signed record, and each run can be recorded only once.
module space_surf_log::run_log;

use std::string::{Self, String};
use sui::bcs;
use sui::ed25519;
use sui::event;
use sui::table::{Self, Table};

const ENoReferee: u64 = 1;
const EBadSignature: u64 = 2;
const EWrongLog: u64 = 3;
const EAlreadyRecorded: u64 = 4;
const EBadRecord: u64 = 5;
const EBadKey: u64 = 6;

/// Every record starts with this, so a signature made for anything else can't be passed off as one
const PREFIX: vector<u8> = b"spacesurf:log:v1";
const MODE_CRUISE: u8 = 0;
const MODE_CUP: u8 = 1;
/// A demo run: a guest, judge or test flight. Replayed like any other, but not on the Ranks or in the Cup.
const MODE_DEMO: u8 = 2;

/// Held by the publisher: sets the referee key. Transfer it to hand over the role.
public struct AdminCap has key, store { id: UID }

public struct RunLog has key {
    id: UID,
    referee: vector<u8>,
    runs: u64,
    cruise_runs: u64,
    cup_runs: u64,
    demo_runs: u64,
    meters: u64,
    recorded: Table<vector<u8>, bool>,
}

/// One run, as the referee signs it (BCS, in this order; see server/runlog.mjs)
public struct Record has copy, drop {
    log: address,
    run_id: vector<u8>,
    player: address,
    mode: u8,
    week: u64,
    name: String,
    ship: String,
    meters: u64,
    near_misses: u64,
    points: u64,
    duration_ms: u64,
    steps: u64,
    stardust: u64,
    lives_used: u64,
    seed: vector<u8>,
    path_hash: vector<u8>,
    blob_id: String,
    finished_ms: u64,
}

/// Emitted for each recorded run: the public, permanent record (`number` counts runs from 1)
public struct RunRecorded has copy, drop {
    number: u64,
    run_id: vector<u8>,
    player: address,
    mode: u8,
    week: u64,
    name: String,
    ship: String,
    meters: u64,
    near_misses: u64,
    points: u64,
    duration_ms: u64,
    steps: u64,
    stardust: u64,
    lives_used: u64,
    seed: vector<u8>,
    path_hash: vector<u8>,
    blob_id: String,
    finished_ms: u64,
}

public struct RefereeSet has copy, drop { key: vector<u8> }

fun init(ctx: &mut TxContext) {
    transfer::share_object(RunLog { id: object::new(ctx), referee: vector[], runs: 0, cruise_runs: 0, cup_runs: 0, demo_runs: 0, meters: 0, recorded: table::new(ctx) });
    transfer::transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

public fun set_referee(_: &AdminCap, log: &mut RunLog, key: vector<u8>) {
    assert!(key.length() == 32, EBadKey);
    log.referee = key;
    event::emit(RefereeSet { key });
}

/// Records one run. `record` is the BCS bytes the referee signed and `signature` its ed25519 signature.
public fun record(log: &mut RunLog, record: vector<u8>, signature: vector<u8>) {
    let here = object::id_address(log);
    record_at(log, here, record, signature)
}

fun record_at(log: &mut RunLog, here: address, record: vector<u8>, signature: vector<u8>) {
    assert!(log.referee.length() == 32, ENoReferee);
    assert!(ed25519::ed25519_verify(&signature, &log.referee, &record), EBadSignature);
    let r = parse(record);
    assert!(r.log == here, EWrongLog);
    assert!(!log.recorded.contains(r.run_id), EAlreadyRecorded);
    log.recorded.add(r.run_id, true);
    log.runs = log.runs + 1;
    if (r.mode == MODE_CUP) log.cup_runs = log.cup_runs + 1
    else if (r.mode == MODE_DEMO) log.demo_runs = log.demo_runs + 1
    else log.cruise_runs = log.cruise_runs + 1;
    log.meters = log.meters + r.meters;
    let Record { log: _, run_id, player, mode, week, name, ship, meters, near_misses, points, duration_ms, steps, stardust, lives_used, seed, path_hash, blob_id, finished_ms } = r;
    event::emit(RunRecorded { number: log.runs, run_id, player, mode, week, name, ship, meters, near_misses, points, duration_ms, steps, stardust, lives_used, seed, path_hash, blob_id, finished_ms });
}

fun parse(bytes: vector<u8>): Record {
    let mut r = bcs::new(bytes);
    assert!(r.peel_vec_u8() == PREFIX, EBadRecord);
    let log = r.peel_address();
    let run_id = r.peel_vec_u8();
    assert!(run_id.length() >= 8 && run_id.length() <= 64, EBadRecord);
    let player = r.peel_address();
    let mode = r.peel_u8();
    assert!(mode == MODE_CRUISE || mode == MODE_CUP || mode == MODE_DEMO, EBadRecord);
    let week = r.peel_u64();
    let name = peel_string(&mut r, 32);
    let ship = peel_string(&mut r, 32);
    let meters = r.peel_u64();
    let near_misses = r.peel_u64();
    let points = r.peel_u64();
    let duration_ms = r.peel_u64();
    let steps = r.peel_u64();
    let stardust = r.peel_u64();
    let lives_used = r.peel_u64();
    let seed = r.peel_vec_u8();
    assert!(seed.length() <= 64, EBadRecord);
    let path_hash = r.peel_vec_u8();
    assert!(path_hash.length() <= 64, EBadRecord);
    let blob_id = peel_string(&mut r, 64);
    let finished_ms = r.peel_u64();
    assert!(r.into_remainder_bytes().is_empty(), EBadRecord);
    Record { log, run_id, player, mode, week, name, ship, meters, near_misses, points, duration_ms, steps, stardust, lives_used, seed, path_hash, blob_id, finished_ms }
}

fun peel_string(r: &mut bcs::BCS, max: u64): String {
    let b = r.peel_vec_u8();
    assert!(b.length() <= max, EBadRecord);
    let s = string::try_utf8(b);
    assert!(s.is_some(), EBadRecord);
    s.destroy_some()
}

// ---------------------------------------------------------------- reads

public fun referee(log: &RunLog): vector<u8> { log.referee }
public fun runs(log: &RunLog): u64 { log.runs }
public fun cruise_runs(log: &RunLog): u64 { log.cruise_runs }
public fun cup_runs(log: &RunLog): u64 { log.cup_runs }
public fun demo_runs(log: &RunLog): u64 { log.demo_runs }
public fun total_meters(log: &RunLog): u64 { log.meters }
public fun is_recorded(log: &RunLog, run_id: vector<u8>): bool { log.recorded.contains(run_id) }

#[test_only]
public fun new_for_testing(ctx: &mut TxContext): (RunLog, AdminCap) {
    (RunLog { id: object::new(ctx), referee: vector[], runs: 0, cruise_runs: 0, cup_runs: 0, demo_runs: 0, meters: 0, recorded: table::new(ctx) }, AdminCap { id: object::new(ctx) })
}
#[test_only]
/// As `record`, with the log's address given (the fixtures are signed for a fixed address)
public fun record_for_testing(log: &mut RunLog, here: address, record: vector<u8>, signature: vector<u8>) { record_at(log, here, record, signature) }
#[test_only]
public fun destroy_for_testing(log: RunLog, cap: AdminCap) {
    let RunLog { id, referee: _, runs: _, cruise_runs: _, cup_runs: _, demo_runs: _, meters: _, recorded } = log;
    recorded.drop(); id.delete();
    let AdminCap { id } = cap; id.delete();
}
