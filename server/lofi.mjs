// Lofi the Yeti on Sui mainnet: which Mystic Yeti NFTs a wallet holds, and its LOFI balance.
// Space Surf itself runs on testnet; a Sui address is the same on every network, so the server reads the
// player's mainnet holdings with the same address they signed in with. Read-only: nothing is spent or moved.
//
// A Yeti counts as held when it is owned by the address directly, or sits in a kiosk whose owner cap the
// address holds (a plain KioskOwnerCap, or one wrapped in a PersonalKioskCap). The kiosk's own `owner` field
// can be stale, so only the caps are trusted.

export const YETI_TYPE = "0xb07b09b016d28f989b6adda8069096da0c0a0ff6490f6e0866858c023b061bee::mystic_yeti::MysticYeti";
export const LOFI_TYPE = "0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI";
export const LOFI_DECIMALS = 9;
const KIOSK_CAP = "0x2::kiosk::KioskOwnerCap";
const PERSONAL_CAP = "0x0cb4bcc0560340eb1a1b929cabe56b33fc6449820ec8c1980d69bb98b649b802::personal_kiosk::PersonalKioskCap";
export const YETI_IMAGE = (n) => `https://mysticyetinft.wal.app/images/${n}.png`;

// LOFI holder tiers, by whole LOFI held
export const LOFI_TIERS = [
  { id: "whale", name: "LOFI Whale", min: 10_000_000 },
  { id: "gold", name: "LOFI Gold", min: 1_000_000 },
  { id: "silver", name: "LOFI Silver", min: 100_000 },
  { id: "bronze", name: "LOFI Bronze", min: 1_000 },
];
export function lofiTier(whole) {
  const t = LOFI_TIERS.find((x) => whole >= x.min);
  return t ? t.id : null;
}

const normType = (t) => String(t || "").replace(/^0x0*([0-9a-f]+)::/i, (_, a) => "0x" + a.padStart(64, "0") + "::");
const YETI_NORM = normType(YETI_TYPE);
const isYeti = (t) => normType(t) === YETI_NORM;

function yetiFromJson(id, json) {
  const n = Number(json && json.number);
  if (!Number.isInteger(n) || n <= 0) return null;
  // Traits (Fur, Head Gear, Eyes, Mouth ...) from the NFT's on-chain attributes: the game draws the side and back views from them
  const traits = {};
  const list = json && json.attributes && json.attributes.map && json.attributes.map.contents;
  if (Array.isArray(list)) list.forEach((e) => { if (e && typeof e.key === "string" && typeof e.value === "string") traits[e.key] = e.value; });
  return { id, number: n, name: (json && json.name) || "Mystic Yeti #" + n, image: YETI_IMAGE(n), traits };
}

async function all(fetchPage) {
  const out = [];
  let cursor = null;
  for (let i = 0; i < 20; i++) {   // 20 pages is far more than any wallet needs; stops a runaway loop
    const r = await fetchPage(cursor);
    out.push(...r.items);
    if (!r.hasNextPage || !r.cursor) break;
    cursor = r.cursor;
  }
  return out;
}

// client: a Sui client for mainnet with the `core` API (SuiGrpcClient)
export function lofi({ client, ttlMs = 60_000, now = () => Date.now() } = {}) {
  const cache = new Map();
  const owned = (owner, type) => all(async (cursor) => {
    const r = await client.core.listOwnedObjects({ owner, type, cursor, limit: 50, include: { json: true } });
    return { items: r.objects, hasNextPage: r.hasNextPage, cursor: r.cursor };
  });
  const fields = (parentId) => all(async (cursor) => {
    const r = await client.core.listDynamicFields({ parentId, cursor, limit: 50 });
    return { items: r.dynamicFields, hasNextPage: r.hasNextPage, cursor: r.cursor };
  });

  async function yetisOf(owner) {
    const [direct, caps, personal] = await Promise.all([owned(owner, YETI_TYPE), owned(owner, KIOSK_CAP), owned(owner, PERSONAL_CAP)]);
    const yetis = direct.map((o) => yetiFromJson(o.objectId, o.json)).filter(Boolean);
    const kiosks = new Set();
    caps.forEach((o) => o.json && o.json.for && kiosks.add(o.json.for));
    personal.forEach((o) => {
      const cap = o.json && o.json.cap;
      const inner = cap && (cap.for ? cap : Array.isArray(cap.vec) ? cap.vec[0] : null);
      if (inner && inner.for) kiosks.add(inner.for);
    });
    const ids = [];
    await Promise.all([...kiosks].map(async (k) => {
      for (const f of await fields(k)) if (f.$kind === "DynamicObject" && isYeti(f.valueType) && f.childId) ids.push(f.childId);
    }));
    for (let i = 0; i < ids.length; i += 50) {
      const r = await client.core.getObjects({ objectIds: ids.slice(i, i + 50), include: { json: true } });
      r.objects.forEach((o) => { if (o && !(o instanceof Error) && o.json) { const y = yetiFromJson(o.objectId, o.json); if (y) yetis.push(y); } });
    }
    const seen = new Set();
    return yetis.filter((y) => (seen.has(y.number) ? false : seen.add(y.number))).sort((a, b) => a.number - b.number);
  }

  async function lofiOf(owner) {
    const r = await client.core.getBalance({ owner, coinType: LOFI_TYPE });
    const raw = BigInt(r.balance.balance || "0");
    return Number(raw / 10n ** BigInt(LOFI_DECIMALS));
  }

  // { yetis: [{ id, number, name, image }], lofi: whole LOFI, tier }; cached per address for ttlMs
  async function holdings(owner, { fresh = false } = {}) {
    const hit = cache.get(owner);
    if (!fresh && hit && hit.at + ttlMs > now()) return hit.value;
    const [yetis, bal] = await Promise.all([yetisOf(owner), lofiOf(owner).catch(() => 0)]);
    const value = { yetis, lofi: bal, tier: lofiTier(bal) };
    cache.set(owner, { at: now(), value });
    if (cache.size > 5000) cache.delete(cache.keys().next().value);
    return value;
  }

  return { holdings, yetisOf, lofiOf };
}
