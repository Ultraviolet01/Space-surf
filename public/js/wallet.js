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

  root.SkimWallet = { installed, wallets, connect, disconnect, signMessage, submitRun, topPilots };
})(typeof self !== "undefined" ? self : this);
