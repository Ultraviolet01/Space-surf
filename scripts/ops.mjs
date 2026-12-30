#!/usr/bin/env node
// Operations from a terminal (OPERATIONS.md is the runbook).
//
//   node scripts/ops.mjs health [--site URL] [--summary FILE] [--expect-cup-log ID]
//                                                                every live check, one line each; exits 1 if one fails.
//                                                                Also shows where /api/config says Cup runs are recorded;
//                                                                with --expect-cup-log, fails unless it's that mainnet log
//   node scripts/ops.mjs failed                                  run records the run log gave up on, with their errors *
//   node scripts/ops.mjs retry                                   sends those again, then runs the queue job now *
//   node scripts/ops.mjs flush                                   runs the daily queue job now (run log, Walrus, Yeti roles) *
//   node scripts/ops.mjs walrus-drill                            stores a small file on Walrus testnet through an outage and back
//
// * needs CRON_SECRET in the environment (the same value as on Vercel). --site defaults to the live game.
// `health` uses nothing but fetch, so the monitor workflow runs it without installing anything.
import fs from "node:fs";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf("--" + name); return i >= 0 ? args[i + 1] : dflt; };
const SITE = (opt("site", process.env.SPACE_SURF_SITE || "https://space-surf.vercel.app")).replace(/\/+$/, "");
const ICON = { ok: "✓", warn: "!", fail: "✗", off: "-" };

