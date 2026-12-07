// A pretend Sui wallet for tests: a real ed25519 keypair made from a label, signing exactly like a wallet's
// signPersonalMessage (Sui's intent + BCS + blake2b scheme, from the official SDK).
import crypto from "node:crypto";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";

export function testWallet(label) {
  const kp = Ed25519Keypair.fromSecretKey(crypto.createHash("sha256").update("wallet:" + label).digest());
  const address = kp.toSuiAddress();
  async function signPersonalMessage(message) {
    const bytes = typeof message === "string" ? new TextEncoder().encode(message) : message;
    return (await kp.signPersonalMessage(bytes)).signature;
  }
  return { address, keypair: kp, signPersonalMessage };
}
