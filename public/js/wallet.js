/*
 * Sui wallets for Space Surf (Slush, Suiet, Phantom and any other Wallet Standard wallet): connect, sign in, and save
 * runs to the on-chain Ranks.
 *  - Sign in: the wallet signs a one-time message from the server (signPersonalMessage). Nothing is sent to the
 *    chain and it costs nothing.
 *  - Save on-chain: after a run the server stores the run on Walrus and hands back a signed ticket; the player sends
 *    it to the arcade contract (submit_run) from their own wallet. The contract checks the ticket's signature itself.
 * The Sui SDK pieces live in vendor/sui.js (built from the official SDK), loaded the first time they're needed.
 */
(function (root) {
  const PREF_KEY = "skimlarkWallet";
  let kitP = null;
  function kit() {
    if (root.SuiKit) return Promise.resolve(root.SuiKit);
    return kitP || (kitP = new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "vendor/sui.js?v=20261207s";
      s.onload = () => (root.SuiKit ? ok(root.SuiKit) : fail(new Error("Couldn't load the Sui library")));
      s.onerror = () => { kitP = null; fail(new Error("Couldn't load the Sui library. Check your connection and try again.")); };
      document.head.appendChild(s);
    }));
  }

  const NEEDS = ["standard:connect", "sui:signPersonalMessage"];
  const canSign = (w) => NEEDS.every((f) => w.features && w.features[f]);
  const chainOf = (network) => "sui:" + network;

  // Every Sui wallet the browser has, waiting a moment for extensions that register late
  async function wallets(network, waitMs = 1200) {
    const K = await kit();
    const api = K.getWallets();
    const list = () => api.get().filter((w) => canSign(w) && (!network || !w.chains || !w.chains.length || w.chains.includes(chainOf(network))));
    for (let t = 0; !list().length && t < waitMs; t += 100) await new Promise((r) => setTimeout(r, 100));
    return list();
  }
  async function installed(network) { return (await wallets(network, 300)).length > 0; }

  // A small chooser when there's more than one wallet; the last choice is remembered
  function choose(list) {
    const pref = localStorage.getItem(PREF_KEY);
    const known = list.find((w) => w.name === pref);
    if (list.length === 1 || known) return Promise.resolve(known || list[0]);
    return new Promise((ok, fail) => {
      const box = document.createElement("div");
      box.className = "wallet-pick";
      box.innerHTML = '<div class="wallet-pick-card"><div class="wallet-pick-title">Choose a Sui wallet</div></div>';
      const card = box.firstChild;
      list.forEach((w) => {
        const b = document.createElement("button");
        b.className = "wallet-pick-item";
        if (w.icon) { const i = document.createElement("img"); i.src = w.icon; i.alt = ""; b.appendChild(i); }
        b.appendChild(document.createTextNode(w.name));
        b.onclick = () => { box.remove(); ok(w); };
        card.appendChild(b);
      });
      const c = document.createElement("button");
      c.className = "ghost"; c.textContent = "Cancel";
      c.onclick = () => { box.remove(); fail(new Error("You cancelled it.")); };
      card.appendChild(c);
      document.body.appendChild(box);
    });
  }

  let current = null;   // { wallet, account }
  const why = (e, fallback) => {
    const m = String((e && e.message) || e || "");
    if (/reject|denied|cancel|declin/i.test(m)) return "You cancelled it in your wallet.";
    if (/lock/i.test(m)) return "Unlock your wallet and try again.";
    return m || fallback;
  };

  // Connects a wallet. Returns { address, wallet }.
  async function connect(network) {
    if (current && current.account) return { address: current.account.address, wallet: current.wallet.name };
    const list = await wallets(network);
    if (!list.length) throw new Error("No Sui wallet found. Install Slush (slush.app) or another Sui wallet, then reload this page.");
    const wallet = await choose(list);
    let accounts;
    try { accounts = (await wallet.features["standard:connect"].connect()).accounts; }
    catch (e) { throw new Error(why(e, wallet.name + " didn't connect.")); }
    const account = (accounts && accounts[0]) || wallet.accounts[0];
    if (!account) throw new Error(wallet.name + " has no account to use.");
    localStorage.setItem(PREF_KEY, wallet.name);
    current = { wallet, account };
    const ev = wallet.features["standard:events"];
    if (ev) ev.on("change", ({ accounts }) => { if (accounts && current && current.wallet === wallet) current.account = accounts[0] || null; });
    return { address: account.address, wallet: wallet.name };
  }

  function disconnect() {
    const c = current; current = null;
    if (c && c.wallet.features["standard:disconnect"]) c.wallet.features["standard:disconnect"].disconnect().catch(() => {});
  }

  // Proves the player owns their address by signing the server's challenge text. Returns the signature for /api/auth/sui.
  async function signMessage(address, message, network) {
    if (!current || current.account.address !== address) await connect(network);
    try {
      const r = await current.wallet.features["sui:signPersonalMessage"].signPersonalMessage({
        message: new TextEncoder().encode(message), account: current.account, chain: chainOf(network) });
      return r.signature;
    } catch (e) { throw new Error(why(e, "Your wallet didn't sign.")); }
  }

  const hexBytes = (h) => Array.from(h.match(/../g) || [], (x) => parseInt(x, 16));

  // Sends the run to the arcade contract. `name` (optional) also sets the pilot name on-chain in the same transaction.
  async function submitRun(address, sealed, name) {
    const K = await kit();
    if (!current || current.account.address !== address) await connect(sealed.network);
    const tx = new K.Transaction();
    tx.setSender(address);
    const arcade = tx.object(sealed.arcade);
    if (name) tx.moveCall({ target: sealed.package + "::arcade::set_name", arguments: [arcade, tx.pure.string(name)] });
    tx.moveCall({ target: sealed.package + "::arcade::submit_run",
      arguments: [arcade, tx.pure.vector("u8", hexBytes(sealed.ticket)), tx.pure.vector("u8", hexBytes(sealed.sig)), tx.object.clock()] });
    try {
      const r = await K.signAndExecuteTransaction(current.wallet, { transaction: tx, account: current.account, chain: chainOf(sealed.network) });
      return { digest: r.digest };
    } catch (e) {
      const text = String((e && e.message) || e);
      // Move aborts from space_surf::arcade, by code (see move/sources/arcade.move)
      const code = (/arcade.*?(?:abort code|MoveAbort)[^0-9]*(\d+)/i.exec(text) || /,\s*(\d+)\)\s*in command/.exec(text) || [])[1];
      if (code === "6") return { digest: null, already: true };
      if (code === "10") { const err = new Error("name taken"); err.nameTaken = true; throw err; }
      if (/insufficient|InsufficientGas|GasBalanceTooLow|No valid gas coins/i.test(text)) throw new Error(sealed.network === "mainnet"
        ? "Not enough SUI for the gas fee. Add a little SUI to this wallet and try again."
        : "Not enough test SUI for the gas fee. Get some free at faucet.sui.io (wallet on Testnet), then try again.");
      throw new Error(why(e, "The transaction didn't go through."));
    }
  }

  // The arcade's Ranks, read straight from the shared Arcade object: [{rank, address, name, pilot, points, meters, blobId}]
  let clients = {};
  async function topPilots(conf, n) {
    const K = await kit();
    const key = conf.network + "|" + (conf.rpc || "");
    const client = clients[key] || (clients[key] = new K.SuiGrpcClient({ network: conf.network, baseUrl: conf.rpc || "https://fullnode." + conf.network + ".sui.io:443" }));
    const { object } = await client.getObject({ objectId: conf.arcade, include: { content: true } });
    const b = K.bcs;
    const Table = b.struct("Table", { id: b.Address, size: b.u64() });
    const Entry = b.struct("Entry", { pilot: b.Address, name: b.string(), ship: b.string(), points: b.u64(), meters: b.u64(), blob_id: b.string() });
    const Arcade = b.struct("Arcade", { id: b.Address, referee: b.vector(b.u8()), paused: b.bool(), pilots: Table, names: Table, used: Table,
      board: b.vector(Entry), pilot_count: b.u64(), total_runs: b.u64(), total_meters: b.u64(), total_quests: b.u64() });
    const a = Arcade.parse(object.content);
    return a.board.slice(0, n).map((e, i) => ({ rank: i + 1, address: e.pilot, name: e.name, pilot: e.ship, points: +e.points, meters: +e.meters, blobId: e.blob_id }));
  }

  // ---- the weekly prize pool, on Sui mainnet (move-prize/sources/prize.move) ----
  const clientFor = async (network, rpc) => {
    const K = await kit();
    const key = network + "|" + (rpc || "");
    return clients[key] || (clients[key] = new K.SuiGrpcClient({ network, baseUrl: rpc || "https://fullnode." + network + ".sui.io:443" }));
  };
  // The wallet's coins of `type`, merged and split to exactly `amount` (raw units) inside `tx`
  async function coinOf(tx, owner, type, amount, network) {
    const client = await clientFor(network);
    const coins = [];
    let cursor = null, have = 0n;
    do {
      const r = await client.core.listCoins({ owner, coinType: type, cursor, limit: 50 });
      for (const c of r.objects || r.coins || []) { coins.push(c); have += BigInt(c.balance); if (have >= amount) break; }
      cursor = have < amount && r.hasNextPage ? r.cursor : null;
    } while (cursor);
    if (have < BigInt(amount)) { const e = new Error("not enough"); e.notEnough = true; e.have = have; throw e; }
    const [first, ...rest] = coins.map((c) => tx.object(c.objectId));
    if (rest.length) tx.mergeCoins(first, rest);
    return tx.splitCoins(first, [tx.pure.u64(BigInt(amount))])[0];
  }
  // Builds a transaction with `build(tx, K)`, then has the wallet sign and send it on `network`
  async function send(address, network, build, errors = {}) {
    const K = await kit();
    if (!current || current.account.address !== address) await connect(network);
    const tx = new K.Transaction();
    tx.setSender(address);
    await build(tx, K);
    try {
      const r = await K.signAndExecuteTransaction(current.wallet, { transaction: tx, account: current.account, chain: chainOf(network) });
      return { digest: r.digest, effects: r.effects, raw: r };
    } catch (e) {
      const text = String((e && e.message) || e);
      const code = (/prize.*?(?:abort code|MoveAbort)[^0-9]*(\d+)/i.exec(text) || /,\s*(\d+)\)\s*in command/.exec(text) || [])[1];
      if (code && errors[code]) throw new Error(errors[code]);
      if (/insufficient|InsufficientGas|GasBalanceTooLow|No valid gas coins/i.test(text)) throw new Error(network === "mainnet"
        ? "Not enough SUI for the gas fee on Sui mainnet. Add a little SUI to this wallet and try again." : "Not enough SUI for the gas fee.");
      throw new Error(why(e, "The transaction didn't go through."));
    }
  }
  const PRIZE_ERRORS = { 1: "That admin key belongs to another pool.", 2: "Prize mode is closed right now.", 3: "The run fee changed. Reload and try again.",
    5: "That week hasn't ended yet.", 6: "That week was already paid out.", 7: "At most 10 winners per prize.",
    8: "The pool doesn't hold that much.", 9: "One of the winners didn't buy a Prize run that week.", 10: "A winner is listed twice.",
    12: "The prize needs at least one winner." };
  const P = (c) => c.package + "::prize::";
  const notEnough = (c, what) => (e) => { if (e.notEnough) throw new Error("This wallet doesn't hold enough " + (c.symbol || "LOFI") + " on Sui mainnet " + what + "."); throw e; };
  // Buys one Prize mode run (the fee, raw units, goes to this week's prize). Returns the digest the game server checks.
  function prizeBuyRun(c, address, fee) {
    return send(address, "mainnet", async (tx) => {
      const coin = await coinOf(tx, address, c.coin, BigInt(fee), "mainnet").catch(notEnough(c, "for a Prize run"));
      tx.moveCall({ target: P(c) + "buy_run", typeArguments: [c.coin], arguments: [tx.object(c.pool), coin, tx.object.clock()] });
    }, PRIZE_ERRORS);
  }
  // Adds to the sponsor part of the prize (anyone)
  function prizeDeposit(c, address, amount) {
    return send(address, "mainnet", async (tx) => {
      const coin = await coinOf(tx, address, c.coin, BigInt(amount), "mainnet").catch(notEnough(c, "for that deposit"));
      tx.moveCall({ target: P(c) + "deposit", typeArguments: [c.coin], arguments: [tx.object(c.pool), coin] });
    }, PRIZE_ERRORS);
  }
  // The PrizeAdmin keys this wallet holds for the pool
  async function prizeAdminCaps(c, address) {
    const K = await kit();
    const client = await clientFor("mainnet");
    const r = await client.core.listOwnedObjects({ owner: address, type: P(c) + "PrizeAdmin", include: { content: true } });
    const Cap = K.bcs.struct("PrizeAdmin", { id: K.bcs.Address, pool: K.bcs.Address });
    return (r.objects || []).map((o) => ({ id: o.objectId, pool: Cap.parse(o.content).pool }))
      .filter((x) => K.normalizeSuiAddress(x.pool) === K.normalizeSuiAddress(c.pool));
  }
  // Pays an ended week: `sponsorAmount` from the sponsor balance plus all of that week's run fees, split down `winners`
  function prizePayWeek(c, address, cap, week, winners, sponsorAmount) {
    return send(address, "mainnet", (tx) => {
      tx.moveCall({ target: P(c) + "pay_week", typeArguments: [c.coin], arguments: [tx.object(cap), tx.object(c.pool), tx.pure.u64(week),
        tx.pure.vector("address", winners), tx.pure.u64(BigInt(sponsorAmount)), tx.object.clock()] });
    }, PRIZE_ERRORS);
  }
  function prizeSetFee(c, address, cap, fee) {
    return send(address, "mainnet", (tx) => {
      tx.moveCall({ target: P(c) + "set_run_fee", typeArguments: [c.coin], arguments: [tx.object(cap), tx.object(c.pool), tx.pure.u64(BigInt(fee))] });
    }, PRIZE_ERRORS);
  }
  function prizeWithdraw(c, address, cap, amount) {
    return send(address, "mainnet", (tx) => {
      const coin = tx.moveCall({ target: P(c) + "withdraw", typeArguments: [c.coin], arguments: [tx.object(cap), tx.object(c.pool), tx.pure.u64(BigInt(amount))] });
      tx.transferObjects([coin], address);
    }, PRIZE_ERRORS);
  }
  // One-time setup from the browser: publish the prize contract (bytecode built from move-prize/), then create the pool
  // for `coin`. Returns the new package / pool / admin ids, read from the transactions' effects.
  async function prizeSetup(address, bytecode, coin) {
    const client = await clientFor("mainnet");
    const created = async (digest) => {
      const r = await client.core.waitForTransaction({ digest, include: { objectTypes: true, effects: true } });
      const tx = r.Transaction || r.transaction || r;
      return { changed: (tx.effects && tx.effects.changedObjects) || [], types: tx.objectTypes || {} };
    };
    const pub = await send(address, "mainnet", (tx) => {
      const up = tx.publish({ modules: bytecode.modules, dependencies: bytecode.dependencies });
      tx.transferObjects([up], address);
    });
    const a = await created(pub.digest);
    const pkg = a.changed.find((o) => o.outputState === "PackageWrite" || a.types[o.objectId] === "package");
    if (!pkg) throw new Error("Published, but couldn't find the package id. Transaction: " + pub.digest);
    const made = await send(address, "mainnet", (tx) => { tx.moveCall({ target: pkg.objectId + "::prize::create", typeArguments: [coin] }); });
    const b = await created(made.digest);
    const typeOf = (o) => b.types[o.objectId] || "";
    const pool = b.changed.find((o) => /::prize::Pool</.test(typeOf(o)));
    const admin = b.changed.find((o) => /::prize::PrizeAdmin$/.test(typeOf(o)));
    return { package: pkg.objectId, pool: pool && pool.objectId, admin: admin && admin.objectId, digests: [pub.digest, made.digest] };
  }

  root.SkimWallet = { installed, wallets, connect, disconnect, signMessage, submitRun, topPilots,
    prizeBuyRun, prizeDeposit, prizeAdminCaps, prizePayWeek, prizeSetFee, prizeWithdraw, prizeSetup };
})(typeof self !== "undefined" ? self : this);
