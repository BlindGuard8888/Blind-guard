/**
 * Deploy BlindGuard v2 (security fixes: overflow-safe period check,
 * unfreeze(spender), zero-spender/past-expiry guards) to BSC testnet and
 * run core smoke: shield $1,000 -> policy $50/$120 -> legit $40 settles ->
 * $900 drain blocked 0 -> freeze blocks -> unfreeze restores -> $10 settles.
 * Keys from contracts/.env.deploy (never printed). Testnet only.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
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

const artifact = JSON.parse(readFileSync(new URL('../../contracts/artifacts/contracts/BlindGuard.sol/BlindGuard.json', import.meta.url), 'utf8'));
const abi = artifact.abi;

const results = [];
const balanceBefore = await publicClient.getBalance({ address: owner.address });
console.log(`owner balance before v2: ${balanceBefore} wei`);

const deployHash = await ownerWallet.deployContract({ abi, bytecode: artifact.bytecode, args: [CUSDC], account: owner, chain });
const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
const GUARD = deployReceipt.contractAddress;
console.log(`BlindGuard v2 deployed: ${GUARD} tx ${deployHash} gas ${deployReceipt.gasUsed}`);
results.push({ label: 'deployBlindGuardV2', hash: deployHash, status: deployReceipt.status, gasUsed: deployReceipt.gasUsed.toString(), at: new Date().toISOString() });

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
await spend('legitSpend40', 40, true);
await spend('butterDrain900', 900, false);
await tx('freezeRouter', ownerWallet, GUARD, abi, 'freeze', [router.address]);
{
  const { encryptedValues, inputProof } = await enc(routerSdk, router, [10n * USD]);
  await tx('spendWhileFrozen (expect revert)', routerWallet, GUARD, abi, 'requestSpend', [encryptedValues[0], inputProof], true);
}
await tx('unfreezeRouter (v2 fix)', ownerWallet, GUARD, abi, 'unfreeze', [router.address]);
await spend('spendAfterUnfreeze10 (spent 40->50, not reset)', 10, true);
await tx('grantBalanceView', ownerWallet, GUARD, abi, 'grantBalanceView', []);
const vaultHandle = await publicClient.readContract({ address: GUARD, abi, functionName: 'vaultBalance' });
const v = await ownerSdk.decryption.decryptValues([{ encryptedValue: vaultHandle, contractAddress: GUARD }]);
const vaultUSD = Number(BigInt(v[vaultHandle] ?? 0)) / 1e6;
console.log(`vault decrypted: $${vaultUSD} (expect 950)`);
const balanceAfter = await publicClient.getBalance({ address: owner.address });
console.log(`owner balance after v2: ${balanceAfter} wei`);

const deployment = {
  network: 'BNB Smart Chain Testnet', chainId: 97, version: 'v2 (security fixes)',
  blindGuard: GUARD, explorer: `https://testnet.bscscan.com/address/${GUARD}`,
  token: CUSDC, underlying: USDC, owner: owner.address, demoRouter: router.address,
  smokeResults: results, vaultBalanceUSDDecrypted: vaultUSD,
  ownerBalanceBeforeWei: balanceBefore.toString(), ownerBalanceAfterWei: balanceAfter.toString(),
  completedAt: new Date().toISOString(),
};
writeFileSync(new URL('../../contracts/deployment-v2.json', import.meta.url), JSON.stringify(deployment, null, 2));
console.log('deployment-v2.json written');
