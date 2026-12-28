#[test_only]
module space_surf_rank::yeti_rank_tests;

use space_surf_rank::yeti_rank::{Self, YetiRanks, AdminCap};
use sui::test_scenario as ts;

const REF: address = @0xA;
const HOLDER2: address = @0xB;

fun yeti(n: u64): ID { object::id_from_address(sui::address::from_u256((n as u256))) }

#[test]
fun ranks_follow_the_yeti_and_only_go_up() {
    let mut s = ts::begin(REF);
    yeti_rank::init_for_testing(s.ctx());
    s.next_tx(REF);
    let mut r = s.take_shared<YetiRanks>();
    assert!(yeti_rank::rank_of(&r, yeti(1)) == 0);
    yeti_rank::record(&mut r, yeti(1), 4_999, 3, 2_000, s.ctx());
    assert!(yeti_rank::rank_of(&r, yeti(1)) == 0);
    yeti_rank::record(&mut r, yeti(1), 26_000, 9, 6_000, s.ctx());
    assert!(yeti_rank::rank_of(&r, yeti(1)) == 2);   // Ace
    assert!(yeti_rank::meters_of(&r, yeti(1)) == 26_000);
    yeti_rank::record_many(&mut r, vector[yeti(2), yeti(3)], vector[600_000, 100], vector[90, 1], vector[9_000, 100], s.ctx());
    assert!(yeti_rank::rank_of(&r, yeti(2)) == 5);   // Legend
    assert!(yeti_rank::count(&r) == 3);
    assert!(yeti_rank::rank_name(5) == std::string::utf8(b"Legend"));
    ts::return_shared(r);
    s.end();
}

#[test, expected_failure(abort_code = yeti_rank::ENotRecorder)]
fun only_the_recorder_writes() {
    let mut s = ts::begin(REF);
    yeti_rank::init_for_testing(s.ctx());
    s.next_tx(HOLDER2);
    let mut r = s.take_shared<YetiRanks>();
    yeti_rank::record(&mut r, yeti(1), 999_999, 1, 1, s.ctx());
    ts::return_shared(r);
    s.end();
}

#[test, expected_failure(abort_code = yeti_rank::EGoesDown)]
fun numbers_never_go_down() {
    let mut s = ts::begin(REF);
    yeti_rank::init_for_testing(s.ctx());
    s.next_tx(REF);
    let mut r = s.take_shared<YetiRanks>();
    yeti_rank::record(&mut r, yeti(1), 30_000, 5, 5_000, s.ctx());
    yeti_rank::record(&mut r, yeti(1), 10, 5, 5_000, s.ctx());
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
    yeti_rank::set_recorder(&cap, &mut r, HOLDER2);
    assert!(yeti_rank::recorder(&r) == HOLDER2);
    s.return_to_sender(cap);
    ts::return_shared(r);
    s.next_tx(HOLDER2);
    let mut r = s.take_shared<YetiRanks>();
    yeti_rank::record(&mut r, yeti(7), 5_000, 1, 5_000, s.ctx());
    assert!(yeti_rank::rank_of(&r, yeti(7)) == 1);
    ts::return_shared(r);
    s.end();
}
