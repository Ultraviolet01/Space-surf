// Sui wallet sign-in: the wallet signs the server's challenge with signPersonalMessage (nothing is sent to the chain,
// no gas). We check the signature belongs to the claimed address. Plain keys (ed25519, secp256k1, secp256r1) are
// checked offline; zkLogin accounts (e.g. Slush signed in with Google) need a Sui client, which is used when set.
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { normalizeSuiAddress, isValidSuiAddress } from "@mysten/sui/utils";

export const ADDR_RE = /^0x[0-9a-fA-F]{1,64}$/;

export function normalizeAddress(a) {
  if (typeof a !== "string" || !ADDR_RE.test(a.trim())) return null;
  const n = normalizeSuiAddress(a.trim());
  return isValidSuiAddress(n) ? n : null;
}

export async function verifySuiSignIn({ message, signature, address, client = null }) {
  if (typeof signature !== "string" || !signature) return false;
  const bytes = new TextEncoder().encode(message);
  try {
    await verifyPersonalMessageSignature(bytes, signature, { offline: true, address });
    return true;
  } catch {
    if (!client) return false;
  }
  try {
    await verifyPersonalMessageSignature(bytes, signature, { client, address });
    return true;
  } catch {
    return false;
  }
}

// Server-side Sui client (gRPC), only needed for zkLogin sign-ins. Returns null if it can't be made.
export async function suiClient(network, url) {
  try {
    const { SuiGrpcClient } = await import("@mysten/sui/grpc");
    return new SuiGrpcClient({ network, baseUrl: url || defaultRpc(network) });
  } catch {
    return null;
  }
}

export const defaultRpc = (network) => `https://fullnode.${network}.sui.io:443`;
