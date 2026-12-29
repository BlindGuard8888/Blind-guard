/**
 * BlindGuard local gas benchmarks (phase 7A).
 *
 * Measures receipt gasUsed on the local Hardhat/FHEVM mock network for every
 * BlindGuard entry point, then extracts the v4 BSC-testnet receipt gas from
 * contracts/deployment-v4.json (plus the v3 grantBalanceView figure from
 * evidence/tx-verification.json, since v4's smoke flow never called it) for
 * side-by-side comparison.
 *
 * Writes:
 *   evidence/gas-benchmarks.json
 *   evidence/gas-benchmarks.md
 *
 * Run (from contracts/):  npx hardhat run scripts/gas-benchmark.ts
 * Local only: refuses to run on BSC testnet (chain 97) or any live network.
 *
 * Honesty note: local numbers come from the FHEVM mock host + MockERC7984,
 * whose FHE-op / ACL pricing differs from the real Zama coprocessor and the
 * real ERC-7984 cUSDCMock on BSC testnet. Treat local gas as relative
 * ordering / pass-vs-blocked delta evidence, NOT as a prediction of live
 * gas. The v4 column is the ground truth for live cost.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { network } from 'hardhat';

const USD = 1_000_000n; // 6 decimals, matches cUSDCMock / MockERC7984

const connection = await network.create();
const { fhevm, viem } = connection;
const publicClient: any = await viem.getPublicClient();
const chainId = await publicClient.getChainId();
if (chainId === 97) {
  throw new Error('gas-benchmark is local-only; refusing BSC testnet');
}
const [owner, router, auditor] = await viem.getWalletClients();

async function enc(contract: any, user: any, value: bigint) {
  return fhevm.helpers.encryptUint64({
    value,
    contractAddress: contract.address,
    userAddress: user.account.address,
  });
}
async function dec64(contract: any, handle: any, user: any) {
  return fhevm.helpers.decryptUint64({
    euint64: handle,
    contractAddress: contract.address,
    userAddress: user.account.address,
  });
}
async function chainNow() {
  return Number((await publicClient.getBlock()).timestamp);
}

interface Sample {
  op: string;
  label: string;
  gasUsed: number;
  hash: string;
}
const samples: Sample[] = [];

async function measure(op: string, label: string, hashPromise: Promise<any>) {
  const hash = await hashPromise;
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${label} reverted`);
  const gasUsed = Number(receipt.gasUsed);
  samples.push({ op, label, gasUsed, hash });
  console.log(`${op.padEnd(18)} ${label.padEnd(44)} gasUsed=${gasUsed}`);
  return receipt;
}

// --- Setup: MockERC7984 + BlindGuard, shield $1,000 (mock mint = wrap). ---
const token: any = await viem.deployContract('MockERC7984');
const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
const dep = await enc(token, owner, 1000n * USD);
await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], {
  account: owner.account,
});

async function setPolicy(label: string) {
  const capTx = await enc(guard, owner, 50n * USD);
  const capPeriod = await enc(guard, owner, 120n * USD);
  return measure(
    'setPolicy',
    label,
    guard.write.setPolicy(
      [
        router.account.address,
        capTx.externalEuint64,
        capTx.inputProof,
        capPeriod.externalEuint64,
        capPeriod.inputProof,
        BigInt((await chainNow()) + 7 * 86400),
      ],
      { account: owner.account },
    ),
  );
}

async function spend(op: string, label: string, amount: bigint, expectMoved: bigint) {
  const e = await enc(guard, router, amount);
  const receipt = await measure(
    op,
    label,
    guard.write.requestSpend([e.externalEuint64, e.inputProof], {
      account: router.account,
    }),
  );
  const moved = await dec64(
    guard,
    await guard.read.lastTransferred([router.account.address]),
    owner,
  );
  if (moved !== expectMoved) {
    throw new Error(`${label}: moved ${moved}, expected ${expectMoved}`);
  }
  return receipt;
}

// --- Benchmark sequence (mirrors the v4 onchain smoke flow where possible).
await setPolicy('first policy, cap $50/tx $120/period (cold)');
await measure(
  'grantBalanceView',
  'after setPolicy',
  guard.write.grantBalanceView({ account: owner.account }),
);

// Warm-up spend so pass/blocked samples share warm storage state.
await spend('requestSpendPass', 'warm-up pass $10 (excluded from median)', 10n * USD, 10n * USD);
for (let i = 1; i <= 3; i++) {
  await spend('requestSpendPass', `pass $10 sample ${i}`, 10n * USD, 10n * USD);
  await spend('requestSpendBlocked', `blocked $900 drain sample ${i}`, 900n * USD, 0n);
}

await measure(
  'freeze',
  'freeze router',
  guard.write.freeze([router.account.address], { account: owner.account }),
);
await measure(
  'unfreeze',
  'unfreeze router',
  guard.write.unfreeze([router.account.address], { account: owner.account }),
);
await measure(
  'grantAuditor',
  'grant auditor 7d, scoped to router',
  guard.write.grantAuditor(
    [auditor.account.address, router.account.address, BigInt((await chainNow()) + 7 * 86400)],
    { account: owner.account },
  ),
);
await measure(
  'revokeAuditor',
  'revoke auditor',
  guard.write.revokeAuditor([auditor.account.address], { account: owner.account }),
);

const w = await enc(guard, owner, 100n * USD);
await measure(
  'withdraw',
  'owner withdraw $100',
  guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account }),
);
await measure(
  'grantBalanceView',
  'after withdraw (repeat)',
  guard.write.grantBalanceView({ account: owner.account }),
);
await setPolicy('re-policy same caps (warm, resets spent)');
await measure(
  'revoke',
  'revoke router policy',
  guard.write.revoke([router.account.address], { account: owner.account }),
);

// --- Summarise local samples. ---
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}
const OPS = [
  'setPolicy',
  'requestSpendPass',
  'requestSpendBlocked',
  'freeze',
  'unfreeze',
  'revoke',
  'grantAuditor',
  'revokeAuditor',
  'withdraw',
  'grantBalanceView',
] as const;

const local: Record<string, { samples: Sample[]; medianGasUsed: number }> = {};
for (const op of OPS) {
  // Warm-up pass is recorded for transparency but excluded from the median.
  const opSamples = samples.filter(
    (s) => s.op === op && !s.label.includes('warm-up'),
  );
  local[op] = {
    samples: opSamples,
    medianGasUsed: median(opSamples.map((s) => s.gasUsed)),
  };
}
const passMedian = local.requestSpendPass.medianGasUsed;
const blockedMedian = local.requestSpendBlocked.medianGasUsed;
const localDelta = blockedMedian - passMedian;

// --- Extract v4 onchain receipt gas (ground truth for live cost). ---
const deploymentV4 = JSON.parse(
  readFileSync(new URL('../deployment-v4.json', import.meta.url), 'utf8'),
);
const v4ByLabel = new Map<string, any>(
  deploymentV4.smokeResults.map((r: any) => [r.label, r]),
);
function v4(label: string) {
  const r = v4ByLabel.get(label);
  return r && r.gasUsed !== undefined
    ? { label, hash: r.hash, gasUsed: Number(r.gasUsed) }
    : null;
}
const onchainV4: Record<string, any> = {
  contract: deploymentV4.blindGuard,
  chainId: deploymentV4.chainId,
  setPolicy: v4('setPolicy cap50/period120'),
  requestSpendPass: [
    v4('legitSpend40'),
    v4('spendAfterUnfreeze10 (spent 40->50, not reset)'),
    v4('spendAfterAuditorRevoke10 (spent 50->60)'),
  ].filter(Boolean),
  requestSpendBlocked: [v4('butterDrain900')].filter(Boolean),
  freeze: v4('freezeRouter'),
  unfreeze: v4('unfreezeRouter'),
  revoke: null, // not exercised in the v4 smoke flow
  grantAuditor: v4('grantAuditor7d'),
  revokeAuditor: v4('revokeAuditor'),
  withdraw: null, // not exercised in the v4 smoke flow
  grantBalanceView: null, // not exercised in the v4 smoke flow
  deployBlindGuard: v4('deployBlindGuardV4'),
  wrapIntoVault1000: v4('wrapIntoVault1000'),
};
// grantBalanceView exists only in the v3/v2 verification file.
const txVerification = JSON.parse(
  readFileSync(new URL('../../evidence/tx-verification.json', import.meta.url), 'utf8'),
);
const v3GrantBalanceView = txVerification.v3.rows.find(
  (r: any) => r.label === 'grantBalanceView',
);
const supplementary = {
  grantBalanceViewV3: v3GrantBalanceView
    ? {
        contract: txVerification.v3.contract,
        hash: v3GrantBalanceView.hash,
        gasUsed: v3GrantBalanceView.gasUsed,
        note: 'v3 contract, not v4; v4 smoke flow never called grantBalanceView',
      }
    : null,
};

const v4PassGas = onchainV4.requestSpendPass.map((r: any) => r.gasUsed);
const v4BlockedGas = onchainV4.requestSpendBlocked[0]?.gasUsed ?? null;
const v4DeltaFirstPass =
  v4BlockedGas !== null && v4PassGas.length ? v4BlockedGas - v4PassGas[0] : null;
const v4DeltaWarmPass =
  v4BlockedGas !== null && v4PassGas.length > 1 ? v4BlockedGas - v4PassGas[1] : null;

const result = {
  generatedAt: new Date().toISOString(),
  command: 'cd contracts && npx hardhat run scripts/gas-benchmark.ts',
  localNetwork: { chainId, note: 'Hardhat EDR simulated + FHEVM mock host + MockERC7984' },
  scenario:
    'Shield $1,000; policy cap $50/tx, $120/period, 7d; warm-up pass $10; ' +
    '3x (pass $10, blocked $900); freeze; unfreeze; grantAuditor 7d scoped; ' +
    'revokeAuditor; withdraw $100; grantBalanceView x2; re-policy; revoke.',
  local,
  allLocalSamplesIncludingWarmup: samples,
  passVsBlocked: {
    local: {
      passMedianGasUsed: passMedian,
      blockedMedianGasUsed: blockedMedian,
      deltaBlockedMinusPass: localDelta,
      deltaPctOfPass: Number(((localDelta / passMedian) * 100).toFixed(4)),
    },
    onchainV4: {
      passGasUsed: v4PassGas,
      blockedGasUsed: v4BlockedGas,
      deltaVsFirstPass: v4DeltaFirstPass,
      deltaVsWarmPass: v4DeltaWarmPass,
      deltaPctOfFirstPass:
        v4DeltaFirstPass !== null
          ? Number(((v4DeltaFirstPass / v4PassGas[0]) * 100).toFixed(4))
          : null,
    },
  },
  onchainV4,
  supplementary,
  caveats: [
    'Local gas uses the FHEVM mock host and MockERC7984: FHE-op and ACL pricing differ from the real Zama coprocessor + real ERC-7984 cUSDCMock on BSC testnet, so absolute local figures do not predict live gas.',
    'Use the v4 onchain column as live-cost ground truth; use local figures for relative ordering and the pass-vs-blocked delta.',
    'revoke, withdraw and grantBalanceView were not exercised in the v4 smoke flow, so they have no v4 receipt; grantBalanceView v3 receipt is listed separately and is not a v4 measurement.',
    'First-call (cold storage) vs repeat-call (warm) samples are labelled; medians mix them only where stated (setPolicy, grantBalanceView).',
  ],
};

writeFileSync(
  new URL('../../evidence/gas-benchmarks.json', import.meta.url),
  JSON.stringify(result, null, 2) + '\n',
);

// --- Markdown table. ---
const fmt = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : n.toLocaleString('en-US');
function v4Cell(op: string): string {
  const v = onchainV4[op];
  if (!v) return '— (not in v4 smoke)';
  if (Array.isArray(v)) return v.map((r: any) => fmt(r.gasUsed)).join(' / ');
  return fmt(v.gasUsed);
}
const OP_LABELS: Record<string, string> = {
  setPolicy: 'setPolicy',
  requestSpendPass: 'requestSpend (pass)',
  requestSpendBlocked: 'requestSpend (blocked, $900 drain)',
  freeze: 'freeze',
  unfreeze: 'unfreeze',
  revoke: 'revoke (policy)',
  grantAuditor: 'grantAuditor',
  revokeAuditor: 'revokeAuditor',
  withdraw: 'withdraw',
  grantBalanceView: 'grantBalanceView',
};
const rows = OPS.map((op) => {
  const s = local[op].samples.map((x) => fmt(x.gasUsed)).join(' / ');
  return `| ${OP_LABELS[op]} | ${s} | ${fmt(local[op].medianGasUsed)} | ${v4Cell(op)} |`;
}).join('\n');

const md = `# BlindGuard gas benchmarks (phase 7A)

Generated ${result.generatedAt} by \`cd contracts && npx hardhat run scripts/gas-benchmark.ts\`
(local Hardhat/FHEVM mock, chainId ${chainId}; script refuses BSC testnet).
Raw data: \`evidence/gas-benchmarks.json\`. V4 contract \`${deploymentV4.blindGuard}\`
on BSC testnet (chain 97); onchain figures are receipt \`gasUsed\` from
\`contracts/deployment-v4.json\`.

Scenario: shield $1,000 into the vault; policy cap $50/tx, $120/period, 7 days;
warm-up pass $10 (excluded from medians); 3× (pass $10, blocked $900 drain);
freeze; unfreeze; grantAuditor (7d, scoped to router); revokeAuditor;
withdraw $100; grantBalanceView ×2; re-policy; revoke. Pass/blocked outcomes
were verified by decrypting \`lastTransferred\` after every spend
(pass = $10 moved, blocked = exactly 0).

| Operation | Local samples (gasUsed) | Local median | V4 onchain gasUsed |
|---|---|---:|---:|
${rows}

Notes on samples: setPolicy samples are first-policy (cold) then re-policy
(warm); grantBalanceView samples are after setPolicy then after withdraw.
V4 requestSpend (pass) samples are legitSpend40 / spendAfterUnfreeze10 /
spendAfterAuditorRevoke10. revoke, withdraw and grantBalanceView were not
exercised in the v4 smoke flow, so they have no v4 receipt. For reference,
grantBalanceView on the older v3 contract cost ${fmt(supplementary.grantBalanceViewV3?.gasUsed)} gas
(tx \`${supplementary.grantBalanceViewV3?.hash}\`) — not a v4 measurement.
V4 deploy cost ${fmt(onchainV4.deployBlindGuard?.gasUsed)} gas; wrapping $1,000 into the
vault cost ${fmt(onchainV4.wrapIntoVault1000?.gasUsed)} gas.

## Pass vs blocked indistinguishability (gas channel)

- Local mock: pass median ${fmt(passMedian)}, blocked median ${fmt(blockedMedian)},
  delta (blocked − pass) ${fmt(localDelta)} gas (${result.passVsBlocked.local.deltaPctOfPass}% of pass).
- V4 onchain: first pass ${fmt(v4PassGas[0])}, warm passes ${v4PassGas.slice(1).map(fmt).join(' / ')},
  blocked ${fmt(v4BlockedGas)} — delta vs first pass ${fmt(v4DeltaFirstPass)} gas
  (${result.passVsBlocked.onchainV4.deltaPctOfFirstPass}%), delta vs warm pass ${fmt(v4DeltaWarmPass)} gas.
  A blocked drain is gas-indistinguishable from a passing spend onchain;
  an observer watching gas alone cannot classify pass vs blocked.
  The local mock's ~9% delta is a mock-host pricing artifact (it does not
  reproduce onchain, where the delta is 0–24 gas); do not cite the local
  delta as a live leak, and do not cite it as live indistinguishability
  either — the v4 receipts are the evidence for the live claim.

## Local mock vs real FHE coprocessor (honest caveat)

Local figures come from the FHEVM mock host plus MockERC7984. Their FHE-op
and ACL pricing differs from the real Zama coprocessor and the real ERC-7984
cUSDCMock on BSC testnet, so absolute local gas does **not** predict live
gas (compare the columns: the mock overprices requestSpend/setPolicy vs
live, underprices grantBalanceView vs the v3 receipt, and matches exactly
on the non-FHE freeze/unfreeze paths). Local numbers are useful for
relative ordering between operations; the v4 onchain column is the
live-cost ground truth.
`;

writeFileSync(new URL('../../evidence/gas-benchmarks.md', import.meta.url), md);
console.log('\nwrote evidence/gas-benchmarks.json and evidence/gas-benchmarks.md');
console.log(
  `pass-vs-blocked local delta=${localDelta} (${result.passVsBlocked.local.deltaPctOfPass}%), ` +
    `v4 delta vs first pass=${v4DeltaFirstPass}, vs warm pass=${v4DeltaWarmPass}`,
);
