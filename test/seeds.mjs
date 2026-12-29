// Fixed worlds for tests: the server's run seeds come from this sequence instead of crypto.randomBytes, so every test
// flies the same worlds on every machine (a random world can make the test autopilot crash early, about 1 run in 200
// on long runs, and turn a test that compares distances red at random).
import crypto from "node:crypto";
export const fixedSeeds = (salt = "space-surf-tests") => {
  let n = 0;
  return () => crypto.createHash("sha256").update(salt + ":" + n++).digest("hex").slice(0, 32);
};
