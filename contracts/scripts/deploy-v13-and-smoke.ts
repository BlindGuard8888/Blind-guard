/**
 * Deploy BlindGuard to BSC testnet (chain 97) and run the full onchain
 * smoke flow against the LIVE ERC-7984 cUSDCMock:
 *   mint USDCMock -> approve -> wrap (shield) into vault -> set encrypted
 *   policy -> legit $40 spend settles -> $900 Butter drain blocked (0 moves)
 * Writes deployment.json with addresses + tx hashes as judging evidence.
 *
 * Prereqs: deployer funded with tBNB; env DEPLOYER_PRIVATE_KEY and
 * ALICE_PRIVATE_KEY (demo router) set, e.g. `set -a; source .env.deploy`.
 * Run: npx hardhat run --network bscTestnet scripts/deploy-and-smoke.ts
 */
import { writeFileSync } from 'node:fs';

import { network } from 'hardhat';
import { parseEther } from 'viem';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';

// Verified onchain 2026-12-27 (see README): ERC-7984 cUSDCMock + underlying.
const CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78' as const;
const USDC_MOCK = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC' as const;
const USD = 1_000_000n; // 6 decimals

const erc20Abi = [
  { type: 'function', name: 'mint', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] },
] as const;
const wrapperAbi = [
  { type: 'function', name: 'wrap', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'bytes32' }] },
  { type: 'function', name: 'confidentialBalanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'bytes32' }] },
] as const;

const connection = await network.create();
const { viem } = connection;
const publicClient = await viem.getPublicClient();
const [owner, router] = await viem.getWalletClients();
if (!owner || !router) throw new Error('Need DEPLOYER_PRIVATE_KEY and ALICE_PRIVATE_KEY in env');

const chainId = await publicClient.getChainId();
if (chainId !== 97) throw new Error(`Expected BSC testnet chain 97, got ${chainId}`);
const balance = await publicClient.getBalance({ address: owner.account.address });
console.log(`deployer ${owner.account.address} balance ${balance} wei`);
if (balance === 0n) throw new Error('Deployer has 0 tBNB — fund it first (see SUBMISSION-CHECKLIST.md)');

const txs: Record<string, string> = {};
async function wait(label: string, hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  txs[label] = hash;
  console.log(`${label}: ${hash}`);
  await new Promise((r) => setTimeout(r, 3000)); // public RPC nonce lag
  return receipt;
}
const RPC_URL = process.env.BSC_TESTNET_RPC ?? 'https://bsc-testnet-rpc.publicnode.com';
function sdkFor(walletClient: any) {
  return new ZamaSDK(createConfig({
    chains: [{ ...bscTestnetFhe, network: RPC_URL }],
    publicClient,
    walletClient,
    relayers: { 97: node() },
  } as any));
}
const ownerSdk = sdkFor(owner);
async function enc(contractAddress: string, user: any, value: bigint) {
  const r: any = await ownerSdk.encrypt({
    values: [{ value, type: 'euint64' as const }],
    contractAddress,
    userAddress: user.account.address,
  });
  return { externalEuint64: r.encryptedValues[0], inputProof: r.inputProof };
}
async function decryptHandles(handles: string[]) {
  await ownerSdk.permits.grantPermit([handlesContract]);
  const values: any = await ownerSdk.decryption.decryptValues(
    handles.map((encryptedValue) => ({ encryptedValue: encryptedValue as any, contractAddress: handlesContract })),
  );
  return handles.map((h) => values[h as any]);
}
let handlesContract = '';

// 1. Deploy v13 factory, create vault with guardian.
const factory: any = await viem.deployContract('BlindGuardFactory', [CUSDC_MOCK]);
console.log(`BlindGuardFactory v13 deployed: ${factory.address}`);
await wait('createVaultWithGuardian', await factory.write.createVaultWithGuardian([CUSDC_MOCK, '0xEA3b9aeFb4B682C0b875BDeE97D08628A1a6A05e'], { account: owner.account }));
const mine = await factory.read.vaultsOfPage([owner.account.address, 0n, 1000n]);
const guard: any = await viem.getContractAt('BlindGuard', mine[mine.length-1]);
console.log(`BlindGuard v13 vault: ${guard.address}`);

// 2. Shield $1,000.
await wait('mintUSDCMock', await owner.writeContract({ address: USDC_MOCK, abi: erc20Abi, functionName: 'mint', args: [owner.account.address, 1000n * USD] }));
await wait('approveWrapper', await owner.writeContract({ address: USDC_MOCK, abi: erc20Abi, functionName: 'approve', args: [CUSDC_MOCK, 1000n * USD] }));
await wait('wrapIntoVault', await owner.writeContract({ address: CUSDC_MOCK, abi: wrapperAbi, functionName: 'wrap', args: [guard.address, 1000n * USD] }));

