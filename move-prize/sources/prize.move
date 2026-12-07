/// Space Surf weekly prize pool, on Sui mainnet. Generic over the prize coin: the game uses LOFI
/// (0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI).
///
/// Two prizes each week (weeks start Monday 00:00 UTC):
///  - The open prize, from sponsor deposits (anyone can deposit). Every player can win it. The admin picks how much of
///    the sponsor balance goes out each week.
///  - The entrants' prize, made of that week's entry fees, when paid entry is on. Only players who entered that week
///    can win it, and all of it goes back to them: the admin can never withdraw entry fees.
/// Each prize is split among the week's top 10 (30/20/12/8/6/6/5/5/4/4%); with fewer than 10 winners the shares are
/// scaled up so the whole prize is paid. Winners come from the game's weekly Ranks; the admin signs each payout, and a
/// week can be paid only once, and only after it has ended.
module space_surf_prize::prize;

use sui::balance::{Self, Balance};
use sui::clock::Clock;
use sui::coin::{Self, Coin};
use sui::event;
use sui::table::{Self, Table};

const DAY_MS: u64 = 86_400_000;
const MAX_WINNERS: u64 = 10;

const EWrongPool: u64 = 1;
const EEntryOff: u64 = 2;
const EWrongFee: u64 = 3;
const EAlreadyEntered: u64 = 4;
const EWeekNotOver: u64 = 5;
const EAlreadyPaid: u64 = 6;
const ETooManyWinners: u64 = 7;
const ENotEnoughFunds: u64 = 8;
const ENotAnEntrant: u64 = 9;
const EDuplicateWinner: u64 = 10;
const EFeesNeedWinners: u64 = 11;
const ENoWinners: u64 = 12;

/// The share of each place, in basis points: 1st 30%, 2nd 20%, 3rd 12%, 4th 8%, 5th 6%, 6th 6%, 7th-8th 5%, 9th-10th 4%
public fun split(): vector<u64> { vector[3000, 2000, 1200, 800, 600, 600, 500, 500, 400, 400] }

/// Lets its holder set the entry fee, pay out finished weeks and take back sponsor funds, for one pool
public struct PrizeAdmin has key, store { id: UID, pool: ID }

public struct Pool<phantom T> has key {
    id: UID,
    /// Sponsor deposits: the open prize
    sponsor: Balance<T>,
    /// The paid-entry fee, in the coin's smallest unit; 0 means paid entry is off
    entry_fee: u64,
    /// Paid entry, per week
    weeks: Table<u64, Week<T>>,
    /// Weeks already paid out
    paid: Table<u64, bool>,
    total_deposited: u64,
    total_paid: u64,
}

public struct Week<phantom T> has store {
    fees: Balance<T>,
    entrants: Table<address, bool>,
    count: u64,
}

public struct PoolCreated has copy, drop { pool: ID, admin: ID }
public struct Deposited has copy, drop { pool: ID, from: address, amount: u64 }
public struct EntryFeeSet has copy, drop { pool: ID, fee: u64 }
public struct Entered has copy, drop { pool: ID, week: u64, player: address, fee: u64 }
public struct Prize has copy, drop { winner: address, place: u64, amount: u64 }
public struct WeekPaid has copy, drop { pool: ID, week: u64, open: vector<Prize>, entrants: vector<Prize> }
public struct Withdrawn has copy, drop { pool: ID, amount: u64 }

/// The week a time falls in: weeks since Monday 1970-01-05, the same numbering as the game (quests.js weekNumber)
public fun week_at(ms: u64): u64 { (ms / DAY_MS + 3) / 7 }
public fun current_week(clock: &Clock): u64 { week_at(clock.timestamp_ms()) }

/// Creates a pool for coin T and shares it; the sender gets its PrizeAdmin
#[allow(lint(self_transfer))]
public fun create<T>(ctx: &mut TxContext) {
    let pool = Pool<T> { id: object::new(ctx), sponsor: balance::zero(), entry_fee: 0, weeks: table::new(ctx), paid: table::new(ctx),
        total_deposited: 0, total_paid: 0 };
    let admin = PrizeAdmin { id: object::new(ctx), pool: object::id(&pool) };
    event::emit(PoolCreated { pool: object::id(&pool), admin: object::id(&admin) });
    transfer::share_object(pool);
    transfer::transfer(admin, ctx.sender());
}