async function api(method, path, { secret = false } = {}) {
  const headers = {};
  if (secret) {
    if (!process.env.CRON_SECRET) { console.error("Set CRON_SECRET (the value on Vercel) to run this."); process.exit(2); }
    headers.authorization = "Bearer " + process.env.CRON_SECRET;
  }
  const res = await fetch(SITE + path, { method, headers, signal: AbortSignal.timeout(60_000) });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function health() {
  let r;
  try { r = await api("GET", "/api/health"); }
  catch (e) { console.log("✗ " + SITE + " doesn't answer: " + e.message); process.exitCode = 1; return; }
  const h = r.body;
  if (!h || !Array.isArray(h.checks)) { console.log("✗ " + SITE + "/api/health answered HTTP " + r.status + " without checks"); process.exitCode = 1; return; }
  console.log("Space Surf health at " + h.checkedAt + " (" + SITE + "): " + h.status.toUpperCase());
  for (const c of h.checks) {
    console.log(" " + ICON[c.status] + " " + c.name.padEnd(15) + " " + c.status.padEnd(4) + " " + String(c.ms).padStart(5) + " ms  " + c.detail);
    // GitHub Actions shows these as annotations on the run
    if (process.env.GITHUB_ACTIONS && c.status === "warn") console.log("::warning title=" + c.name + "::" + c.detail);
    if (process.env.GITHUB_ACTIONS && c.status === "fail") console.log("::error title=" + c.name + "::" + c.detail);
  }
  const summary = opt("summary");
  if (summary) {
    fs.appendFileSync(summary, "### Space Surf live health: " + h.status.toUpperCase() + "\n\nChecked " + h.checkedAt + " at " + SITE + "/api/health\n\n| | Check | Status | Time | Detail |\n|---|---|---|---|---|\n" +
      h.checks.map((c) => "| " + ICON[c.status] + " | " + c.name + " | " + c.status + " | " + c.ms + " ms | " + String(c.detail).replace(/\|/g, "\\|") + " |").join("\n") +
      "\n\nWhat to do for each: [OPERATIONS.md](../blob/main/OPERATIONS.md)\n");
  }
  if (h.status === "fail") process.exitCode = 1;
  await cupLogConfig(summary);
}

// What the live site's own config says about the Cup's run log (the game and the game-over card use the same answer)
async function cupLogConfig(summary) {
  const expect = (opt("expect-cup-log", "") || "").toLowerCase();
  let line, ok = true;
  try {
    const c = (await api("GET", "/api/config")).body || {};
    const log = c.cupLog;
    if (log && log.network === "mainnet") line = "Cup runs are recorded on Sui " + log.network + ", run log " + log.object + " (package " + log.package + ")";
    else { line = "Cup runs are NOT recorded on mainnet: /api/config has no cupLog, so they go to the " + (c.network || "?") + " run log"; ok = !c.prize; }
    if (expect && (!log || log.network !== "mainnet" || String(log.object).toLowerCase() !== expect)) { ok = false; line += "; expected the mainnet run log " + expect; }
  } catch (e) { line = "couldn't read " + SITE + "/api/config: " + e.message; ok = false; }
  console.log((ok ? " ✓ " : " ✗ ") + "config".padEnd(15) + " " + (ok ? "ok  " : "fail") + "           " + line);
  if (process.env.GITHUB_ACTIONS && !ok) console.log("::error title=cup-log config::" + line);
  if (summary) fs.appendFileSync(summary, "\n**" + SITE + "/api/config:** " + (ok ? "✓ " : "✗ ") + line + "\n");
  if (!ok) process.exitCode = 1;
}

async function failed() {
  const r = await api("GET", "/api/ops/failed", { secret: true });
  if (r.status !== 200) { console.log("HTTP " + r.status + ": " + JSON.stringify(r.body)); process.exitCode = 1; return; }
  console.log(r.body.count + " run record(s) the run log gave up on" + (r.body.count ? ":" : ""));
  for (const x of r.body.runs) console.log("  " + x.run + "  " + (x.gone ? "(gone)" : (x.mode || "") + " " + (x.points ?? "") + " pts, " + x.tries + " tries: " + (x.error || "")));
}

async function post(path, what) {
  const r = await api(path === "/api/runlog/flush" ? "GET" : "POST", path, { secret: true });
  console.log(what + ": HTTP " + r.status + " " + JSON.stringify(r.body));
  if (r.status !== 200) process.exitCode = 1;
}

// A real round trip on Walrus testnet through a publisher outage: the file's id is worked out first (as the server does
// before recording a run on Sui), the upload fails against a publisher that isn't there, then succeeds against the
// real one under the same id, and the aggregator hands back the same bytes. An unknown id reads as "not found".
async function walrusDrill() {
  const { walrus, DEFAULT_PUBLISHER, DEFAULT_AGGREGATOR } = await import("../server/walrus.mjs");
  const real = walrus({ publisher: DEFAULT_PUBLISHER.testnet, aggregator: DEFAULT_AGGREGATOR.testnet, epochs: 1 });
  const down = walrus({ publisher: DEFAULT_PUBLISHER.testnet + "/no-such-publisher", aggregator: DEFAULT_AGGREGATOR.testnet, epochs: 1, timeoutMs: 15_000 });
  const bytes = Buffer.from(JSON.stringify({ drill: "space-surf walrus drill", at: new Date().toISOString(), nonce: Math.random().toString(36).slice(2) }));
  const step = async (label, fn) => { const t0 = Date.now(); try { const v = await fn(); console.log("  ✓ " + label + " (" + (Date.now() - t0) + " ms)" + (v ? ": " + v : "")); return v; } catch (e) { console.log("  ✗ " + label + " (" + (Date.now() - t0) + " ms): " + e.message); throw e; } };
  console.log("Walrus testnet drill, " + bytes.length + " bytes");
  const planned = await step("blob id worked out locally, before storing", () => real.idOf(bytes));
  await step("upload while the publisher is down fails cleanly (the server keeps the file queued)", async () => {
    try { await down.store(bytes); } catch (e) { return "refused as expected (" + e.message + ")"; }
    throw new Error("the broken publisher accepted the file");
  });
  const id = await step("upload once the publisher is back", () => real.store(bytes));
  if (id !== planned) throw new Error("stored as " + id + ", planned " + planned);
  console.log("  ✓ stored under the planned id");
  await step("read back through the aggregator", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await fetch(real.url(id), { signal: AbortSignal.timeout(20_000) });
      if (res.ok) { const back = Buffer.from(await res.arrayBuffer()); if (!back.equals(bytes)) throw new Error("different bytes came back"); return "same " + back.length + " bytes, " + real.url(id); }
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error("not readable after 10 tries");
  });
  await step("an id Walrus doesn't have reads as not found", async () => {
    const res = await fetch(real.url("A".repeat(43)), { signal: AbortSignal.timeout(20_000) });
    if (res.status !== 404) throw new Error("HTTP " + res.status);
    return "HTTP 404";
  });
  const p = await step("health ping (publisher /status, aggregator reads the file)", async () => { const r = await real.ping(id); if (!r.publisher.ok || !r.aggregator.ok) throw new Error(JSON.stringify(r)); return "publisher " + r.publisher.ms + " ms, aggregator " + r.aggregator.ms + " ms"; });
  return p;
}

const cmd = args[0];
const run = { health, failed, retry: () => post("/api/ops/retry", "retry"), flush: () => post("/api/runlog/flush", "flush"), "walrus-drill": walrusDrill }[cmd];
if (!run) { console.log(fs.readFileSync(new URL(import.meta.url)).toString().split("\n").slice(1, 11).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")); process.exit(cmd ? 2 : 0); }
await run().catch((e) => { console.error(e.message); process.exitCode = 1; });
