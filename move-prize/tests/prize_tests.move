#[test_only, allow(deprecated_usage, implicit_const_copy)]
module space_surf_prize::prize_tests;

use space_surf_prize::prize::{Self, Pool, PrizeAdmin};
use sui::clock::{Self, Clock};
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::test_scenario::{Self as ts, Scenario};

const ADMIN: address = @0xA;
const SPONSOR: address = @0xB;
const DAY: u64 = 86_400_000;
const FEE: u64 = 500;
const P: vector<address> = vector[@0x101, @0x102, @0x103, @0x104, @0x105, @0x106, @0x107, @0x108, @0x109, @0x110, @0x111];

fun p(i: u64): address { P[i] }
// Monday of week w, plus some hours
fun in_week(w: u64): u64 { (w * 7 - 3) * DAY + 5 * 3_600_000 }

// A pool with 1,000,000 from a sponsor and a run fee of 500
fun setup(): (Scenario, Clock) {
    let mut s = ts::begin(ADMIN);
    prize::create<SUI>(s.ctx());
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::set_run_fee(&admin, &mut pool, FEE);
    s.return_to_sender(admin);
    ts::return_shared(pool);
    s.next_tx(SPONSOR);
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::deposit(&mut pool, coin::mint_for_testing<SUI>(1_000_000, s.ctx()), s.ctx());
    ts::return_shared(pool);
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2900));
    (s, clk)
}

fun buy(s: &mut Scenario, clk: &Clock, who: address, times: u64) {
    let mut i = 0;
    while (i < times) {
        s.next_tx(who);
        let mut pool = s.take_shared<Pool<SUI>>();
        prize::buy_run(&mut pool, coin::mint_for_testing<SUI>(FEE, s.ctx()), clk, s.ctx());
        ts::return_shared(pool);
        i = i + 1;
    };
}

fun pay(s: &mut Scenario, clk: &mut Clock, week: u64, winners: vector<address>, sponsor: u64) {
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    if (clk.timestamp_ms() < in_week(week + 1)) clk.set_for_testing(in_week(week + 1));
    prize::pay_week(&admin, &mut pool, week, winners, sponsor, clk, s.ctx());
    s.return_to_sender(admin);
    ts::return_shared(pool);
}

fun balance_of(s: &mut Scenario, who: address): u64 {
    s.next_tx(who);
    let ids = ts::ids_for_address<Coin<SUI>>(who);
    let mut total = 0;
    ids.do!(|id| { let c = s.take_from_address_by_id<Coin<SUI>>(who, id); total = total + c.value(); ts::return_to_address(who, c); });
    total
}

#[test]
fun week_numbers_match_the_game() {
    assert!(prize::week_at(0) == 0);                      // Thu 1970-01-01
    assert!(prize::week_at(4 * DAY - 1) == 0);            // Sun 1970-01-04
    assert!(prize::week_at(4 * DAY) == 1);                // Mon 1970-01-05
    assert!(prize::week_at(in_week(2900)) == 2900);
}

#[test]
fun runs_are_counted_per_player_and_week() {
    let (mut s, clk) = setup();
    buy(&mut s, &clk, p(0), 3);
    buy(&mut s, &clk, p(1), 1);
    s.next_tx(ADMIN);
    let pool = s.take_shared<Pool<SUI>>();
    assert!(prize::week_runs(&pool, 2900) == 4 && prize::week_players(&pool, 2900) == 2);
    assert!(prize::week_fees(&pool, 2900) == 2000);
    assert!(prize::runs_of(&pool, 2900, p(0)) == 3 && prize::runs_of(&pool, 2900, p(1)) == 1 && prize::runs_of(&pool, 2900, p(2)) == 0);
    assert!(prize::run_fee(&pool) == FEE);
    ts::return_shared(pool); clk.destroy_for_testing(); s.end();
}

#[test]
fun the_top_10_share_the_sponsor_part_and_all_run_fees() {
    let (mut s, mut clk) = setup();
    let mut i = 0;
    while (i < 10) { buy(&mut s, &clk, p(i), 2); i = i + 1; };     // 20 runs: 10,000 in fees
    let winners = vector[p(0), p(1), p(2), p(3), p(4), p(5), p(6), p(7), p(8), p(9)];
    pay(&mut s, &mut clk, 2900, winners, 90_000);                  // + 90,000 sponsor = 100,000
    s.next_tx(ADMIN);
    let pool = s.take_shared<Pool<SUI>>();
    assert!(prize::sponsor_balance(&pool) == 910_000);
    assert!(prize::week_fees(&pool, 2900) == 0);
    assert!(prize::is_paid(&pool, 2900) && prize::total_paid(&pool) == 100_000);
    ts::return_shared(pool); clk.destroy_for_testing();
    assert!(balance_of(&mut s, p(0)) == 30_000);
    assert!(balance_of(&mut s, p(1)) == 20_000);
    assert!(balance_of(&mut s, p(2)) == 12_000);
    assert!(balance_of(&mut s, p(9)) == 4_000);
    s.end();
}

#[test]
fun fewer_winners_share_the_whole_prize() {
    let (mut s, mut clk) = setup();
    buy(&mut s, &clk, p(0), 1);
    buy(&mut s, &clk, p(1), 1);
    pay(&mut s, &mut clk, 2900, vector[p(0), p(1)], 1);            // 1,000 fees + 1 = 1,001
    clk.destroy_for_testing();
    // 30:20 of 1001 = 600.6 and 400.4: the dust goes to first place
    assert!(balance_of(&mut s, p(0)) == 601);
    assert!(balance_of(&mut s, p(1)) == 400);
    s.end();
}

