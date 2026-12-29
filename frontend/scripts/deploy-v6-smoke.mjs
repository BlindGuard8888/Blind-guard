/**
 * Deploy BlindGuard v6 (phase-9 audit fixes: EmptyProof handle-reuse
 * rejection, management-function reentrancy mutex, re-policy preserves
 * frozen, empty-vault graceful zero) to BSC testnet and run core smoke:
 * shield $1,000 -> policy $50/$120 -> legit $40 settles -> $900 drain
 * blocked 0 -> empty-proof reuse reverts -> freeze -> re-policy stays
 * frozen (spend reverts) -> explicit unfreeze -> $10 settles -> auditor
 * grant/decrypt/revoke -> vault decrypt.
 * Keys from contracts/.env.deploy (never printed). Testnet only.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';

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
const chain = defineChain({ id: 97, name: 'BNB Smart Chain Testnet', nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const publicClient = createPublicClient({ chain, transport: http(RPC) });
const ownerWallet = createWalletClient({ account: owner, chain, transport: http(RPC) });
const routerWallet = createWalletClient({ account: router, chain, transport: http(RPC) });
const makeSdk = (walletClient) => new ZamaSDK(createConfig({
  chains: [{ ...bscTestnetFhe, network: RPC }], publicClient, walletClient, relayers: { 97: node() },
}));
const ownerSdk = makeSdk(ownerWallet);
const routerSdk = makeSdk(routerWallet);
const auditor = privateKeyToAccount(generatePrivateKey()); // ephemeral, decrypt-proof only
const auditorWallet = createWalletClient({ account: auditor, chain, transport: http(RPC) });
const auditorSdk = makeSdk(auditorWallet);

const artifact = JSON.parse(readFileSync(new URL('../../contracts/artifacts/contracts/BlindGuard.sol/BlindGuard.json', import.meta.url), 'utf8'));
const abi = artifact.abi;

const results = [];
const balanceBefore = await publicClient.getBalance({ address: owner.address });
console.log(`owner balance before v6: ${balanceBefore} wei`);

const deployHash = await ownerWallet.deployContract({ abi, bytecode: artifact.bytecode, args: [CUSDC], account: owner, chain });
const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
const GUARD = deployReceipt.contractAddress;
console.log(`BlindGuard v6 deployed: ${GUARD} tx ${deployHash} gas ${deployReceipt.gasUsed}`);
results.push({ label: 'deployBlindGuardV6', hash: deployHash, status: deployReceipt.status, gasUsed: deployReceipt.gasUsed.toString(), at: new Date().toISOString() });

async function tx(label, wallet, address, txAbi, functionName, args, expectRevert = false) {
  try {
    const hash = await wallet.writeContract({ address, abi: txAbi, functionName, args, account: wallet.account, chain });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    results.push({ label, hash, status: receipt.status, gasUsed: receipt.gasUsed.toString(), at: new Date().toISOString(), expectRevert });
    console.log(`${label}: ${hash} ${receipt.status} gas=${receipt.gasUsed}`);
    if (receipt.status !== 'success' && !expectRevert) throw new Error(`${label} reverted`);
    return hash;
  } catch (e) {
    const msg = (e.shortMessage ?? e.message ?? String(e)).slice(0, 300);
    results.push({ label, status: 'revert/error', error: msg, at: new Date().toISOString(), expectRevert });
    console.log(`${label}: REVERT ${msg}`);
    if (!expectRevert) throw e;
  }
}
const erc20Abi = [
  { type: 'function', name: 'mint', stateMutability: 'nonpayable', inputs: [{type:'address'},{type:'uint256'}], outputs: [] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{type:'address'},{type:'uint256'}], outputs: [{type:'bool'}] },
];
const wrapperAbi = [
  { type: 'function', name: 'wrap', stateMutability: 'nonpayable', inputs: [{type:'address'},{type:'uint256'}], outputs: [{type:'bytes32'}] },
];
await tx('mintUSDCMock', ownerWallet, USDC, erc20Abi, 'mint', [owner.address, 1000n * USD]);
await tx('approveWrapper', ownerWallet, USDC, erc20Abi, 'approve', [CUSDC, 1000n * USD]);
await tx('wrapIntoVault1000', ownerWallet, CUSDC, wrapperAbi, 'wrap', [GUARD, 1000n * USD]);

async function enc(sdk, account, values) {
  return sdk.encrypt({ values: values.map((value) => ({ value, type: 'euint64' })), contractAddress: GUARD, userAddress: account.address });
}
let permit = false;
async function outcome() {
  const [r, t, s] = await Promise.all([
    publicClient.readContract({ address: GUARD, abi, functionName: 'lastResult', args: [router.address] }),
    publicClient.readContract({ address: GUARD, abi, functionName: 'lastTransferred', args: [router.address] }),
    publicClient.readContract({ address: GUARD, abi, functionName: 'spent', args: [router.address] }),
  ]);
  if (!permit) { await ownerSdk.permits.grantPermit([GUARD, CUSDC]); permit = true; }
  const v = await ownerSdk.decryption.decryptValues([r, t, s].map((encryptedValue) => ({ encryptedValue, contractAddress: GUARD })));
  return { pass: Boolean(v[r]), transferredUSD: Number(BigInt(v[t] ?? 0)) / 1e6, spentUSD: Number(BigInt(v[s] ?? 0)) / 1e6 };
}
async function spend(label, dollars, expectPass) {
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [BigInt(dollars) * USD]);
  await tx(label, routerWallet, GUARD, abi, 'requestSpend', [encryptedValues[0], inputProof]);
  const o = await outcome();
  o.expectPass = expectPass;
  o.verdict = o.pass === expectPass && (expectPass ? o.transferredUSD === dollars : o.transferredUSD === 0) ? 'PASS' : 'FAIL';
  results[results.length - 1].outcome = o;
  console.log(`  -> pass=${o.pass} transferred=$${o.transferredUSD} spent=$${o.spentUSD} verdict=${o.verdict}`);
  if (o.verdict === 'FAIL') throw new Error(`${label} mismatch`);
}
{
  const { encryptedValues, inputProof } = await enc(ownerSdk, owner, [50n * USD, 120n * USD]);
  const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
  await tx('setPolicy cap50/period120', ownerWallet, GUARD, abi, 'setPolicy', [router.address, encryptedValues[0], inputProof, encryptedValues[1], inputProof, expiry]);
}
// Phase-5 A3: active spender cannot be granted auditor (would read caps).
await tx('spenderAsAuditor (expect revert)', ownerWallet, GUARD, abi, 'grantAuditor',
  [router.address, router.address, BigInt(Math.floor(Date.now()/1000) + 7*86400)], true);
await spend('legitSpend40', 40, true);
await spend('butterDrain900', 900, false);
// Phase 9 onchain: empty-proof handle reuse must revert EmptyProof.
{
  const handle = await publicClient.readContract({ address: GUARD, abi, functionName: 'lastTransferred', args: [router.address] });
  await tx('emptyProofReuseSpend (expect revert)', routerWallet, GUARD, abi, 'requestSpend', [handle, '0x'], true);
}
await tx('freezeRouter', ownerWallet, GUARD, abi, 'freeze', [router.address]);
{
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [10n * USD]);
  await tx('spendWhileFrozen (expect revert)', routerWallet, GUARD, abi, 'requestSpend', [encryptedValues[0], inputProof], true);
}
// Phase 9: re-policy while frozen must NOT auto-unfreeze (spent resets).
{
  const { encryptedValues, inputProof } = await enc(ownerSdk, owner, [50n * USD, 120n * USD]);
  const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
  await tx('rePolicyWhileFrozen cap50/period120', ownerWallet, GUARD, abi, 'setPolicy', [router.address, encryptedValues[0], inputProof, encryptedValues[1], inputProof, expiry]);
  const meta = await publicClient.readContract({ address: GUARD, abi, functionName: 'policyMeta', args: [router.address] });
  console.log(`policyMeta after re-policy while frozen: active=${meta[0]} frozen=${meta[1]}`);
  if (!meta[0] || !meta[1]) throw new Error('re-policy must preserve frozen state');
  results.push({ label: 'rePolicyStaysFrozen', status: 'success', outcome: { active: meta[0], frozen: meta[1] }, at: new Date().toISOString() });
}
{
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [10n * USD]);
  await tx('spendAfterRePolicyStillFrozen (expect revert)', routerWallet, GUARD, abi, 'requestSpend', [encryptedValues[0], inputProof], true);
}
await tx('unfreezeRouter', ownerWallet, GUARD, abi, 'unfreeze', [router.address]);
await spend('spendAfterUnfreeze10 (spent reset by re-policy: 0->10)', 10, true);
// --- Auditor selective disclosure proof ---
await tx('grantAuditor7d', ownerWallet, GUARD, abi, 'grantAuditor', [auditor.address, router.address, BigInt(Math.floor(Date.now()/1000) + 7*86400)]);
async function auditorDecrypt(handles) {
  await auditorSdk.permits.grantPermit([GUARD, CUSDC]);
  return auditorSdk.decryption.decryptValues(handles.map((encryptedValue) => ({ encryptedValue, contractAddress: GUARD })));
}
{
  const [bal, capTx, capPeriod, spentH] = await Promise.all([
    publicClient.readContract({ address: GUARD, abi, functionName: 'vaultBalance' }),
    publicClient.readContract({ address: GUARD, abi, functionName: 'capPerTx', args: [router.address] }),
    publicClient.readContract({ address: GUARD, abi, functionName: 'capPeriod', args: [router.address] }),
    publicClient.readContract({ address: GUARD, abi, functionName: 'spent', args: [router.address] }),
  ]);
  const av = await auditorDecrypt([bal, capTx, capPeriod, spentH]);
  const proof = { balanceUSD: Number(BigInt(av[bal] ?? 0))/1e6, capPerTxUSD: Number(BigInt(av[capTx] ?? 0))/1e6, capPeriodUSD: Number(BigInt(av[capPeriod] ?? 0))/1e6, spentUSD: Number(BigInt(av[spentH] ?? 0))/1e6 };
  console.log('auditor decrypt proof:', proof);
  if (proof.balanceUSD !== 950 || proof.capPerTxUSD !== 50 || proof.capPeriodUSD !== 120 || proof.spentUSD !== 10) throw new Error('auditor decrypt mismatch');
  results.push({ label: 'auditorDecryptProof', status: 'success', outcome: proof, at: new Date().toISOString() });
  globalThis.__oldSpentHandle = spentH;
}
await tx('revokeAuditor', ownerWallet, GUARD, abi, 'revokeAuditor', [auditor.address]);
{ // Phase-5 A1: revoked auditor removed from list (bounded loop).
  let listEmpty = false;
  try { await publicClient.readContract({ address: GUARD, abi, functionName: 'auditorList', args: [0n] }); }
  catch { listEmpty = true; }
  console.log(`auditorList empty after revoke: ${listEmpty}`);
  if (!listEmpty) throw new Error('auditorList not pruned after revoke');
  results.push({ label: 'auditorListBoundedAfterRevoke', status: 'success', outcome: { listEmpty }, at: new Date().toISOString() });
}
await spend('spendAfterAuditorRevoke10 (spent 10->20)', 10, true);
{
  const newSpent = await publicClient.readContract({ address: GUARD, abi, functionName: 'spent', args: [router.address] });
  let denied = false;
  try { await auditorDecrypt([newSpent]); } catch { denied = true; }
  const old = await auditorDecrypt([globalThis.__oldSpentHandle]);
  const oldUSD = Number(BigInt(old[globalThis.__oldSpentHandle] ?? 0))/1e6;
  console.log(`post-revoke: new spent decrypt denied=${denied}, old handle still decrypts $${oldUSD} (ACL limit)`);
  if (!denied || oldUSD !== 10) throw new Error('revoke semantics mismatch');
  results.push({ label: 'auditorRevokeSemantics', status: 'success', outcome: { newHandleDenied: denied, oldHandleStillDecryptsUSD: oldUSD }, at: new Date().toISOString() });
}
// Phase-5 A9: no grantBalanceView tx — owner auto-shared fresh balance handle.
const vaultHandle = await publicClient.readContract({ address: GUARD, abi, functionName: 'vaultBalance' });
const v = await ownerSdk.decryption.decryptValues([{ encryptedValue: vaultHandle, contractAddress: GUARD }]);
const vaultUSD = Number(BigInt(v[vaultHandle] ?? 0)) / 1e6;
console.log(`vault decrypted: $${vaultUSD} (expect 940)`);
if (vaultUSD !== 940) throw new Error('vault balance mismatch');
const balanceAfter = await publicClient.getBalance({ address: owner.address });
console.log(`owner balance after v6: ${balanceAfter} wei`);

const deployment = {
  network: 'BNB Smart Chain Testnet', chainId: 97, version: 'v6 (phase-9 audit fixes: EmptyProof, management nonReentrant, re-policy preserves frozen, empty-vault graceful zero)',
  blindGuard: GUARD, explorer: `https://testnet.bscscan.com/address/${GUARD}`,
  token: CUSDC, underlying: USDC, owner: owner.address, demoRouter: router.address, demoAuditor: auditor.address,
  owner: owner.address, demoRouter: router.address, demoAuditor: auditor.address,
  smokeResults: results, vaultBalanceUSDDecrypted: vaultUSD,
  ownerBalanceBeforeWei: balanceBefore.toString(), ownerBalanceAfterWei: balanceAfter.toString(),
  completedAt: new Date().toISOString(),
};
writeFileSync(new URL('../../contracts/deployment-v6.json', import.meta.url), JSON.stringify(deployment, null, 2));
console.log('deployment-v6.json written');
