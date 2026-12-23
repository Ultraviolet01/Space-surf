// Walrus storage for run records, over the HTTP publisher/aggregator API.
//   store(bytes) -> blob id   (PUT <publisher>/v1/blobs?epochs=N)
//   url(blobId)  -> where anyone can read it back (GET <aggregator>/v1/blobs/<blobId>)
// On testnet, Mysten's public publisher stores blobs for free (testnet data can be wiped when testnet resets).
// On mainnet, storing costs WAL and a little SUI, paid by the publisher: run your own (walrus publisher) or use a
// paid one; WALRUS_PUBLISHER_TOKEN is sent as a Bearer token if your publisher needs one.

export const DEFAULT_AGGREGATOR = { mainnet: "https://aggregator.walrus-mainnet.walrus.space", testnet: "https://aggregator.walrus-testnet.walrus.space" };
// Only testnet has a free public publisher; on mainnet WALRUS_PUBLISHER must be set
export const DEFAULT_PUBLISHER = { testnet: "https://publisher.walrus-testnet.walrus.space" };

export function walrus({ publisher, aggregator, epochs = 5, token = "", fetchImpl = (...a) => fetch(...a), timeoutMs = 20000, shards = 1000 } = {}) {
  const pub = (publisher || "").replace(/\/+$/, "");
  const agg = (aggregator || "").replace(/\/+$/, "");
  return {
    enabled: !!pub,
    // opts.epochs overrides how long this blob is kept (e.g. longer for leaderboard snapshots); opts.timeoutMs how long to wait
    async store(bytes, opts = {}) {
      if (!pub) throw new Error("Walrus publisher is not configured");
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), opts.timeoutMs || timeoutMs);
      try {
        const res = await fetchImpl(pub + "/v1/blobs?epochs=" + Math.max(1, (opts.epochs || epochs) | 0), {
          method: "PUT", body: bytes, signal: ctl.signal,
          headers: { "content-type": "application/octet-stream", ...(token ? { authorization: "Bearer " + token } : {}) },
        });
        const j = await res.json().catch(() => null);
        if (!res.ok || !j) throw new Error("Walrus publisher: HTTP " + res.status);
        const id = j.newlyCreated?.blobObject?.blobId || j.alreadyCertified?.blobId;
        if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("Walrus publisher: no blob id in the reply");
        return id;
      } finally { clearTimeout(timer); }
    },
    url: (blobId) => (agg && blobId ? agg + "/v1/blobs/" + blobId : null),
    // The blob id these bytes will get, worked out here without storing anything (a Walrus blob id comes from its
    // content, encoded across the network's shards). Lets a run be recorded on Sui at once, its file uploaded alongside.
    idOf: pub ? (bytes) => blobIdOf(bytes, shards) : null,
  };
}

// Walrus encodes every blob across all its shards (1000 on testnet and mainnet); the id depends on that count
let wasmClient = null;
export async function blobIdOf(bytes, shards = 1000) {
  wasmClient ||= (async () => {
    const [{ SuiGrpcClient }, { walrus: ext }] = await Promise.all([import("@mysten/sui/grpc"), import("@mysten/walrus")]);
    // No network is used: with the shard count given, the id is computed locally
    return new SuiGrpcClient({ network: "testnet", baseUrl: "https://fullnode.testnet.sui.io:443" }).$extend(ext());
  })().catch((e) => { wasmClient = null; throw e; });
  const c = await wasmClient;
  return (await c.walrus.computeBlobMetadata({ bytes: new Uint8Array(bytes), numShards: shards })).blobId;
}
