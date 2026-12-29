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
const { fhevm, viem } = connection;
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
  return receipt;
}
async function enc(contractAddress: string, user: any, value: bigint) {
  return fhevm.helpers.encryptUint64({
    value,
    contractAddress,
    userAddress: user.account.address,
  });
}

// 1. Deploy factory, then create the live v7 vault through it (owner=deployer).
const factory: any = await viem.deployContract('BlindGuardFactory', [CUSDC_MOCK]);
console.log(`BlindGuardFactory deployed: ${factory.address}`);
await wait('createVaultWithGuardian', await factory.write.createVaultWithGuardian([CUSDC_MOCK, '0xe661ee7219873b886890aF68745496FcF7e6a16c'], { account: owner.account }));
const mine = await factory.read.vaultsOf([owner.account.address]);
const guard: any = await viem.getContractAt('BlindGuard', mine[mine.length-1]);
console.log(`BlindGuard v9 vault: ${guard.address}`);

// 2. Shield $1,000: mint USDCMock, approve wrapper, wrap into the vault.
await wait('mintUSDCMock', await owner.writeContract({
  address: USDC_MOCK, abi: erc20Abi, functionName: 'mint',
  args: [owner.account.address, 1000n * USD],
}));
await wait('approveWrapper', await owner.writeContract({
  address: USDC_MOCK, abi: erc20Abi, functionName: 'approve',
  args: [CUSDC_MOCK, 1000n * USD],
}));
await wait('wrapIntoVault', await owner.writeContract({
  address: CUSDC_MOCK, abi: wrapperAbi, functionName: 'wrap',
  args: [guard.address, 1000n * USD],
}));

// 3. v8: global cap FIRST (factory vault requires it), then bound router policy.
const capGlobal = await enc(guard.address, owner, 200n * USD);
await wait('setGlobalCap200', await guard.write.setGlobalCap(
  [capGlobal.externalEuint64, capGlobal.inputProof], { account: owner.account },
));
const boundRouter: any = await viem.deployContract('BoundSpendRouter', [guard.address, router.account.address, router.account.address]);
console.log(`BoundSpendRouter: ${boundRouter.address}`);
const capTx = await enc(guard.address, owner, 50n * USD);
const capPeriod = await enc(guard.address, owner, 120n * USD);
const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
await wait('setPolicyWithPeriod', await guard.write.setPolicyWithPeriod(
  [boundRouter.address, capTx.externalEuint64, capTx.inputProof,
   capPeriod.externalEuint64, capPeriod.inputProof, expiry, 86400n],
  { account: owner.account },
));
await wait('setBoundPolicy', await guard.write.setBoundPolicy(
  [boundRouter.address, router.account.address, router.account.address], { account: owner.account },
));

// 4. Give the router a little tBNB for gas (testnet only, own demo wallet).
await wait('fundRouterGas', await owner.sendTransaction({
  to: router.account.address, value: parseEther('0.005'),
}));

// 5. Legit $40 spend -> settles real cUSDCMock to the router.
let boundNonce = 0n;
async function spend(label: string, amount: bigint) {
  const e = await fhevm.helpers.encryptUint64({ value: amount, contractAddress: guard.address, userAddress: boundRouter.address });
  await wait(label, await boundRouter.write.execute(
    [e.externalEuint64, e.inputProof, BigInt(Math.floor(Date.now()/1000)+3600), boundNonce], { account: router.account },
  ));
  boundNonce += 1n;
  const ok = await fhevm.helpers.decryptBool({
    ebool: await guard.read.lastResult([boundRouter.address]),
    contractAddress: guard.address,
    userAddress: owner.account.address,
  });
  const moved = await fhevm.helpers.decryptUint64({
    euint64: await guard.read.lastTransferred([boundRouter.address]),
    contractAddress: guard.address,
    userAddress: owner.account.address,
  });
  console.log(`${label}: result=${ok} transferred=${moved} base units`);
  return { ok, moved };
}
const legit = await spend('legitSpend40', 40n * USD);
const drain = await spend('butterDrain900', 900n * USD);
if (!legit.ok || legit.moved !== 40n * USD) throw new Error('Legit spend failed');
if (drain.ok || drain.moved !== 0n) throw new Error('Drain was not blocked');

// 6. v9: enable timelock (1h) + probe cooldown (60s) AFTER smoke, and
// deploy a 2-of-3 OwnerMultisig sample (ownership stays with deployer
// for judging; transfer path is covered by unit tests).
await wait('enableTimelock3600', await guard.write.enableTimelock([3600n], { account: owner.account }));
await wait('setProbeCooldown60', await guard.write.setProbeCooldown([60n], { account: owner.account }));
const multisig: any = await viem.deployContract('OwnerMultisig', [[owner.account.address, router.account.address, '0xe661ee7219873b886890aF68745496FcF7e6a16c'], 2n]);
console.log(`OwnerMultisig sample: ${multisig.address}`);

const deployment = {
  network: 'BNB Smart Chain Testnet',
  chainId: 97,
  blindGuard: guard.address,
  factory: factory.address,
  version: 'v9 + factory + bound router + timelock/cooldown/rotate/multisig sample',
  multisig: multisig.address,
  timelockDelay: 3600,
  probeCooldown: 60,
  boundRouter: boundRouter.address,
  guardian: '0xe661ee7219873b886890aF68745496FcF7e6a16c',
  token: CUSDC_MOCK,
  underlying: USDC_MOCK,
  owner: owner.account.address,
  demoRouter: router.account.address,
  explorer: `https://testnet.bscscan.com/address/${guard.address}`,
  txs,
  smoke: { legitSpend40: 'pass, 40 cUSDCMock settled', butterDrain900: 'blocked, 0 moved' },
  deployedAt: new Date().toISOString(),
};
writeFileSync(new URL('../deployment-v9.json', import.meta.url), JSON.stringify(deployment, null, 2));
console.log('deployment-v9.json written:', JSON.stringify(deployment, null, 2));
