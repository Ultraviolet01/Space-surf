import { SuiGrpcClient } from '@mysten/sui/grpc';
import { lofi } from './server/lofi.mjs';
const c = new SuiGrpcClient({ network: 'mainnet', baseUrl: 'https://fullnode.mainnet.sui.io:443' });
const L = lofi({ client: c });
for (const a of ['0xd05a8b80cfcdff65d94f163710b547d181258f96388f1968fbcf52e1e01db923','0x046b616f9dc1d7a798f9fd470cf1c558a25b40ed6b0ae8fc52a21a5be369e5ed']) {
  const t = Date.now(); const h = await L.holdings(a); console.log(a.slice(0,8), Date.now()-t, 'ms', h.lofi, h.tier, h.yetis.length, JSON.stringify(h.yetis.slice(0,2)));
}
