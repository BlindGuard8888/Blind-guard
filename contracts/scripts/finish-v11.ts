import { writeFileSync, readFileSync } from 'node:fs';
import { network } from 'hardhat';
import { encodeFunctionData } from 'viem';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { node } from '@zama-fhe/sdk/node';

const FACTORY = '0x7caa0de012b60c36b1469467f8658f32ded56bea';
const VAULT = '0xc6D85CF770e5b375195424330973A3DeD1e503A5';
const ROUTER = '0xfe5cd866ef7b6020320115786e486a32e651062f';
const MULTISIG = '0x2cb12284d238b6ae3f29d91a7baa2c19ec83c1a9';
const GUARDIAN = '0xe661ee7219873b886890aF68745496FcF7e6a16c';
const USD = 1_000_000n;

const connection = await network.create();
const { viem } = connection;
const publicClient = await viem.getPublicClient();
const [owner, router] = await viem.getWalletClients();
const guard: any = await viem.getContractAt('BlindGuard', VAULT);
const multisig: any = await viem.getContractAt('OwnerMultisig', MULTISIG);

const txs: Record<string, string> = {};
async function wait(label: string, hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${label} reverted`);
  txs[label] = hash;
  console.log(`${label}: ${hash}`);
  await new Promise((r) => setTimeout(r, 3000));
  return receipt;
}

const { parseEther } = await import('viem');
await wait('topUpDeployerFromRouter', await router.sendTransaction({ to: owner.account.address, value: parseEther('0.004') }));
const sdk = new ZamaSDK(createConfig({
  chains: [{ ...bscTestnetFhe, network: 'https://bsc-testnet-rpc.publicnode.com' }],
  publicClient, walletClient: owner, relayers: { 97: node() },
} as any));
const enc: any = await sdk.encrypt({
  values: [{ value: 1n * USD, type: 'euint64' as const }],
  contractAddress: VAULT, userAddress: owner.account.address,
});
await wait('queueWithdraw', await guard.write.queueWithdraw(
  [enc.encryptedValues[0], enc.inputProof],
  { account: owner.account, gas: 800_000n },
));
await wait('cancelQueuedActions', await guard.write.cancelQueuedActions(
  [ROUTER], { account: owner.account },
));
await wait('transferOwnershipToMultisig', await guard.write.transferOwnership(
  [MULTISIG], { account: owner.account },
));
async function multisigExec(label: string, data: `0x${string}`, id: bigint) {
  await wait(label + 'Submit', await multisig.write.submit([VAULT, 0n, data], { account: owner.account }));
  await wait(label + 'Confirm', await multisig.write.confirm([id], { account: router.account }));
  await wait(label + 'Execute', await multisig.write.execute([id], { account: owner.account }));
}
await multisigExec('multisigAcceptOwnership',
  encodeFunctionData({ abi: guard.abi, functionName: 'acceptOwnership' }), 0n);
await multisigExec('multisigSetGuardian',
  encodeFunctionData({ abi: guard.abi, functionName: 'setGuardian', args: [GUARDIAN] }), 1n);
const finalOwner = await guard.read.owner();
console.log('finalOwner', finalOwner);
if (finalOwner.toLowerCase() !== MULTISIG.toLowerCase()) throw new Error('owner mismatch');

const prior: Record<string, string> = {};
for (const line of readFileSync('/tmp/v11-deploy3.log', 'utf8').split('\n')) {
  const m = line.match(/^(\w+): (0x[0-9a-fA-F]{64})$/);
  if (m) prior[m[1]] = m[2];
}
writeFileSync('deployment-v11.json', JSON.stringify({
  version: 'v11-metadata-minimized',
  chainId: 97,
  factory: FACTORY, vault: VAULT, boundSpendRouter: ROUTER, ownerMultisig: MULTISIG,
  guardian: GUARDIAN,
  cUSDCMock: '0xbD875FBC6048461f703691793049Da082CeF9e78',
  smoke: { legit40: 'pass transferred 40000000', drain900: 'blocked transferred 0', frozen10: 'blocked transferred 0' },
  txs: { ...prior, ...txs },
}, null, 2));
console.log('deployment-v11.json written');
process.exit(0);
