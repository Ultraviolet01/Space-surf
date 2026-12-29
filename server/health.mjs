// Live health of everything the game depends on outside its own code: the database (Upstash Redis), Walrus, Sui
// testnet and mainnet, the prize pool, the background queues and the daily jobs. GET /api/health runs these checks;
// scripts/ops.mjs prints them; .github/workflows/health.yml runs them every 6 hours and fails (GitHub emails the
// repository owner) when one of them fails. OPERATIONS.md says what to do for each.
import { normalizeSuiAddress } from "@mysten/sui/utils";

// Each Sui network's chain identifier (the digest of its first checkpoint). A different one means the game is pointed
// at the wrong network, or testnet was reset (then the testnet contracts are gone and must be published again).
export const CHAIN_IDS = {
  mainnet: "4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S",
  testnet: "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD",
};
// The referee's address pays the gas for the run log (testnet) and the Yeti roles (mainnet), in MIST (1 SUI = 1e9)
export const GAS = { warn: 200_000_000n, fail: 20_000_000n };
// How long work may wait on a queue before it's a warning, or a failure (the daily job should have cleared it)
export const QUEUE = { warnMs: 30 * 60_000, failMs: 26 * 3_600_000 };
export const CRON = { flushMs: 26 * 3_600_000, snapshotMs: 8 * 86_400_000 };

const LEVEL = { ok: 0, off: 0, warn: 1, fail: 2 };
export const worst = (checks) => checks.reduce((a, c) => (LEVEL[c.status] > LEVEL[a] ? c.status : a), "ok");

// Error text that's safe to show anyone: short, and never a token
export const safeError = (e) => String((e && e.message) || e || "error").replace(/Bearer\s+\S+/gi, "Bearer …").replace(/\s+/g, " ").slice(0, 160);

// Runs one check with a time limit. fn returns { status, detail, ...facts }; a throw or a timeout is a failure.
export async function check(name, fn, { timeoutMs = 8000, now = Date.now } = {}) {
  const t0 = now();
  let timer;
  try {
    const out = await Promise.race([fn(), new Promise((_, no) => { timer = setTimeout(() => no(new Error("no answer in " + timeoutMs / 1000 + " s")), timeoutMs); })]);
    return { name, ...out, ms: now() - t0 };
  } catch (e) {
    return { name, status: "fail", detail: safeError(e), ms: now() - t0 };
  } finally { clearTimeout(timer); }
}

export const sui = (mist) => (Number(BigInt(mist)) / 1e9).toFixed(3) + " SUI";
export const gasStatus = (mist) => (BigInt(mist) < GAS.fail ? "fail" : BigInt(mist) < GAS.warn ? "warn" : "ok");
export const ago = (ms) => (ms < 90_000 ? Math.round(ms / 1000) + " s" : ms < 5_400_000 ? Math.round(ms / 60_000) + " min" : ms < 172_800_000 ? Math.round(ms / 3_600_000) + " h" : Math.round(ms / 86_400_000) + " days");

// "0x2::sui::SUI"-style types with every address written out in full, so they can be compared
export const fullType = (t) => String(t || "").replace(/0x[0-9a-fA-F]+/g, (a) => normalizeSuiAddress(a));

// One network: its chain id, the game's objects there (each with the type it must have), and the gas payer's balance.
// objects: [{ label, id, type }]; payer: { label, address } or null
export async function chainCheck(client, network, objects, payer) {
  const want = CHAIN_IDS[network];
  const { chainIdentifier } = await client.core.getChainIdentifier();
  const facts = { chainId: chainIdentifier };
  if (want && chainIdentifier !== want) {
    return { status: "fail", ...facts, detail: "The Sui node answers for chain " + chainIdentifier + ", not " + network + " (" + want + ")" +
      (network === "testnet" ? ": if testnet was reset, publish the testnet contracts again" : "") };
  }
  const problems = [], warnings = [];
  if (objects.length) {
    const { objects: got } = await client.core.getObjects({ objectIds: objects.map((o) => o.id) });
    got.forEach((o, i) => {
      const w = objects[i];
      if (o instanceof Error || !o || !o.type) problems.push(w.label + " " + w.id.slice(0, 10) + "… not found on " + network);
      else if (fullType(o.type) !== fullType(w.type)) problems.push(w.label + " is a " + o.type + ", expected " + w.type);
    });
  }
  let gas = null;
  if (payer) {
    const { balance } = await client.core.getBalance({ owner: payer.address, coinType: "0x2::sui::SUI" });
    gas = String(balance.balance);
    const g = gasStatus(gas);
    if (g === "fail") problems.push(payer.label + " has " + sui(gas) + " for gas: send SUI to " + payer.address);
    else if (g === "warn") warnings.push(payer.label + " is low on gas: " + sui(gas) + ", send SUI to " + payer.address);
  }
  const ok = network + " (chain " + chainIdentifier.slice(0, 8) + "…), " + objects.map((o) => o.label).join(", ") + (objects.length ? " found" : "") +
    (gas !== null ? "; " + payer.label + " has " + sui(gas) : "");
  if (payer) facts.payer = payer.address;
  return { status: problems.length ? "fail" : warnings.length ? "warn" : "ok", detail: problems.length ? problems.join("; ") : warnings.length ? warnings.join("; ") + "; " + ok : ok,
    ...facts, objects: objects.length, ...(gas !== null ? { gas } : {}) };
}
