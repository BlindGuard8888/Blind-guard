import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';

const USD = 1_000_000n;

void describe('BlindGuard v13 sealed freeze', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();

  async function enc(contract: any, user: any, value: bigint) {
    return fhevm.helpers.encryptUint64({
      value, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function dec64(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptUint64({
      euint64: handle, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function decBool(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function setup() {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [
      token.address, '0x0000000000000000000000000000000000000000',
      '0x0000000000000000000000000000000000000000', false,
    ]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const capTx = await enc(guard, owner, 50n * USD);
    const capPeriod = await enc(guard, owner, 120n * USD);
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 86400);
    await guard.write.setPolicy(
      [router.account.address, capTx.externalEuint64, capTx.inputProof,
       capPeriod.externalEuint64, capPeriod.inputProof, expiry],
      { account: owner.account },
    );
    return { token, guard };
  }
  async function spend(guard: any, amount: bigint) {
    const e = await enc(guard, router, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account });
    return decBool(guard, await guard.read.lastResult([router.account.address]), owner);
  }
  async function freezeSealed(guard: any, reason: bigint, until: bigint) {
    const r = await enc(guard, owner, reason);
    const u = await enc(guard, owner, until);
    await guard.write.freezeSealed(
      [router.account.address, r.externalEuint64, r.inputProof, u.externalEuint64, u.inputProof],
      { account: owner.account },
    );
  }

  void it('sealed freeze blocks spend at 0; reason and unlock time owner-only', async function () {
    const { guard } = await setup();
    assert.equal(await spend(guard, 40n * USD), true);
    const until = (await publicClient.getBlock()).timestamp + 3600n;
    await freezeSealed(guard, 7n, until);
    assert.equal(await spend(guard, 10n * USD), false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    const state = await guard.read.policyStateHandles([router.account.address]);
    const reasonH = state[2]; const untilH = state[3];
    assert.equal(await dec64(guard, reasonH, owner), 7n);
    assert.equal(await dec64(guard, untilH, owner), until);
    await assert.rejects(dec64(guard, reasonH, router));
    await assert.rejects(dec64(guard, untilH, router));
  });

  void it('spend passes again after encrypted unlock time passes', async function () {
    const { guard } = await setup();
    const until = (await publicClient.getBlock()).timestamp + 30n;
    await freezeSealed(guard, 3n, until);
    assert.equal(await spend(guard, 10n * USD), false);
    await publicClient.request({ method: 'evm_increaseTime' as any, params: [60] as any });
    await publicClient.request({ method: 'evm_mine' as any, params: [] as any });
    assert.equal(await spend(guard, 10n * USD), true);
  });

  void it('manual freeze overrides sealed schedule; unfreeze restores', async function () {
    const { guard } = await setup();
    const until = (await publicClient.getBlock()).timestamp + 30n;
    await freezeSealed(guard, 1n, until);
    await guard.write.freeze([router.account.address], { account: owner.account });
    await publicClient.request({ method: 'evm_increaseTime' as any, params: [60] as any });
    await publicClient.request({ method: 'evm_mine' as any, params: [] as any });
    assert.equal(await spend(guard, 10n * USD), false);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await spend(guard, 10n * USD), true);
  });
});
