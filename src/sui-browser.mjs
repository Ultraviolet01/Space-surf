// Source of public/vendor/sui.js (build: npm run build:sui). The game has no build step, so the few Sui pieces the
// browser needs are bundled once from the official SDK and committed: wallet discovery (Wallet Standard),
// transactions, BCS, and a client for reading the arcade's Ranks.
export { getWallets } from "@mysten/wallet-standard";
export { Transaction } from "@mysten/sui/transactions";
export { bcs } from "@mysten/sui/bcs";
export { SuiGrpcClient } from "@mysten/sui/grpc";
export { normalizeSuiAddress } from "@mysten/sui/utils";
export { signAndExecuteTransaction } from "@mysten/wallet-standard";
