import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const ZERO_HANDLE = `0x${'0'.repeat(64)}`;

void describe('BlindGuard policy lifecycle + expiry', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, router2, router3] = await viem.getWalletClients();
  const publicClient: any = await viem.getPublicClient();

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
  async function chainNow() {
    const block = await publicClient.getBlock();
    return Number(block.timestamp);
  }
  async function setPolicyAt(guard: any, spender: any, capTx: bigint, capPeriod: bigint, expiry: number) {
    const a = await enc(guard, owner, capTx);
    const b = await enc(guard, owner, capPeriod);
    return guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt(expiry)],
      { account: owner.account },
    );
  }
  async function setPolicy(guard: any, spender: any, capTx = 50n * USD, capPeriod = 120n * USD, ttl = 86400) {
    return setPolicyAt(guard, spender, capTx, capPeriod, (await chainNow()) + ttl);
  }
  async function setup() {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    await setPolicy(guard, router);
    return { token, guard };
  }
  async function spendRaw(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    return guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
  }
  async function spend(guard: any, who: any, amount: bigint) {
    await spendRaw(guard, who, amount);
    return fhevm.helpers.decryptBool({
      ebool: await guard.read.lastResult([who.account.address]),
      contractAddress: guard.address, userAddress: owner.account.address,
    });
  }
  async function bal(token: any, who: any) {
    return dec64(token, await token.read.confidentialBalanceOf([who.account.address]), who);
  }
  async function spentOf(guard: any, who: any = router) {
    return dec64(guard, (await guard.read.policyCapHandles([who.account.address]))[2], owner);
  }
  async function decBool(guard: any, handle: any) {
    return fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: guard.address,
      userAddress: owner.account.address,
    });
  }
  // v11: freeze/expiry state is encrypted; owner decrypts the handles.
  async function frozenOf(guard: any, who: any = router) {
    return decBool(guard, (await guard.read.policyStateHandles([who.account.address]))[1]);
  }
  async function frozenAllOf(guard: any) {
    return decBool(guard, (await guard.read.globalHandles())[3]);
  }
  async function expiryOf(guard: any, who: any = router) {
    return dec64(guard, (await guard.read.policyStateHandles([who.account.address]))[0], owner);
  }
  async function lastTransferredOf(guard: any, who: any = router) {
    return dec64(guard, await guard.read.lastTransferred([who.account.address]), owner);
  }

  void it('constructor rejects zero token; owner/token/MAX_AUDITORS/encrypted frozenAll defaults', async function () {
    await assert.rejects(viem.deployContract('BlindGuard', [ZERO, ZERO, ZERO, false]));
    const { token, guard } = await setup();
    assert.equal((await guard.read.owner()).toLowerCase(), owner.account.address.toLowerCase());
    assert.equal((await guard.read.token()).toLowerCase(), token.address.toLowerCase());
    assert.equal(await guard.read.MAX_AUDITORS(), 3n);
    assert.equal(await frozenAllOf(guard), false);
    assert.equal(await frozenOf(guard), false);
    assert.ok((await expiryOf(guard)) > BigInt(await chainNow()));
  });

  void it('unknown address has no policy/auditor: zero encrypted handles, spend/refresh/revoke revert', async function () {
    const { guard } = await setup();
    // v11: no policyMeta/auditorMeta getters; unset encrypted state
    // reads back as the zero handle and behavior is NoPolicy/NoAuditor.
    assert.equal((await guard.read.policyStateHandles([attacker.account.address]))[0], ZERO_HANDLE);
    assert.equal((await guard.read.policyStateHandles([attacker.account.address]))[1], ZERO_HANDLE);
    assert.equal((await guard.read.policyStateHandles([attacker.account.address]))[4], ZERO_HANDLE);
    assert.equal((await guard.read.policyStateHandles([attacker.account.address]))[5], ZERO_HANDLE);
    await assert.rejects(spendRaw(guard, attacker, 1n * USD));
    await assert.rejects(guard.write.refreshAuditorView(
      [attacker.account.address], { account: attacker.account }));
    await assert.rejects(guard.write.revokeAuditor(
      [attacker.account.address], { account: owner.account }));
  });

  void it('multiple spenders coexist and re-policy keeps each functional (no public spenders list)', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router, 60n * USD, 200n * USD);
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    await setPolicy(guard, router, 60n * USD, 200n * USD); // re-policy again
    assert.equal(await spend(guard, router, 60n * USD), true);
    assert.equal(await spend(guard, router2, 5n * USD), true);
    assert.equal(await spentOf(guard, router), 60n * USD);
    assert.equal(await spentOf(guard, router2), 5n * USD);
  });

  void it('re-policy with lower caps replaces limits and resets spent', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 50n * USD), true);
    await setPolicy(guard, router, 10n * USD, 25n * USD);
    assert.equal(await spentOf(guard), 0n);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], owner), 10n * USD);
    assert.equal(await spend(guard, router, 11n * USD), false);
    assert.equal(await spend(guard, router, 10n * USD), true);
    assert.equal(await bal(token, router), 60n * USD);
  });

  void it('re-policy with higher caps and later expiry updates encrypted expiry', async function () {
    const { guard } = await setup();
    const before = await expiryOf(guard);
    await setPolicy(guard, router, 500n * USD, 900n * USD, 7 * 86400);
    assert.ok((await expiryOf(guard)) > before);
    assert.equal(await frozenOf(guard), false);
    assert.equal(await spend(guard, router, 500n * USD), true);
  });

  void it('re-policy while individually frozen stays frozen until explicit unfreeze; frozen spend settles zero (phase 9/v11)', async function () {
    const { guard } = await setup();
    await guard.write.freeze([router.account.address], { account: owner.account });
    await setPolicy(guard, router);
    assert.equal(await frozenOf(guard), true);
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(await lastTransferredOf(guard), 0n);
    assert.equal(await spentOf(guard), 0n);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await frozenOf(guard), false);
    assert.equal(await spend(guard, router, 1n * USD), true);
  });

  void it('re-policy while freezeAll active settles zero until unfreezeAll', async function () {
    const { guard } = await setup();
    await guard.write.freezeAll({ account: owner.account });
    await setPolicy(guard, router);
    assert.equal(await frozenAllOf(guard), true);
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(await lastTransferredOf(guard), 0n);
    await guard.write.unfreezeAll({ account: owner.account });
    assert.equal(await frozenAllOf(guard), false);
    assert.equal(await spend(guard, router, 1n * USD), true);
  });

  void it('freeze on unknown spender is preserved by later setPolicy and settles zero (phase 8/v11)', async function () {
    const { guard } = await setup();
    await guard.write.freeze([router2.account.address], { account: owner.account });
    assert.equal(await frozenOf(guard, router2), true);
    await assert.rejects(spendRaw(guard, router2, 5n * USD)); // still NoPolicy
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    assert.equal(await frozenOf(guard, router2), true);
    assert.equal(await spend(guard, router2, 5n * USD), false);
    assert.equal(await lastTransferredOf(guard, router2), 0n);
    await guard.write.unfreeze([router2.account.address], { account: owner.account });
    assert.equal(await spend(guard, router2, 5n * USD), true);
  });

  void it('revoke on unknown spender sets encrypted frozen flag and spend still reverts NoPolicy', async function () {
    const { guard } = await setup();
    await guard.write.revoke([attacker.account.address], { account: owner.account });
    assert.equal(await frozenOf(guard, attacker), true);
    await assert.rejects(spendRaw(guard, attacker, 1n * USD));
  });

  void it('unfreeze does not reactivate a revoked policy', async function () {
    const { guard } = await setup();
    await guard.write.revoke([router.account.address], { account: owner.account });
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await frozenOf(guard), false);
    await assert.rejects(spendRaw(guard, router, 1n * USD)); // NoPolicy
  });

  void it('freezeAll + revoke + unfreezeAll: revoked stays revoked, others recover', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    await guard.write.freezeAll({ account: owner.account });
    await guard.write.revoke([router.account.address], { account: owner.account });
    await guard.write.unfreezeAll({ account: owner.account });
    await assert.rejects(spendRaw(guard, router, 1n * USD));
    assert.equal(await spend(guard, router2, 5n * USD), true);
  });

  void it('freezing one of three spenders leaves the other two working', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2, 10n * USD, 10n * USD);
    await setPolicy(guard, router3, 10n * USD, 10n * USD);
    await guard.write.freeze([router2.account.address], { account: owner.account });
    assert.equal(await spend(guard, router, 10n * USD), true);
    assert.equal(await spend(guard, router2, 1n * USD), false);
    assert.equal(await lastTransferredOf(guard, router2), 0n);
    assert.equal(await spend(guard, router3, 10n * USD), true);
  });

  void it('spenders share one vault: caps isolated, balance is the shared constraint', async function () {
    const { token, guard } = await setup();
    await setPolicy(guard, router, 600n * USD, 600n * USD);
    await setPolicy(guard, router2, 600n * USD, 600n * USD);
    assert.equal(await spend(guard, router, 600n * USD), true);
    assert.equal(await spend(guard, router2, 600n * USD), false); // only $400 left
    assert.equal(await spend(guard, router2, 400n * USD), true);
    assert.equal(await bal(token, router), 600n * USD);
    assert.equal(await bal(token, router2), 400n * USD);
  });

  void it('spend exactly at the expiry timestamp settles zero, lastResult false (v8 boundary, v11 no revert)', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const expiry = (await chainNow()) + 100;
    await setPolicyAt(guard, router, 50n * USD, 120n * USD, expiry);
    await publicClient.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
    assert.equal(await spend(guard, router, 10n * USD), false);
    assert.equal(await lastTransferredOf(guard), 0n);
    assert.equal(await spentOf(guard), 0n);
    assert.equal(await expiryOf(guard), BigInt(expiry));
  });

  void it('spend one second after expiry settles zero, lastResult false (v11)', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const expiry = (await chainNow()) + 100;
    await setPolicyAt(guard, router, 50n * USD, 120n * USD, expiry);
    await publicClient.request({ method: 'evm_setNextBlockTimestamp', params: [expiry + 1] });
    assert.equal(await spend(guard, router, 10n * USD), false);
    assert.equal(await lastTransferredOf(guard), 0n);
    assert.equal(await spentOf(guard), 0n);
  });

  void it('setPolicy with expiry equal to block timestamp reverts InvalidExpiry', async function () {
    const { guard } = await setup();
    const target = (await chainNow()) + 50;
    await publicClient.request({ method: 'evm_setNextBlockTimestamp', params: [target] });
    await assert.rejects(setPolicyAt(guard, router2, 5n * USD, 5n * USD, target));
  });

  void it('freeze/unfreeze cannot revive an expired policy', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router, 50n * USD, 120n * USD, 30);
    await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    await guard.write.freeze([router.account.address], { account: owner.account });
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await frozenOf(guard), false);
    assert.ok((await expiryOf(guard)) < BigInt(await chainNow()));
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(await lastTransferredOf(guard), 0n);
  });

  void it('re-policy after expiry revives spender with fresh spent', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router, 50n * USD, 120n * USD, 30);
    assert.equal(await spend(guard, router, 50n * USD), true);
    await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    assert.equal(await spend(guard, router, 1n * USD), false); // expired: zero
    assert.equal(await lastTransferredOf(guard), 0n);
    assert.equal(await spentOf(guard), 50n * USD); // unchanged by blocked attempt
    await setPolicy(guard, router);
    assert.equal(await spentOf(guard), 0n);
    assert.equal(await spend(guard, router, 50n * USD), true);
  });

  void it('owner cannot be a whitelisted spender (phase-8 role separation)', async function () {
    const { guard } = await setup();
    await assert.rejects(setPolicy(guard, owner, 10n * USD, 10n * USD));
  });

  void it('owner withdraw bypasses freezeAll and individual freeze', async function () {
    const { token, guard } = await setup();
    await guard.write.freeze([router.account.address], { account: owner.account });
    await guard.write.freezeAll({ account: owner.account });
    const w = await enc(guard, owner, 100n * USD);
    await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    assert.equal(await bal(token, owner), 100n * USD);
  });

  void it('double freeze and double unfreeze are idempotent', async function () {
    const { guard } = await setup();
    await guard.write.freeze([router.account.address], { account: owner.account });
    await guard.write.freeze([router.account.address], { account: owner.account });
    assert.equal(await frozenOf(guard), true);
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(await lastTransferredOf(guard), 0n);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await spend(guard, router, 1n * USD), true);
  });

  void it('double freezeAll/unfreezeAll are idempotent and encrypted flag decrypts back', async function () {
    const { guard } = await setup();
    await guard.write.freezeAll({ account: owner.account });
    await guard.write.freezeAll({ account: owner.account });
    assert.equal(await frozenAllOf(guard), true);
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(await lastTransferredOf(guard), 0n);
    await guard.write.unfreezeAll({ account: owner.account });
    await guard.write.unfreezeAll({ account: owner.account });
    assert.equal(await frozenAllOf(guard), false);
    assert.equal(await spend(guard, router, 1n * USD), true);
  });
});