/// Anyone can add to the open prize
public fun deposit<T>(pool: &mut Pool<T>, coin: Coin<T>, ctx: &TxContext) {
    let amount = coin.value();
    pool.total_deposited = pool.total_deposited + amount;
    pool.sponsor.join(coin.into_balance());
    event::emit(Deposited { pool: object::id(pool), from: ctx.sender(), amount });
}

public fun set_entry_fee<T>(admin: &PrizeAdmin, pool: &mut Pool<T>, fee: u64) {
    assert!(admin.pool == object::id(pool), EWrongPool);
    pool.entry_fee = fee;
    event::emit(EntryFeeSet { pool: object::id(pool), fee });
}

/// Enters the sender in this week's entrants' prize. The coin must be exactly the entry fee.
public fun enter<T>(pool: &mut Pool<T>, coin: Coin<T>, clock: &Clock, ctx: &mut TxContext) {
    assert!(pool.entry_fee > 0, EEntryOff);
    assert!(coin.value() == pool.entry_fee, EWrongFee);
    let week = current_week(clock);
    if (!pool.weeks.contains(week)) pool.weeks.add(week, Week { fees: balance::zero(), entrants: table::new(ctx), count: 0 });
    let w = pool.weeks.borrow_mut(week);
    let player = ctx.sender();
    assert!(!w.entrants.contains(player), EAlreadyEntered);
    w.entrants.add(player, true);
    w.count = w.count + 1;
    w.fees.join(coin.into_balance());
    event::emit(Entered { pool: object::id(pool), week, player, fee: pool.entry_fee });
}

/// Pays out a finished week. `open` and `entrants` are the winners in place order (at most 10 each): `open_amount`
/// of the sponsor balance is split among `open`, and all of that week's entry fees among `entrants`, who must all
/// have entered that week. Either list may be empty when its prize is 0.
public fun pay_week<T>(
    admin: &PrizeAdmin, pool: &mut Pool<T>, week: u64, open: vector<address>, open_amount: u64, entrants: vector<address>,
    clock: &Clock, ctx: &mut TxContext,
) {
    assert!(admin.pool == object::id(pool), EWrongPool);
    assert!(week < current_week(clock), EWeekNotOver);
    assert!(!pool.paid.contains(week), EAlreadyPaid);
    assert!(open.length() <= MAX_WINNERS && entrants.length() <= MAX_WINNERS, ETooManyWinners);
    assert!(open_amount <= pool.sponsor.value(), ENotEnoughFunds);
    assert!(open_amount == 0 || open.length() > 0, ENoWinners);
    no_duplicates(&open);
    no_duplicates(&entrants);

    let open_prizes = pay_out(pool.sponsor.split(open_amount), &open, ctx);
    let mut fees_paid = 0;
    let entrant_prizes = if (pool.weeks.contains(week)) {
        let w = pool.weeks.borrow_mut(week);
        let fees = w.fees.value();
        assert!(fees == 0 || entrants.length() > 0, EFeesNeedWinners);
        entrants.do_ref!(|a| assert!(w.entrants.contains(*a), ENotAnEntrant));
        fees_paid = fees;
        pay_out(w.fees.withdraw_all(), &entrants, ctx)
    } else {
        assert!(entrants.is_empty(), ENotAnEntrant);
        vector[]
    };
    pool.paid.add(week, true);
    pool.total_paid = pool.total_paid + open_amount + fees_paid;
    event::emit(WeekPaid { pool: object::id(pool), week, open: open_prizes, entrants: entrant_prizes });
}

/// Takes back sponsor funds (never entry fees)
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
public fun entry_fee<T>(pool: &Pool<T>): u64 { pool.entry_fee }
public fun is_paid<T>(pool: &Pool<T>, week: u64): bool { pool.paid.contains(week) }
public fun total_paid<T>(pool: &Pool<T>): u64 { pool.total_paid }
public fun week_fees<T>(pool: &Pool<T>, week: u64): u64 { if (pool.weeks.contains(week)) pool.weeks.borrow(week).fees.value() else 0 }
public fun week_entrants<T>(pool: &Pool<T>, week: u64): u64 { if (pool.weeks.contains(week)) pool.weeks.borrow(week).count else 0 }
public fun has_entered<T>(pool: &Pool<T>, week: u64, player: address): bool {
    pool.weeks.contains(week) && pool.weeks.borrow(week).entrants.contains(player)
}
public fun admin_pool(admin: &PrizeAdmin): ID { admin.pool }
