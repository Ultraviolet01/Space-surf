#[test_only]
module space_surf_rank::yeti_rank_tests;

use space_surf_rank::yeti_rank::{Self, YetiRanks, AdminCap};
use std::string::utf8;
use sui::test_scenario as ts;

const REF: address = @0xA;
const OTHER: address = @0xB;

fun yeti(n: u64): ID { object::id_from_address(sui::address::from_u256((n as u256))) }

#[test]
fun points_come_from_everything_not_just_distance() {
    // the same numbers as public/js/perks.js gives (test/server.test.mjs checks the JS side)
    assert!(yeti_rank::points_for(2000, 1, 2000, 20, 150, 1, 3, 1) == 650);
    // no distance at all, but near misses, cards and days still count
    assert!(yeti_rank::points_for(0, 0, 0, 10, 0, 0, 2, 1) == 120);
    assert!(yeti_rank::rank_for(0) == 0 && yeti_rank::rank_for(149) == 0 && yeti_rank::rank_for(150) == 1);
    assert!(yeti_rank::rank_for(650) == 6);   // Speed Booster
    assert!(yeti_rank::rank_for(520_000) == 34 && yeti_rank::rank_for(9_999_999) == 34);
    assert!(yeti_rank::rank_name(0) == utf8(b"Stowaway"));
    assert!(yeti_rank::rank_name(4) == utf8(b"Asteroid Chaser"));
    assert!(yeti_rank::rank_name(6) == utf8(b"Speed Booster"));
    assert!(yeti_rank::rank_name(34) == utf8(b"Mystic Yeti God"));
}

#[test]
fun ranks_follow_the_yeti_and_only_go_up() {
    let mut s = ts::begin(REF);
    yeti_rank::init_for_testing(s.ctx());
    s.next_tx(REF);
    let mut r = s.take_shared<YetiRanks>();
    assert!(yeti_rank::rank_of(&r, yeti(1)) == 0);
    yeti_rank::record(&mut r, yeti(1), 2000, 1, 1, 2000, 20, 150, 1, 3, 1, s.ctx());
    assert!(yeti_rank::points_of(&r, yeti(1)) == 650 && yeti_rank::rank_of(&r, yeti(1)) == 6);
    yeti_rank::record(&mut r, yeti(1), 9000, 5, 4, 3000, 90, 600, 3, 12, 3, s.ctx());
    assert!(yeti_rank::rank_of(&r, yeti(1)) > 6);
    let (m, runs, _, best, _, _, _, _, days) = yeti_rank::stats_of(&r, yeti(1));
    assert!(m == 9000 && runs == 5 && best == 3000 && days == 3);
    yeti_rank::record(&mut r, yeti(2), 1, 1, 0, 1, 0, 0, 0, 0, 1, s.ctx());
    assert!(yeti_rank::count(&r) == 2);
    ts::return_shared(r);
    s.end();
}

#[test, expected_failure(abort_code = yeti_rank::ENotRecorder)]
fun only_the_recorder_writes() {
    let mut s = ts::begin(REF);
    yeti_rank::init_for_testing(s.ctx());
    s.next_tx(OTHER);
    let mut r = s.take_shared<YetiRanks>();
    yeti_rank::record(&mut r, yeti(1), 999_999, 1, 1, 1, 1, 1, 1, 1, 1, s.ctx());
    ts::return_shared(r);
    s.end();
}

#[test, expected_failure(abort_code = yeti_rank::EGoesDown)]
fun numbers_never_go_down() {
    let mut s = ts::begin(REF);
    yeti_rank::init_for_testing(s.ctx());
    s.next_tx(REF);
    let mut r = s.take_shared<YetiRanks>();
    yeti_rank::record(&mut r, yeti(1), 30_000, 5, 5, 5_000, 50, 10, 1, 4, 3, s.ctx());
    yeti_rank::record(&mut r, yeti(1), 30_000, 5, 5, 5_000, 49, 10, 1, 4, 3, s.ctx());
    ts::return_shared(r);
    s.end();
}

#[test]
fun admin_can_hand_over_the_recorder() {
    let mut s = ts::begin(REF);
    yeti_rank::init_for_testing(s.ctx());
    s.next_tx(REF);
    let mut r = s.take_shared<YetiRanks>();
    let cap = s.take_from_sender<AdminCap>();
    yeti_rank::set_recorder(&cap, &mut r, OTHER);
    assert!(yeti_rank::recorder(&r) == OTHER);
    s.return_to_sender(cap);
    ts::return_shared(r);
    s.next_tx(OTHER);
    let mut r = s.take_shared<YetiRanks>();
    yeti_rank::record(&mut r, yeti(7), 1500, 1, 1, 1500, 0, 0, 0, 0, 1, s.ctx());
    assert!(yeti_rank::rank_of(&r, yeti(7)) == 4);   // 150 + 20 + 50 + 150 = 370 points: Asteroid Chaser
    ts::return_shared(r);
    s.end();
}