#[test]
fun a_week_with_fees_only() {
    let (mut s, mut clk) = setup();
    buy(&mut s, &clk, p(3), 3);
    pay(&mut s, &mut clk, 2900, vector[p(3)], 0);
    clk.destroy_for_testing();
    assert!(balance_of(&mut s, p(3)) == 1500);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotAPlayer)]
fun the_prize_cannot_go_to_someone_who_did_not_buy_a_run() {
    let (mut s, mut clk) = setup();
    buy(&mut s, &clk, p(0), 1);
    pay(&mut s, &mut clk, 2900, vector[p(0), p(7)], 10);
    abort 0
}

#[test, expected_failure(abort_code = prize::ENotAPlayer)]
fun a_run_in_another_week_does_not_count() {
    let (mut s, mut clk) = setup();
    buy(&mut s, &clk, p(0), 1);                      // bought in week 2900
    pay(&mut s, &mut clk, 2901, vector[p(0)], 10);   // can't win week 2901
    abort 0
}

#[test, expected_failure(abort_code = prize::EWeekNotOver)]
fun a_week_cannot_be_paid_before_it_ends() {
    let (mut s, clk) = setup();
    buy(&mut s, &clk, p(0), 1);
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::pay_week(&admin, &mut pool, 2900, vector[p(0)], 10, &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EAlreadyPaid)]
fun a_week_is_paid_only_once() {
    let (mut s, mut clk) = setup();
    buy(&mut s, &clk, p(0), 1);
    pay(&mut s, &mut clk, 2900, vector[p(0)], 10);
    pay(&mut s, &mut clk, 2900, vector[p(0)], 10);
    abort 0
}

#[test, expected_failure(abort_code = prize::EPrizeClosed)]
fun prize_mode_is_closed_while_the_fee_is_0() {
    let mut s = ts::begin(ADMIN);
    prize::create<SUI>(s.ctx());
    s.next_tx(p(0));
    let mut pool = s.take_shared<Pool<SUI>>();
    let clk = clock::create_for_testing(s.ctx());
    prize::buy_run(&mut pool, coin::mint_for_testing<SUI>(1, s.ctx()), &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EWrongFee)]
fun a_run_needs_the_exact_fee() {
    let (mut s, clk) = setup();
    s.next_tx(p(0));
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::buy_run(&mut pool, coin::mint_for_testing<SUI>(FEE - 1, s.ctx()), &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EDuplicateWinner)]
fun no_winner_twice() {
    let (mut s, mut clk) = setup();
    buy(&mut s, &clk, p(0), 1);
    buy(&mut s, &clk, p(1), 1);
    pay(&mut s, &mut clk, 2900, vector[p(0), p(1), p(0)], 10);
    abort 0
}

#[test, expected_failure(abort_code = prize::ETooManyWinners)]
fun at_most_ten_winners() {
    let (mut s, mut clk) = setup();
    let mut i = 0;
    while (i < 11) { buy(&mut s, &clk, p(i), 1); i = i + 1; };
    pay(&mut s, &mut clk, 2900, P, 10);
    abort 0
}

#[test, expected_failure(abort_code = prize::ENotEnoughFunds)]
fun cannot_pay_more_than_the_sponsor_balance() {
    let (mut s, mut clk) = setup();
    buy(&mut s, &clk, p(0), 1);
    pay(&mut s, &mut clk, 2900, vector[p(0)], 1_000_001);
    abort 0
}

#[test, expected_failure(abort_code = prize::ENoWinners)]
fun a_prize_needs_winners() {
    let (mut s, mut clk) = setup();
    pay(&mut s, &mut clk, 2900, vector[], 10);
    abort 0
}

#[test, expected_failure(abort_code = prize::EWrongPool)]
fun an_admin_cap_works_only_on_its_own_pool() {
    let (mut s, clk) = setup();
    s.next_tx(ADMIN);
    prize::create<SUI>(s.ctx());   // a second pool and cap
    s.next_tx(ADMIN);
    let ids = ts::ids_for_sender<PrizeAdmin>(&s);
    let a1 = s.take_from_sender_by_id<PrizeAdmin>(ids[0]);
    let a2 = s.take_from_sender_by_id<PrizeAdmin>(ids[1]);
    let newest = ts::most_recent_id_shared<Pool<SUI>>().destroy_some();
    let mut pool = s.take_shared_by_id<Pool<SUI>>(newest);
    let other = if (prize::admin_pool(&a1) == newest) { s.return_to_sender(a1); a2 } else { s.return_to_sender(a2); a1 };
    prize::set_run_fee(&other, &mut pool, 1);
    clk.destroy_for_testing();
    abort 0
}

#[test]
fun sponsor_funds_can_be_withdrawn_but_not_run_fees() {
    let (mut s, clk) = setup();
    buy(&mut s, &clk, p(0), 2);
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let c = prize::withdraw(&admin, &mut pool, 1_000_000, s.ctx());
    assert!(c.value() == 1_000_000 && prize::sponsor_balance(&pool) == 0);
    assert!(prize::week_fees(&pool, 2900) == 1000);   // the run fees stay for the week's winners
    transfer::public_transfer(c, ADMIN);
    ts::return_shared(pool); s.return_to_sender(admin); clk.destroy_for_testing();
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotEnoughFunds)]
fun withdrawing_cannot_touch_run_fees() {
    let (mut s, clk) = setup();
    buy(&mut s, &clk, p(0), 2);
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let _c = prize::withdraw(&admin, &mut pool, 1_000_001, s.ctx());
    abort 0
}
