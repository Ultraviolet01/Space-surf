/// Space Surf Prize mode: a weekly prize pool on Sui mainnet. Generic over the prize coin: the game uses LOFI
/// (0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI).
///
/// Prize mode is paid per run: each run costs the run fee (buy_run), and the game's server starts a Prize run only for
/// a RunBought event it finds on-chain, once per payment. Each week (weeks start Monday 00:00 UTC) the prize is
///  - every run fee paid that week, plus
///  - a part of the sponsor balance (anyone can deposit; the admin picks how much each week),
/// split among that week's top 10 Prize players (30/20/12/8/6/6/5/5/4/4%); with fewer than 10 winners the shares are
/// scaled up so the whole prize is paid. Every winner must have bought a run that week (the contract checks). The admin
/// signs each payout; a week can be paid once, only after it has ended. Run fees can never be withdrawn: they only
/// go to that week's winners.
module space_surf_prize::prize;

use sui::balance::{Self, Balance};
use sui::clock::Clock;
use sui::coin::{Self, Coin};
use sui::event;
use sui::table::{Self, Table};

const DAY_MS: u64 = 86_400_000;
const MAX_WINNERS: u64 = 10;

const EWrongPool: u64 = 1;
const EPrizeClosed: u64 = 2;
const EWrongFee: u64 = 3;
const EWeekNotOver: u64 = 5;
const EAlreadyPaid: u64 = 6;
const ETooManyWinners: u64 = 7;
const ENotEnoughFunds: u64 = 8;
const ENotAPlayer: u64 = 9;
const EDuplicateWinner: u64 = 10;
const ENoWinners: u64 = 12;

/// The share of each place, in basis points: 1st 30%, 2nd 20%, 3rd 12%, 4th 8%, 5th 6%, 6th 6%, 7th-8th 5%, 9th-10th 4%
public fun split(): vector<u64> { vector[3000, 2000, 1200, 800, 600, 600, 500, 500, 400, 400] }

/// Lets its holder set the run fee, pay out finished weeks and take back sponsor funds, for one pool
public struct PrizeAdmin has key, store { id: UID, pool: ID }

public struct Pool<phantom T> has key {
    id: UID,
    /// Sponsor deposits
    sponsor: Balance<T>,
    /// The price of one Prize run, in the coin's smallest unit; 0 means Prize mode is closed
    run_fee: u64,
    /// Run fees and players, per week
    weeks: Table<u64, Week<T>>,
    /// Weeks already paid out
    paid: Table<u64, bool>,
    total_deposited: u64,
    total_paid: u64,
}

public struct Week<phantom T> has store {
    fees: Balance<T>,
    /// Runs bought by each player this week
    players: Table<address, u64>,
    runs: u64,
}

public struct PoolCreated has copy, drop { pool: ID, admin: ID }
public struct Deposited has copy, drop { pool: ID, from: address, amount: u64 }
public struct RunFeeSet has copy, drop { pool: ID, fee: u64 }
/// One paid Prize run. `run` counts the player's runs this week (1 for the first).
public struct RunBought has copy, drop { pool: ID, week: u64, player: address, fee: u64, run: u64 }
public struct Prize has copy, drop { winner: address, place: u64, amount: u64 }
public struct WeekPaid has copy, drop { pool: ID, week: u64, sponsor_part: u64, fees_part: u64, prizes: vector<Prize> }
public struct Withdrawn has copy, drop { pool: ID, amount: u64 }

/// The week a time falls in: weeks since Monday 1970-01-05, the same numbering as the game (quests.js weekNumber)
public fun week_at(ms: u64): u64 { (ms / DAY_MS + 3) / 7 }
public fun current_week(clock: &Clock): u64 { week_at(clock.timestamp_ms()) }

/// Creates a pool for coin T and shares it; the sender gets its PrizeAdmin
#[allow(lint(self_transfer))]
public fun create<T>(ctx: &mut TxContext) {
    let pool = Pool<T> { id: object::new(ctx), sponsor: balance::zero(), run_fee: 0, weeks: table::new(ctx), paid: table::new(ctx),
        total_deposited: 0, total_paid: 0 };
    let admin = PrizeAdmin { id: object::new(ctx), pool: object::id(&pool) };
    event::emit(PoolCreated { pool: object::id(&pool), admin: object::id(&admin) });
    transfer::share_object(pool);
    transfer::transfer(admin, ctx.sender());
}

/// Anyone can add to the prize
public fun deposit<T>(pool: &mut Pool<T>, coin: Coin<T>, ctx: &TxContext) {
    let amount = coin.value();
    pool.total_deposited = pool.total_deposited + amount;
    pool.sponsor.join(coin.into_balance());
    event::emit(Deposited { pool: object::id(pool), from: ctx.sender(), amount });
}

public fun set_run_fee<T>(admin: &PrizeAdmin, pool: &mut Pool<T>, fee: u64) {
    assert!(admin.pool == object::id(pool), EWrongPool);
    pool.run_fee = fee;
    event::emit(RunFeeSet { pool: object::id(pool), fee });
}

