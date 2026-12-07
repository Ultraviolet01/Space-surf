#[allow(deprecated_usage)]
#[test_only]
module space_surf_prize::prize_tests;

use space_surf_prize::prize::{Self, Pool, PrizeAdmin};
use sui::clock;
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::test_scenario::{Self as ts, Scenario};

const ADMIN: address = @0xA;
const SPONSOR: address = @0xB;
const DAY: u64 = 86_400_000;
const P: vector<address> = vector[@0x101, @0x102, @0x103, @0x104, @0x105, @0x106, @0x107, @0x108, @0x109, @0x110, @0x111];

fun p(i: u64): address { P[i] }
// Monday of week w, plus some hours
fun in_week(w: u64): u64 { (w * 7 - 3) * DAY + 5 * 3_600_000 }

fun setup(): Scenario {
    let mut s = ts::begin(ADMIN);
    prize::create<SUI>(s.ctx());
    s.next_tx(SPONSOR);
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::deposit(&mut pool, coin::mint_for_testing<SUI>(1_000_000, s.ctx()), s.ctx());
    ts::return_shared(pool);
    s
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
fun pays_the_open_prize_to_the_top_10_by_place() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2901));
    let winners = vector[p(0), p(1), p(2), p(3), p(4), p(5), p(6), p(7), p(8), p(9)];
    prize::pay_week(&admin, &mut pool, 2900, winners, 100_000, vector[], &clk, s.ctx());
    assert!(prize::sponsor_balance(&pool) == 900_000);
    assert!(prize::is_paid(&pool, 2900));
    assert!(prize::total_paid(&pool) == 100_000);
    ts::return_shared(pool); s.return_to_sender(admin); clk.destroy_for_testing();
    assert!(balance_of(&mut s, p(0)) == 30_000);
    assert!(balance_of(&mut s, p(1)) == 20_000);
    assert!(balance_of(&mut s, p(2)) == 12_000);
    assert!(balance_of(&mut s, p(9)) == 4_000);
    s.end();
}

#[test]
fun fewer_winners_share_the_whole_prize() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2901));
    prize::pay_week(&admin, &mut pool, 2900, vector[p(0), p(1)], 1001, vector[], &clk, s.ctx());
    ts::return_shared(pool); s.return_to_sender(admin); clk.destroy_for_testing();
    // 30:20 of 1001 = 600.6 and 400.4: the dust goes to first place
    assert!(balance_of(&mut s, p(0)) == 601);
    assert!(balance_of(&mut s, p(1)) == 400);
    s.end();
}

#[test]
fun entry_fees_go_only_to_entrants() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::set_entry_fee(&admin, &mut pool, 500);
    ts::return_shared(pool);
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2900));
    let mut i = 0;
    while (i < 3) {
        s.next_tx(p(i));
        let mut pool = s.take_shared<Pool<SUI>>();
        prize::enter(&mut pool, coin::mint_for_testing<SUI>(500, s.ctx()), &clk, s.ctx());
        ts::return_shared(pool);
        i = i + 1;
    };
    s.next_tx(ADMIN);
    let mut pool = s.take_shared<Pool<SUI>>();
    assert!(prize::week_fees(&pool, 2900) == 1500 && prize::week_entrants(&pool, 2900) == 3);
    assert!(prize::has_entered(&pool, 2900, p(1)) && !prize::has_entered(&pool, 2900, p(5)));
    clk.set_for_testing(in_week(2901));
    // open prize to the overall top 2, entrants' prize to the entrants in their own order
    prize::pay_week(&admin, &mut pool, 2900, vector[p(5), p(0)], 5000, vector[p(2), p(0), p(1)], &clk, s.ctx());
    assert!(prize::week_fees(&pool, 2900) == 0);
    assert!(prize::total_paid(&pool) == 6500);
    ts::return_shared(pool); s.return_to_sender(admin); clk.destroy_for_testing();
    // 1500 at 30:20:12 -> 725.8, 483.8, 290.3 -> 725, 483, 290 + dust 2 to first
    assert!(balance_of(&mut s, p(2)) == 727);
    assert!(balance_of(&mut s, p(0)) == 2000 + 483);   // 2nd in the open prize (2000 of 5000) and 2nd entrant
    assert!(balance_of(&mut s, p(1)) == 290);
    assert!(balance_of(&mut s, p(5)) == 3000);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotAnEntrant)]
