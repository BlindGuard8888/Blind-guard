/**
 * Extended onchain smoke for deployed BlindGuard on BSC testnet (chain 97).
 * Uses @zama-fhe/sdk node transport for real FHE encrypt/decrypt.
 * Keys read from contracts/.env.deploy (never printed). Testnet only.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, defineChain, http, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';

const GUARD = process.env.BLINDGUARD_ADDRESS ?? '0x3a8631a538724567996e7decd39e31932b6cf258';
const CUSDC = '0xbD875FBC6048461f703691793049Da082CeF9e78';
const USDC = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
const RPC = 'https://bsc-testnet-rpc.publicnode.com';
const USD = 1_000_000n;

const env = Object.fromEntries(
  readFileSync(new URL('../../contracts/.env.deploy', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }),
);
const owner = privateKeyToAccount(env.DEPLOYER_PRIVATE_KEY);
const router = privateKeyToAccount(env.ALICE_PRIVATE_KEY);

const chain = defineChain({
  id: 97, name: 'BNB Smart Chain Testnet',
  nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const publicClient = createPublicClient({ chain, transport: http(RPC) });
const ownerWallet = createWalletClient({ account: owner, chain, transport: http(RPC) });
const routerWallet = createWalletClient({ account: router, chain, transport: http(RPC) });

function makeSdk(walletClient) {
  return new ZamaSDK(createConfig({
    chains: [{ ...bscTestnetFhe, network: RPC }],
    publicClient, walletClient,
    relayers: { 97: node() },
  }));
}
const ownerSdk = makeSdk(ownerWallet);
const routerSdk = makeSdk(routerWallet);

const abi = [
  { type: 'function', name: 'setPolicy', stateMutability: 'nonpayable', inputs: [{name:'spender',type:'address'},{name:'a',type:'bytes32'},{name:'ap',type:'bytes'},{name:'b',type:'bytes32'},{name:'bp',type:'bytes'},{name:'expiry',type:'uint256'}], outputs: [] },
  { type: 'function', name: 'requestSpend', stateMutability: 'nonpayable', inputs: [{name:'input',type:'bytes32'},{name:'proof',type:'bytes'}], outputs: [] },
  { type: 'function', name: 'withdraw', stateMutability: 'nonpayable', inputs: [{name:'input',type:'bytes32'},{name:'proof',type:'bytes'}], outputs: [] },
  { type: 'function', name: 'grantBalanceView', stateMutability: 'nonpayable', inputs: [], outputs: [] },
  { type: 'function', name: 'freeze', stateMutability: 'nonpayable', inputs: [{name:'spender',type:'address'}], outputs: [] },
  { type: 'function', name: 'freezeAll', stateMutability: 'nonpayable', inputs: [], outputs: [] },
  { type: 'function', name: 'unfreezeAll', stateMutability: 'nonpayable', inputs: [], outputs: [] },
  { type: 'function', name: 'revoke', stateMutability: 'nonpayable', inputs: [{name:'spender',type:'address'}], outputs: [] },
  { type: 'function', name: 'policyMeta', stateMutability: 'view', inputs: [{name:'spender',type:'address'}], outputs: [{name:'active',type:'bool'},{name:'frozen',type:'bool'},{name:'expiry',type:'uint256'}] },
  { type: 'function', name: 'vaultBalance', stateMutability: 'view', inputs: [], outputs: [{type:'bytes32'}] },
  { type: 'function', name: 'spent', stateMutability: 'view', inputs: [{name:'spender',type:'address'}], outputs: [{type:'bytes32'}] },
  { type: 'function', name: 'lastResult', stateMutability: 'view', inputs: [{name:'spender',type:'address'}], outputs: [{type:'bytes32'}] },
  { type: 'function', name: 'lastTransferred', stateMutability: 'view', inputs: [{name:'spender',type:'address'}], outputs: [{type:'bytes32'}] },
  { type: 'function', name: 'owner', stateMutability: 'view', inputs: [], outputs: [{type:'address'}] },
  { type: 'function', name: 'token', stateMutability: 'view', inputs: [], outputs: [{type:'address'}] },
];

const results = [];
const balanceBefore = await publicClient.getBalance({ address: owner.address });
console.log(`owner ${owner.address} router ${router.address} guard ${GUARD}`);
console.log(`owner balance before: ${balanceBefore} wei`);

async function tx(label, wallet, functionName, args, expectRevert = false) {
  const t0 = new Date().toISOString();
  try {
    const hash = await wallet.writeContract({ address: GUARD, abi, functionName, args, account: wallet.account, chain });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const ok = receipt.status === 'success';
    results.push({ label, hash, status: receipt.status, gasUsed: receipt.gasUsed.toString(), at: t0, expectRevert });
    console.log(`${label}: ${hash} status=${receipt.status} gas=${receipt.gasUsed}`);
    if (!ok && !expectRevert) throw new Error(`${label} reverted onchain`);
    return { hash, receipt, ok };
  } catch (e) {
    const msg = (e.shortMessage ?? e.message ?? String(e)).slice(0, 300);
    results.push({ label, status: 'revert/error', error: msg, at: t0, expectRevert });
    console.log(`${label}: REVERT/ERROR ${msg}`);
    if (!expectRevert) throw e;
    return { ok: false };
  }
}

async function enc(sdk, account, values) {
  return sdk.encrypt({
    values: values.map((value) => ({ value, type: 'euint64' })),
    contractAddress: GUARD, userAddress: account.address,
  });
}

let permitGranted = false;
async function decryptHandles(handles) {
  if (!permitGranted) { await ownerSdk.permits.grantPermit([GUARD, CUSDC]); permitGranted = true; }
  return ownerSdk.decryption.decryptValues(handles.map((encryptedValue) => ({ encryptedValue, contractAddress: GUARD })));
}
async function lastOutcome() {
  const [r, t, s] = await Promise.all([
    publicClient.readContract({ address: GUARD, abi, functionName: 'lastResult', args: [router.address] }),
    publicClient.readContract({ address: GUARD, abi, functionName: 'lastTransferred', args: [router.address] }),
    publicClient.readContract({ address: GUARD, abi, functionName: 'spent', args: [router.address] }),
  ]);
  const v = await decryptHandles([r, t, s]);
  return { pass: Boolean(v[r]), transferred: BigInt(v[t] ?? 0), spent: BigInt(v[s] ?? 0) };
}

async function spend(label, dollars, expectPass) {
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [BigInt(dollars) * USD]);
  await tx(label, routerWallet, 'requestSpend', [encryptedValues[0], inputProof]);
  const o = await lastOutcome();
  const moved = Number(o.transferred) / 1e6;
  console.log(`  -> pass=${o.pass} transferred=$${moved} spent=$${Number(o.spent) / 1e6} expectPass=${expectPass}`);
  results[results.length - 1].outcome = { pass: o.pass, transferredUSD: moved, spentUSD: Number(o.spent) / 1e6, expectPass, verdict: o.pass === expectPass && (expectPass ? moved === dollars : moved === 0) ? 'PASS' : 'FAIL' };
  if (results[results.length - 1].outcome.verdict === 'FAIL') throw new Error(`${label} outcome mismatch`);
  return o;
}

async function setPolicy(label) {
  const { encryptedValues, inputProof } = await enc(ownerSdk, owner, [50n * USD, 120n * USD]);
  const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
  await tx(label, ownerWallet, 'setPolicy', [router.address, encryptedValues[0], inputProof, encryptedValues[1], inputProof, expiry]);
}

// fund router gas
{
  const hash = await ownerWallet.sendTransaction({ to: router.address, value: parseEther('0.01'), account: owner, chain });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  results.push({ label: 'fundRouterGas', hash, status: receipt.status, gasUsed: receipt.gasUsed.toString(), at: new Date().toISOString() });
  console.log(`fundRouterGas: ${hash}`);
}

await setPolicy('setPolicy cap50/period120');
await spend('legitSpend40', 40, true);
await spend('butterDrain900', 900, false);
await spend('exactCapSpend50 (spent 40->90)', 50, true);
await spend('slowDrain31 over period cap (90+31>120)', 31, false);
await spend('exactPeriodSpend30 (90->120)', 30, true);
await spend('oneDollarOverPeriod1', 1, false);
await tx('freezeRouter', ownerWallet, 'freeze', [router.address]);
{
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [10n * USD]);
  await tx('spendWhileFrozen (expect revert)', routerWallet, 'requestSpend', [encryptedValues[0], inputProof], true);
}
await setPolicy('rePolicyAfterFreeze (resets spent, unfreezes)');
await spend('spendAfterRePolicy10', 10, true);
await tx('revokeRouter', ownerWallet, 'revoke', [router.address]);
{
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [10n * USD]);
  await tx('spendAfterRevoke (expect revert)', routerWallet, 'requestSpend', [encryptedValues[0], inputProof], true);
}
await setPolicy('rePolicyAfterRevoke');
await tx('freezeAll', ownerWallet, 'freezeAll', []);
{
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [10n * USD]);
  await tx('spendWhileFreezeAll (expect revert)', routerWallet, 'requestSpend', [encryptedValues[0], inputProof], true);
}
await tx('unfreezeAll', ownerWallet, 'unfreezeAll', []);
await spend('spendAfterUnfreezeAll10', 10, true);
{
  const { encryptedValues, inputProof } = await enc(ownerSdk, owner, [100n * USD]);
  await tx('ownerWithdraw100', ownerWallet, 'withdraw', [encryptedValues[0], inputProof]);
}
await tx('grantBalanceView', ownerWallet, 'grantBalanceView', []);
const vaultHandle = await publicClient.readContract({ address: GUARD, abi, functionName: 'vaultBalance' });
const v = await decryptHandles([vaultHandle]);
const vaultUSD = Number(BigInt(v[vaultHandle] ?? 0)) / 1e6;
console.log(`vault balance decrypted: $${vaultUSD} (expect 1000-40-50-30-10-10-100=760)`);

const balanceAfter = await publicClient.getBalance({ address: owner.address });
console.log(`owner balance after: ${balanceAfter} wei (spent ${balanceBefore - balanceAfter})`);

const deployment = {
  network: 'BNB Smart Chain Testnet', chainId: 97,
  blindGuard: GUARD,
  explorer: `https://testnet.bscscan.com/address/${GUARD}`,
  token: CUSDC, underlying: USDC,
  owner: owner.address, demoRouter: router.address,
  deployTxs: {
    mintUSDCMock: '0xaa2501acfb5fecc7b215a410dc51e7093f750bef4121884fd7043df0579a6ca4',
    approveWrapper: '0x2dc72401029f08d09d0261d3edabec1cf3691cc268cffe41dbee7fbba5169344',
    wrapIntoVault1000: '0x3dd5343490b9ffdad457adbbcc92b2de5a6e51cb87205d335d2bcf4be42345ac',
  },
  smokeResults: results,
  vaultBalanceUSDDecrypted: vaultUSD,
  ownerBalanceBeforeWei: balanceBefore.toString(),
  ownerBalanceAfterWei: balanceAfter.toString(),
  completedAt: new Date().toISOString(),
};
writeFileSync(new URL('../../contracts/deployment.json', import.meta.url), JSON.stringify(deployment, null, 2));
console.log('deployment.json written');