// 3. Global cap + bound router policy.
const capGlobal = await enc(guard.address, owner, 200n * USD);
await wait('setGlobalCap200', await guard.write.setGlobalCap([capGlobal.externalEuint64, capGlobal.inputProof], { account: owner.account }));
const boundRouter: any = await viem.deployContract('BoundSpendRouter', [guard.address, router.account.address, router.account.address]);
console.log(`BoundSpendRouter v13: ${boundRouter.address}`);
const capTx = await enc(guard.address, owner, 50n * USD);
const capPeriod = await enc(guard.address, owner, 120n * USD);
const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
await wait('setPolicyWithPeriod', await guard.write.setPolicyWithPeriod(
  [boundRouter.address, capTx.externalEuint64, capTx.inputProof, capPeriod.externalEuint64, capPeriod.inputProof, expiry, 86400n],
  { account: owner.account }));
await wait('setBoundPolicy', await guard.write.setBoundPolicy([boundRouter.address, router.account.address, router.account.address], { account: owner.account }));

let boundNonce = 0n;
async function spend(label: string, amount: bigint) {
  const e = await enc(guard.address, { account: { address: boundRouter.address } }, amount);
  await wait(label, await boundRouter.write.execute(
    [e.externalEuint64, e.inputProof, BigInt(Math.floor(Date.now()/1000)+3600), boundNonce], { account: router.account }));
  boundNonce += 1n;
  handlesContract = guard.address;
  const [okRaw, movedRaw] = await decryptHandles([
    await guard.read.lastResult([boundRouter.address]),
    await guard.read.lastTransferred([boundRouter.address]),
  ]);
  const ok = Boolean(okRaw); const moved = BigInt(movedRaw ?? 0);
  console.log(`${label}: result=${ok} transferred=${moved}`);
  return { ok, moved };
}
const legit = await spend('legitSpend40', 40n * USD);
const drain = await spend('drain900', 900n * USD);
if (!legit.ok || legit.moved !== 40n * USD) throw new Error('Legit spend failed');
if (drain.ok || drain.moved !== 0n) throw new Error('Drain not blocked');

// 4. v13 sealed freeze: encrypted reason 7, encrypted unlock +1h.
const until = BigInt(Math.floor(Date.now() / 1000) + 3600);
const reasonEnc = await enc(guard.address, owner, 7n);
const untilEnc = await enc(guard.address, owner, until);
await wait('freezeSealed', await guard.write.freezeSealed(
  [boundRouter.address, reasonEnc.externalEuint64, reasonEnc.inputProof, untilEnc.externalEuint64, untilEnc.inputProof],
  { account: owner.account }));
const frozen = await spend('sealedFrozenSpend10', 10n * USD);
if (frozen.ok || frozen.moved !== 0n) throw new Error('Sealed-frozen spend not blocked at 0');
handlesContract = guard.address;
const state = await guard.read.policyStateHandles([boundRouter.address]);
const [reasonDec, untilDec] = await decryptHandles([state[2], state[3]]);
console.log(`owner decrypts reason=${reasonDec} until=${untilDec} expected 7/${until}`);
if (BigInt(reasonDec) !== 7n || BigInt(untilDec) !== until) throw new Error('Sealed freeze decrypt mismatch');
await wait('unfreezeBoundRouter', await guard.write.unfreeze([boundRouter.address], { account: owner.account }));
const after = await spend('afterUnfreezeSpend10', 10n * USD);
if (!after.ok || after.moved !== 10n * USD) throw new Error('Spend after unfreeze failed');

const deployment = {
  network: 'BNB Smart Chain Testnet', chainId: 97,
  blindGuard: guard.address, factory: factory.address, boundRouter: boundRouter.address,
  version: 'v13 sealed freeze (encrypted reason + encrypted auto-unfreeze time)',
  guardian: '0xEA3b9aeFb4B682C0b875BDeE97D08628A1a6A05e',
  token: CUSDC_MOCK, underlying: USDC_MOCK,
  owner: owner.account.address, deployer: owner.account.address, demoRouter: router.account.address,
  explorer: `https://testnet.bscscan.com/address/${guard.address}`,
  txs,
  smoke: {
    legitSpend40: 'pass, 40 settled',
    drain900: 'blocked, 0 moved',
    sealedFrozenSpend10: 'blocked, 0 moved, reason/unlock encrypted',
    ownerDecrypt: `reason 7, until ${until}`,
    afterUnfreezeSpend10: 'pass, 10 settled',
  },
  deployedAt: new Date().toISOString(),
};
writeFileSync('deployment-v13.json', JSON.stringify(deployment, null, 2));
console.log(JSON.stringify(deployment, null, 2));