/// Pays for one Prize run this week. The coin must be exactly the run fee.
public fun buy_run<T>(pool: &mut Pool<T>, coin: Coin<T>, clock: &Clock, ctx: &mut TxContext) {
    assert!(pool.run_fee > 0, EPrizeClosed);
    assert!(coin.value() == pool.run_fee, EWrongFee);
    let week = current_week(clock);
    if (!pool.weeks.contains(week)) pool.weeks.add(week, Week { fees: balance::zero(), players: table::new(ctx), runs: 0 });
    let w = pool.weeks.borrow_mut(week);
    let player = ctx.sender();
    let n = if (w.players.contains(player)) { let c = w.players.borrow_mut(player); *c = *c + 1; *c } else { w.players.add(player, 1); 1 };
    w.runs = w.runs + 1;
    w.fees.join(coin.into_balance());
    event::emit(RunBought { pool: object::id(pool), week, player, fee: pool.run_fee, run: n });
}

/// Pays out a finished week: `sponsor_amount` of the sponsor balance plus every run fee of that week, split among
/// `winners` in place order (at most 10). Every winner must have bought a Prize run that week.
public fun pay_week<T>(
    admin: &PrizeAdmin, pool: &mut Pool<T>, week: u64, winners: vector<address>, sponsor_amount: u64, clock: &Clock, ctx: &mut TxContext,
) {
    assert!(admin.pool == object::id(pool), EWrongPool);
    assert!(week < current_week(clock), EWeekNotOver);
    assert!(!pool.paid.contains(week), EAlreadyPaid);
    assert!(winners.length() <= MAX_WINNERS, ETooManyWinners);
    assert!(sponsor_amount <= pool.sponsor.value(), ENotEnoughFunds);
    no_duplicates(&winners);
    let mut prize = pool.sponsor.split(sponsor_amount);
    if (pool.weeks.contains(week)) {
        let w = pool.weeks.borrow_mut(week);
        winners.do_ref!(|a| assert!(w.players.contains(*a), ENotAPlayer));
        prize.join(w.fees.withdraw_all());
    } else assert!(winners.is_empty(), ENotAPlayer);
    let total = prize.value();
    assert!(total == 0 || winners.length() > 0, ENoWinners);
    let prizes = pay_out(prize, &winners, ctx);
    pool.paid.add(week, true);
    pool.total_paid = pool.total_paid + total;
    event::emit(WeekPaid { pool: object::id(pool), week, sponsor_part: sponsor_amount, fees_part: total - sponsor_amount, prizes });
}

/// Takes back sponsor funds (never run fees)
public fun withdraw<T>(admin: &PrizeAdmin, pool: &mut Pool<T>, amount: u64, ctx: &mut TxContext): Coin<T> {
    assert!(admin.pool == object::id(pool), EWrongPool);
    assert!(amount <= pool.sponsor.value(), ENotEnoughFunds);
    event::emit(Withdrawn { pool: object::id(pool), amount });
    coin::from_balance(pool.sponsor.split(amount), ctx)
}

/// Splits `prize` by place among `winners`; rounding dust goes to first place. Returns what each got.
fun pay_out<T>(mut prize: Balance<T>, winners: &vector<address>, ctx: &mut TxContext): vector<Prize> {
    let n = winners.length();
    let mut out = vector[];
    if (n == 0) { prize.destroy_zero(); return out };
    let total = prize.value();
    let shares = split();
    let mut weight = 0;
    let mut i = 0;
    while (i < n) { weight = weight + shares[i]; i = i + 1; };
    let mut amounts = vector[];
    let mut given = 0;
    i = 0;
    while (i < n) {
        let a = (((total as u128) * (shares[i] as u128) / (weight as u128)) as u64);
        amounts.push_back(a);
        given = given + a;
        i = i + 1;
    };
    *(&mut amounts[0]) = amounts[0] + (total - given);
    i = 0;
    while (i < n) {
        let a = amounts[i];
        let winner = winners[i];
        if (a > 0) transfer::public_transfer(coin::from_balance(prize.split(a), ctx), winner);
        out.push_back(Prize { winner, place: i + 1, amount: a });
        i = i + 1;
    };
    prize.destroy_zero();
    out
}

fun no_duplicates(v: &vector<address>) {
    let n = v.length();
    let mut i = 0;
    while (i < n) {
        let mut j = i + 1;
        while (j < n) { assert!(v[i] != v[j], EDuplicateWinner); j = j + 1; };
        i = i + 1;
    };
}

// ---- reads ----
public fun sponsor_balance<T>(pool: &Pool<T>): u64 { pool.sponsor.value() }
public fun run_fee<T>(pool: &Pool<T>): u64 { pool.run_fee }
public fun is_paid<T>(pool: &Pool<T>, week: u64): bool { pool.paid.contains(week) }
public fun total_paid<T>(pool: &Pool<T>): u64 { pool.total_paid }
public fun week_fees<T>(pool: &Pool<T>, week: u64): u64 { if (pool.weeks.contains(week)) pool.weeks.borrow(week).fees.value() else 0 }
public fun week_runs<T>(pool: &Pool<T>, week: u64): u64 { if (pool.weeks.contains(week)) pool.weeks.borrow(week).runs else 0 }
public fun week_players<T>(pool: &Pool<T>, week: u64): u64 { if (pool.weeks.contains(week)) pool.weeks.borrow(week).players.length() else 0 }
public fun runs_of<T>(pool: &Pool<T>, week: u64, player: address): u64 {
    if (!pool.weeks.contains(week)) return 0;
    let w = pool.weeks.borrow(week);
    if (w.players.contains(player)) *w.players.borrow(player) else 0
}
public fun admin_pool(admin: &PrizeAdmin): ID { admin.pool }
