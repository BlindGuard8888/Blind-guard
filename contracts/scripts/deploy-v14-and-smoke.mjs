/**
 * BlindGuard v14 silent duress — BSC testnet (chain 97) deploy + smoke.
 *
 * Option 1: the v14 vault is deployed DIRECTLY. The v13 factory stays
 * as it is (it creates v13 vaults); a factory embedding the v14 vault
 * would exceed the EIP-170 contract size limit (measured: v14 vault
 * 24,488 bytes deployed, factory embedding it 28,060 bytes > 24,576).
 * A new BoundSpendRouter is required because the router's vault
 * address is immutable — the v13 router points at the v13 vault.
 *
 * Keys (testnet only, never commit): either DEPLOYER_PRIVATE_KEY +
 * ALICE_PRIVATE_KEY, or SPONSOR_PRIVATE_KEY funding throwaway
 * owner/initiator/guardian wallets generated in memory (keys are
 * never printed or stored). Demo codes below are public test values;
 * production codes must be secret and high-entropy.
 *
 * Run: node scripts/deploy-v14-and-smoke.mjs   (after `npx hardhat build`)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  createPublicClient, createWalletClient, defineChain, http, parseEther,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';

const RPC_URL = process.env.BSC_TESTNET_RPC_URL ?? 'https://bsc-testnet-rpc.publicnode.com';
const CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78';
const USDC_MOCK = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
const FACTORY_V13 = '0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542';
const USD = 1_000_000n;
const NORMAL_CODE = 111111n; // public demo code, testnet only
const DURESS_CODE = 999999n; // public demo code, testnet only

const chain = defineChain({
  id: 97, name: 'BNB Smart Chain Testnet',
  nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
});
const pub = createPublicClient({ chain, transport: http(RPC_URL) });
const walletOf = (account) => createWalletClient({ account, chain, transport: http(RPC_URL) });

function artifact(name) {
  const raw = readFileSync(new URL(`../artifacts/contracts/${name}.sol/${name}.json`, import.meta.url), 'utf8');
  const { abi, bytecode } = JSON.parse(raw);
  return { abi, bytecode };
}
const guardArt = artifact('BlindGuard');
const routerArt = artifact('BoundSpendRouter');

const erc20Abi = [
  { type: 'function', name: 'mint', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'bool' }] },
];
const wrapperAbi = [
  { type: 'function', name: 'wrap', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'bytes32' }] },
];

if ((await pub.getChainId()) !== 97) throw new Error('Expected BSC testnet chain 97');

let owner; let initiator; const guardian = privateKeyToAccount(generatePrivateKey());
const txs = {}; const gasUsed = {};
async function wait(label, hash) {
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  txs[label] = hash; gasUsed[label] = receipt.gasUsed.toString();
  console.log(`${label}: ${hash} gasUsed=${receipt.gasUsed}`);
  await new Promise((r) => setTimeout(r, 3000)); // public RPC nonce lag
  return receipt;
}

if (process.env.DEPLOYER_PRIVATE_KEY && process.env.ALICE_PRIVATE_KEY) {
  owner = privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY);
  initiator = privateKeyToAccount(process.env.ALICE_PRIVATE_KEY);
} else if (process.env.SPONSOR_PRIVATE_KEY) {
  owner = privateKeyToAccount(generatePrivateKey());
  initiator = privateKeyToAccount(generatePrivateKey());
  const sponsor = privateKeyToAccount(process.env.SPONSOR_PRIVATE_KEY);
  const bal = await pub.getBalance({ address: sponsor.address });
  console.log(`sponsor ${sponsor.address} balance ${bal} wei`);
  if (bal < parseEther('0.01')) throw new Error('Sponsor tBNB too low');
  const sw = walletOf(sponsor);
  await wait('sponsorFundOwner', await sw.sendTransaction({ to: owner.address, value: parseEther('0.006') }));
  await wait('sponsorFundInitiator', await sw.sendTransaction({ to: initiator.address, value: parseEther('0.003') }));
} else {
  throw new Error('Set DEPLOYER_PRIVATE_KEY+ALICE_PRIVATE_KEY or SPONSOR_PRIVATE_KEY (testnet only)');
}
console.log(`owner ${owner.address} initiator ${initiator.address} guardian ${guardian.address}`);
const ow = walletOf(owner); const iw = walletOf(initiator);

function sdkFor(account) {
  return new ZamaSDK(createConfig({
    chains: [{ ...bscTestnetFhe, network: RPC_URL }],
    publicClient: pub, walletClient: walletOf(account),
    relayers: { 97: node() },
  }));
}
const ownerSdk = sdkFor(owner);
const guardianSdk = sdkFor(guardian);
let vault;
async function enc(userAddress, value) {
  const r = await ownerSdk.encrypt({
    values: [{ value, type: 'euint64' }],
    contractAddress: vault, userAddress,
  });
  return { externalEuint64: r.encryptedValues[0], inputProof: r.inputProof };
}
async function decrypt(sdk, handles) {
  await sdk.permits.grantPermit([vault]);
  const values = await sdk.decryption.decryptValues(
    handles.map((encryptedValue) => ({ encryptedValue, contractAddress: vault })),
  );
  return handles.map((h) => values[h]);
}
const read = (functionName, args = []) => pub.readContract({
  address: vault, abi: guardArt.abi, functionName, args,
});
const write = (label, functionName, args) => ow.writeContract({
  address: vault, abi: guardArt.abi, functionName, args, account: owner, chain,
}).then((h) => wait(label, h));

// 1. Deploy v14 vault directly (option 1) + new bound router for it.
{
  const hash = await ow.deployContract({
    abi: guardArt.abi, bytecode: guardArt.bytecode,
    args: [CUSDC_MOCK, owner.address, guardian.address, true], account: owner, chain,
  });
  const receipt = await wait('deployVaultV14', hash);
  vault = receipt.contractAddress;
}
console.log(`BlindGuard v14 vault: ${vault}`);
let boundRouter;
{
  const hash = await ow.deployContract({
    abi: routerArt.abi, bytecode: routerArt.bytecode,
    args: [vault, initiator.address, initiator.address], account: owner, chain,
  });
  const receipt = await wait('deployBoundRouterV14', hash);
  boundRouter = receipt.contractAddress;
}
console.log(`BoundSpendRouter v14: ${boundRouter}`);

// 2. Shield $1,000.
await wait('mintUSDCMock', await ow.writeContract({
  address: USDC_MOCK, abi: erc20Abi, functionName: 'mint',
  args: [owner.address, 1000n * USD], account: owner, chain,
}));
await wait('approveWrapper', await ow.writeContract({
  address: USDC_MOCK, abi: erc20Abi, functionName: 'approve',
  args: [CUSDC_MOCK, 1000n * USD], account: owner, chain,
}));
await wait('wrapIntoVault', await ow.writeContract({
  address: CUSDC_MOCK, abi: wrapperAbi, functionName: 'wrap',
  args: [vault, 1000n * USD], account: owner, chain,
}));

// 3. Global cap, policy, binding, duress configuration.
const gc = await enc(owner.address, 200n * USD);
await write('setGlobalCap200', 'setGlobalCap', [gc.externalEuint64, gc.inputProof]);
const capTx = await enc(owner.address, 50n * USD);
const capPeriod = await enc(owner.address, 120n * USD);
const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
await write('setPolicyWithPeriod', 'setPolicyWithPeriod', [
  boundRouter, capTx.externalEuint64, capTx.inputProof,
  capPeriod.externalEuint64, capPeriod.inputProof, expiry, 86400n,
]);
await write('setBoundPolicy', 'setBoundPolicy', [boundRouter, initiator.address, initiator.address]);
const nCode = await enc(owner.address, NORMAL_CODE);
const dCode = await enc(owner.address, DURESS_CODE);
const budget = await enc(owner.address, 40n * USD);
await write('setDuressPolicy', 'setDuressPolicy', [
  boundRouter, nCode.externalEuint64, nCode.inputProof,
  dCode.externalEuint64, dCode.inputProof, budget.externalEuint64, budget.inputProof,
]);

// 4. Live scenario: normal $40, duress $900, normal $10.
let nonce = 0n;
async function spend(label, amount, code) {
  const e = await enc(boundRouter, amount);
  const c = await enc(boundRouter, code);
  const hash = await iw.writeContract({
    address: boundRouter, abi: routerArt.abi, functionName: 'executeWithCode',
    args: [e.externalEuint64, e.inputProof, c.externalEuint64, c.inputProof,
      BigInt(Math.floor(Date.now() / 1000) + 3600), nonce],
    account: initiator, chain,
  });
  nonce += 1n;
  await wait(label, hash);
  const [movedRaw] = await decrypt(ownerSdk, [await read('lastTransferred', [boundRouter])]);
  const moved = BigInt(movedRaw ?? 0);
  console.log(`${label}: owner decrypts moved=${moved}`);
  return moved;
}
const normal40 = await spend('normalSpend40', 40n * USD, NORMAL_CODE);
if (normal40 !== 40n * USD) throw new Error('Normal $40 did not pass');
const duress900 = await spend('duressSpend900', 900n * USD, DURESS_CODE);
if (duress900 !== 40n * USD) throw new Error('Duress $900 did not settle exactly $40 decoy');

const handles = await read('duressHandles', [boundRouter]);
const [alertGuardian] = await decrypt(guardianSdk, [handles[4]]);
const [alertOwner, decoySpent] = await decrypt(ownerSdk, [handles[4], handles[3]]);
console.log(`guardian decrypts alert=${alertGuardian} owner alert=${alertOwner} decoySpent=${decoySpent}`);
if (BigInt(alertGuardian) !== 1n || BigInt(alertOwner) !== 1n) throw new Error('Alert is not 1');
if (BigInt(decoySpent) !== 40n * USD) throw new Error('Decoy spent is not $40');

const normal10 = await spend('normalSpend10AfterDuress', 10n * USD, NORMAL_CODE);
if (normal10 !== 0n) throw new Error('Normal $10 after duress was not blocked at $0');

const deployment = {
  network: 'BNB Smart Chain Testnet', chainId: 97,
  version: 'v14 silent duress (encrypted normal/duress codes, total decoy budget, sealed freeze, guardian alert)',
  blindGuard: vault,
  boundRouter,
  factory: FACTORY_V13,
  factoryNote: 'v13 factory unchanged (option 1): v14 vault deployed directly; a factory embedding the v14 vault measures 28,060 bytes, above the EIP-170 limit of 24,576. The v13 factory creates v13 vaults.',
  routerNote: 'New BoundSpendRouter required: the router vault address is immutable, so the v13 router cannot point at the v14 vault.',
  guardian: guardian.address,
  token: CUSDC_MOCK, underlying: USDC_MOCK,
  owner: owner.address, initiator: initiator.address,
  explorer: `https://testnet.bscscan.com/address/${vault}`,
  txs, gasUsed,
  smoke: {
    normalSpend40: 'pass, 40 settled',
    duressSpend900: 'forced 900 with duress code, only 40 decoy settled',
    guardianAlert: 'guardian and owner decrypt alert counter = 1',
    decoySpent: 'owner decrypts decoy spent = 40 (total budget)',
    normalSpend10AfterDuress: 'blocked, 0 moved (auto sealed freeze)',
  },
  deployedAt: new Date().toISOString(),
};
writeFileSync(new URL('../deployment-v14.json', import.meta.url), JSON.stringify(deployment, null, 2));
console.log(JSON.stringify(deployment, null, 2));
