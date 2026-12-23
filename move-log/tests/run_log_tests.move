#[test_only]
module space_surf_log::run_log_tests;

use space_surf_log::fixtures as fx;
use space_surf_log::run_log;
use sui::test_scenario as ts;

fun setup(sc: &mut ts::Scenario): (run_log::RunLog, run_log::AdminCap) {
    let (mut log, cap) = run_log::new_for_testing(sc.ctx());
    run_log::set_referee(&cap, &mut log, fx::referee());
    (log, cap)
}

#[test]
fun records_cruise_cup_and_demo_runs() {
    let mut sc = ts::begin(@0x7);
    let (mut log, cap) = setup(&mut sc);
    run_log::record_for_testing(&mut log, fx::log_address(), fx::cruise(), fx::cruise_sig());
    run_log::record_for_testing(&mut log, fx::log_address(), fx::cup(), fx::cup_sig());
    run_log::record_for_testing(&mut log, fx::log_address(), fx::demo(), fx::demo_sig());
    assert!(run_log::runs(&log) == 3);
    assert!(run_log::demo_runs(&log) == 1);
    assert!(run_log::cruise_runs(&log) == 1);
    assert!(run_log::cup_runs(&log) == 1);
    assert!(run_log::total_meters(&log) == 812 + 300 + 812);
    assert!(run_log::is_recorded(&log, x"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
    let effects = sc.next_tx(@0x7);
    assert!(effects.num_user_events() == 4);   // RefereeSet + three RunRecorded
    run_log::destroy_for_testing(log, cap);
    sc.end();
}

#[test, expected_failure(abort_code = run_log::EAlreadyRecorded)]
fun a_run_is_recorded_once() {
    let mut sc = ts::begin(@0x7);
    let (mut log, cap) = setup(&mut sc);
    run_log::record_for_testing(&mut log, fx::log_address(), fx::cruise(), fx::cruise_sig());
    run_log::record_for_testing(&mut log, fx::log_address(), fx::cruise(), fx::cruise_sig());
    run_log::destroy_for_testing(log, cap);
    sc.end();
}

#[test, expected_failure(abort_code = run_log::EBadSignature)]
fun a_record_not_signed_by_the_referee_is_refused() {
    let mut sc = ts::begin(@0x7);
    let (mut log, cap) = setup(&mut sc);
    run_log::record_for_testing(&mut log, fx::log_address(), fx::forged(), fx::forged_sig());
    run_log::destroy_for_testing(log, cap);
    sc.end();
}

#[test, expected_failure(abort_code = run_log::EBadSignature)]
fun an_edited_record_is_refused() {
    let mut sc = ts::begin(@0x7);
    let (mut log, cap) = setup(&mut sc);
    let mut rec = fx::cruise();
    let n = rec.length();
    *&mut rec[n - 1] = rec[n - 1] ^ 1;
    run_log::record_for_testing(&mut log, fx::log_address(), rec, fx::cruise_sig());
    run_log::destroy_for_testing(log, cap);
    sc.end();
}

#[test, expected_failure(abort_code = run_log::EWrongLog)]
fun a_record_for_another_log_is_refused() {
    let mut sc = ts::begin(@0x7);
    let (mut log, cap) = setup(&mut sc);
    run_log::record_for_testing(&mut log, fx::log_address(), fx::other_log(), fx::other_log_sig());
    run_log::destroy_for_testing(log, cap);
    sc.end();
}

#[test, expected_failure(abort_code = run_log::ENoReferee)]
fun nothing_is_recorded_before_the_referee_is_set() {
    let mut sc = ts::begin(@0x7);
    let (mut log, cap) = run_log::new_for_testing(sc.ctx());
    run_log::record_for_testing(&mut log, fx::log_address(), fx::cruise(), fx::cruise_sig());
    run_log::destroy_for_testing(log, cap);
    sc.end();
}
