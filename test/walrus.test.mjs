import test from "node:test";
import assert from "node:assert/strict";
import { walrus } from "../server/walrus.mjs";

test("stores a blob with the publisher and reads it back from the aggregator", async () => {
  const calls = [];
  const fake = (reply, status = 200) => async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(reply), { status }); };
  const w = walrus({ publisher: "https://pub/", aggregator: "https://agg", epochs: 3, token: "tok", fetchImpl: fake({ newlyCreated: { blobObject: { blobId: "Abc_123-x" } } }) });
  assert.equal(await w.store(Buffer.from("hi")), "Abc_123-x");
  assert.equal(calls[0].url, "https://pub/v1/blobs?epochs=3");
  assert.equal(calls[0].init.method, "PUT");
  assert.equal(calls[0].init.headers.authorization, "Bearer tok");
  assert.equal(w.url("Abc_123-x"), "https://agg/v1/blobs/Abc_123-x");
  // a blob Walrus already has
  assert.equal(await walrus({ publisher: "https://pub", fetchImpl: fake({ alreadyCertified: { blobId: "Old" } }) }).store(Buffer.from("x")), "Old");
  // errors
  await assert.rejects(walrus({ publisher: "https://pub", fetchImpl: fake({ error: "no" }, 500) }).store(Buffer.from("x")));
  await assert.rejects(walrus({ publisher: "https://pub", fetchImpl: fake({ something: 1 }) }).store(Buffer.from("x")));
  await assert.rejects(walrus({}).store(Buffer.from("x")));
  assert.equal(walrus({}).enabled, false);
});

test("a blob can be kept for longer than the default", async () => {
  let url;
  const w = walrus({ publisher: "https://pub", epochs: 5, fetchImpl: async (u) => { url = u; return new Response(JSON.stringify({ newlyCreated: { blobObject: { blobId: "X" } } })); } });
  await w.store(Buffer.from("x"), { epochs: 50 });
  assert.equal(url, "https://pub/v1/blobs?epochs=50");
  await w.store(Buffer.from("x"));
  assert.equal(url, "https://pub/v1/blobs?epochs=5");
});