fun entrants_prize_cannot_go_to_a_non_entrant() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::set_entry_fee(&admin, &mut pool, 500);
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2900));
    ts::return_shared(pool);
    s.next_tx(p(0));
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::enter(&mut pool, coin::mint_for_testing<SUI>(500, s.ctx()), &clk, s.ctx());
    ts::return_shared(pool);
    s.next_tx(ADMIN);
    let mut pool = s.take_shared<Pool<SUI>>();
    clk.set_for_testing(in_week(2901));
    prize::pay_week(&admin, &mut pool, 2900, vector[], 0, vector[p(7)], &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EWeekNotOver)]
fun a_week_cannot_be_paid_before_it_ends() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2900));
    prize::pay_week(&admin, &mut pool, 2900, vector[p(0)], 10, vector[], &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EAlreadyPaid)]
fun a_week_is_paid_only_once() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2901));
    prize::pay_week(&admin, &mut pool, 2900, vector[p(0)], 10, vector[], &clk, s.ctx());
    prize::pay_week(&admin, &mut pool, 2900, vector[p(0)], 10, vector[], &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EAlreadyEntered)]
fun one_entry_per_week() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::set_entry_fee(&admin, &mut pool, 500);
    s.return_to_sender(admin);
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2900));
    prize::enter(&mut pool, coin::mint_for_testing<SUI>(500, s.ctx()), &clk, s.ctx());
    prize::enter(&mut pool, coin::mint_for_testing<SUI>(500, s.ctx()), &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EWrongFee)]
fun entry_needs_the_exact_fee() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    prize::set_entry_fee(&admin, &mut pool, 500);
    let clk = clock::create_for_testing(s.ctx());
    prize::enter(&mut pool, coin::mint_for_testing<SUI>(499, s.ctx()), &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EEntryOff)]
fun entry_is_off_by_default() {
    let mut s = setup();
    s.next_tx(P[0]);
    let mut pool = s.take_shared<Pool<SUI>>();
    let clk = clock::create_for_testing(s.ctx());
    prize::enter(&mut pool, coin::mint_for_testing<SUI>(1, s.ctx()), &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EDuplicateWinner)]
fun no_winner_twice_in_one_prize() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2901));
    prize::pay_week(&admin, &mut pool, 2900, vector[p(0), p(1), p(0)], 10, vector[], &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::ETooManyWinners)]
fun at_most_ten_winners() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2901));
    prize::pay_week(&admin, &mut pool, 2900, P, 10, vector[], &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::ENotEnoughFunds)]
fun cannot_pay_more_than_the_sponsor_balance() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let mut clk = clock::create_for_testing(s.ctx());
    clk.set_for_testing(in_week(2901));
    prize::pay_week(&admin, &mut pool, 2900, vector[p(0)], 1_000_001, vector[], &clk, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = prize::EWrongPool)]
fun an_admin_cap_works_only_on_its_own_pool() {
    let mut s = setup();
    s.next_tx(ADMIN);
    prize::create<SUI>(s.ctx());   // a second pool and cap
    s.next_tx(ADMIN);
    let ids = ts::ids_for_sender<PrizeAdmin>(&s);
    let a1 = s.take_from_sender_by_id<PrizeAdmin>(ids[0]);
    let a2 = s.take_from_sender_by_id<PrizeAdmin>(ids[1]);
    let first = ts::most_recent_id_shared<Pool<SUI>>().destroy_some();
    let mut pool = s.take_shared_by_id<Pool<SUI>>(first);
    let admin = if (prize::admin_pool(&a1) == first) { s.return_to_sender(a1); a2 } else { s.return_to_sender(a2); a1 };
    prize::set_entry_fee(&admin, &mut pool, 1);
    abort 0
}

#[test]
fun sponsor_funds_can_be_withdrawn_by_the_admin() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let admin = s.take_from_sender<PrizeAdmin>();
    let mut pool = s.take_shared<Pool<SUI>>();
    let c = prize::withdraw(&admin, &mut pool, 400_000, s.ctx());
    assert!(c.value() == 400_000 && prize::sponsor_balance(&pool) == 600_000);
    transfer::public_transfer(c, ADMIN);
    ts::return_shared(pool); s.return_to_sender(admin);
    s.end();
}
