#[test_only]
module space_surf::arcade_tests;

use space_surf::arcade::{Self, Arcade};
use space_surf::fixtures as fx;
use std::string;
use sui::test_scenario as ts;

const ADMIN: address = @0xAD;
const ALICE: address = @0xB0B;
const CAROL: address = @0xCA7;
const DAY: u64 = 20795;

fun setup(): ts::Scenario {
    let mut s = ts::begin(ADMIN);
    let (mut a, cap) = arcade::new_for_testing(s.ctx());
    arcade::set_referee(&cap, &mut a, fx::referee());
    arcade::share_for_testing(a);
    arcade::destroy_cap_for_testing(cap);
    s
}

#[test]
fun full_session() {
    let mut s = setup();
    s.next_tx(ALICE);
    {
        let mut a = s.take_shared<Arcade>();
        arcade::set_name(&mut a, string::utf8(b"Comet_1"), s.ctx());
        let pts = arcade::submit_for_testing(&mut a, fx::arcade(), fx::first_ticket(), fx::first_sig(), DAY - 1, s.ctx());
        assert!(pts == 1200 + 4 * 50);
        assert!(arcade::rank_of(&a, ALICE) == 1);
        assert!(arcade::best_blob_of(&a, ALICE) == string::utf8(b"AbC_d-123"));
        assert!(arcade::quests_done_of(&a, ALICE) == 2);
        ts::return_shared(a);
    };
    s.next_tx(CAROL);
    {
        let mut a = s.take_shared<Arcade>();
        arcade::submit_for_testing(&mut a, fx::arcade(), fx::carol_ticket(), fx::carol_sig(), DAY, s.ctx());
        assert!(arcade::rank_of(&a, CAROL) == 2);
        ts::return_shared(a);
    };
    s.next_tx(ALICE);
    {
        let mut a = s.take_shared<Arcade>();
        let pts = arcade::submit_for_testing(&mut a, fx::arcade(), fx::second_ticket(), fx::second_sig(), DAY, s.ctx());
        assert!(pts == 3000 + 30 * 50);
        assert!(arcade::best_of(&a, ALICE) == pts);
        assert!(arcade::best_blob_of(&a, ALICE) == string::utf8(b"Second_Blob"));
        assert!(arcade::streak_of(&a, ALICE) == 2);
        assert!(arcade::runs_of(&a, ALICE) == 2);
        assert!(arcade::quests_done_of(&a, ALICE) == 2); // the repeated quest counts once
        assert!(arcade::board(&a).length() == 2);
        assert!(arcade::entry_name(&arcade::board(&a)[0]) == string::utf8(b"Comet_1"));
        assert!(arcade::pilot_count(&a) == 2);
        // Grazer: 30 near misses in one run is Silver (steps 10, 25, 45, 70)
        let badges = arcade::badges_of(&a, ALICE);
        let mut found = false;
        let mut i = 0;
        while (i < badges.length()) {
            if (arcade::badge_id(&badges[i]) == string::utf8(b"graze")) { assert!(arcade::badge_tier(&badges[i]) == 1); found = true; };
            i = i + 1;
        };
        assert!(found);
        ts::return_shared(a);
    };
    s.end();
}

#[test, expected_failure(abort_code = space_surf::arcade::EAlreadySubmitted)]
fun replay_is_refused() {
    let mut s = setup();
    s.next_tx(ALICE);
    let mut a = s.take_shared<Arcade>();
    arcade::submit_for_testing(&mut a, fx::arcade(), fx::first_ticket(), fx::first_sig(), DAY, s.ctx());
    arcade::submit_for_testing(&mut a, fx::arcade(), fx::first_ticket(), fx::first_sig(), DAY, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = space_surf::arcade::EWrongPlayer)]
fun someone_elses_ticket_is_refused() {
    let mut s = setup();
    s.next_tx(CAROL);
    let mut a = s.take_shared<Arcade>();
    arcade::submit_for_testing(&mut a, fx::arcade(), fx::first_ticket(), fx::first_sig(), DAY, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = space_surf::arcade::EWrongArcade)]
fun ticket_for_another_arcade_is_refused() {
    let mut s = setup();
    s.next_tx(ALICE);
    let mut a = s.take_shared<Arcade>();
    arcade::submit_for_testing(&mut a, fx::arcade(), fx::elsewhere_ticket(), fx::elsewhere_sig(), DAY, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = space_surf::arcade::EBadSignature)]
fun forged_signature_is_refused() {
    let mut s = setup();
    s.next_tx(ALICE);
    let mut a = s.take_shared<Arcade>();
    // carol's signature on alice's ticket
    arcade::submit_for_testing(&mut a, fx::arcade(), fx::first_ticket(), fx::carol_sig(), DAY, s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = space_surf::arcade::ENameTaken)]
fun names_are_unique_ignoring_case() {
    let mut s = setup();
    s.next_tx(ALICE);
    {
        let mut a = s.take_shared<Arcade>();
        arcade::set_name(&mut a, string::utf8(b"Comet_1"), s.ctx());
        ts::return_shared(a);
    };
    s.next_tx(CAROL);
    let mut a = s.take_shared<Arcade>();
    arcade::set_name(&mut a, string::utf8(b"COMET_1"), s.ctx());
    abort 0
}

#[test, expected_failure(abort_code = space_surf::arcade::EBadName)]
fun bad_names_are_refused() {
    let mut s = setup();
    s.next_tx(ALICE);
    let mut a = s.take_shared<Arcade>();
    arcade::set_name(&mut a, string::utf8(b"1abc"), s.ctx());
    abort 0
}
