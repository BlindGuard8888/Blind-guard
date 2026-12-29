/**
 * Sourcify v2 verification for a deployed BlindGuard (BSC testnet).
 * Usage: node scripts/verify-sourcify.mjs <address> <creationTxHash>
 * Reads the Hardhat build-info (clean compile required — do NOT run
 * after a coverage-instrumented build without recompiling).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';

const [address, creationTx, identifier] = process.argv.slice(2);
if (!address || !creationTx) throw new Error('usage: verify-sourcify.mjs <address> <creationTxHash>');

const dir = new URL('../../contracts/artifacts/build-info/', import.meta.url);
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && !f.endsWith('.output.json'))
  .map((f) => ({ f, mtime: statSync(new URL(f, dir)).mtimeMs }))
  .sort((a, b) => b.mtime - a.mtime);
let buildInfo;
for (const { f } of files) {
  const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  if (d.input?.sources?.['project/contracts/BlindGuard.sol'] && d.input?.sources?.['project/contracts/BlindGuardFactory.sol']) { buildInfo = d; break; }
}
if (!buildInfo) throw new Error('no build-info containing BlindGuard');

const body = {
  stdJsonInput: buildInfo.input,
  compilerVersion: buildInfo.solcLongVersion,
  contractIdentifier: identifier ?? 'project/contracts/BlindGuard.sol:BlindGuard',
  creationTransactionHash: creationTx,
};
const res = await fetch(`https://sourcify.dev/server/v2/verify/97/${address}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const text = await res.text();
console.log(`POST verify -> ${res.status} ${text.slice(0, 1000)}`);
let verificationId;
try { verificationId = JSON.parse(text).verificationId; } catch { /* already verified shape */ }
if (verificationId) {
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await fetch(`https://sourcify.dev/server/v2/verify/${verificationId}`);
    const st = await s.text();
    console.log(`poll ${i}: ${s.status} ${st.slice(0, 500)}`);
    try {
      const j = JSON.parse(st);
      if (j.isJobCompleted) break;
    } catch { break; }
  }
}
const check = await fetch(
  `https://sourcify.dev/server/v2/contract/97/${address}?fields=matchId,creationMatch,runtimeMatch,verifiedAt`,
);
console.log(`contract check -> ${check.status} ${(await check.text()).slice(0, 1000)}`);
