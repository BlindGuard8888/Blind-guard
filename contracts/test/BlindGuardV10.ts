import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeAbiParameters, keccak256 } from 'viem';
const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const DAY = 86400;
void describe('BlindGuard v10 hardening, v11 semantics', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, recipient, guardian, auditor] = await viem.getWalletClients();
  const publicClient: any = await viem.getPublicClient();
  async function enc(contract: any, user: any, value: bigint) {
    return fhevm.helpers.encryptUint64({ value, contractAddress: contract.address, userAddress: user.account.address });
  }
  async function dec64(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptUint64({ euint64: handle, contractAddress: contract.address, userAddress: user.account.address });
  }
  async function now() { return Number((await publicClient.getBlock()).timestamp); }
  async function advance(sec: number) {
    await publicClient.request({ method: 'evm_increaseTime', params: [sec] });
    await publicClient.request({ method: 'evm_mine', params: [] });
  }
  function actionHash(kind: number, a: string, b: string = ZERO, c: string = ZERO, expiry: bigint = 0n, flag: boolean = false) {
    return keccak256(encodeAbiParameters(
      [{ type: 'uint8' }, { type: 'address' }, { type: 'address' }, { type: 'address' }, { type: 'uint256' }, { type: 'bool' }],
      [kind, a, b, c, expiry, flag] as any));
  }
  async function setup() {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, ZERO, guardian.account.address, true]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const g = await enc(guard, owner, 500n * USD);
    await guard.write.setGlobalCap([g.externalEuint64, g.inputProof], { account: owner.account });
    return { token, guard };
  }
  async function policy(guard: any, spender: any, capTx = 50n * USD, capPeriod = 120n * USD) {
    const a = await enc(guard, owner, capTx), b = await enc(guard, owner, capPeriod);
    await guard.write.setPolicy([spender, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt((await now()) + 30 * DAY)], { account: owner.account });
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return fhevm.helpers.decryptBool({ ebool: await guard.read.lastResult([who.account.address]), contractAddress: guard.address, userAddress: owner.account.address });
  }

  void it('timelock covers setPolicy and withdraw; freeze stays instant', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    assert.equal(await spend(guard, router, 40n * USD), true);
    await guard.write.enableTimelock([3600n], { account: owner.account });
    const a = await enc(guard, owner, 60n * USD), b = await enc(guard, owner, 150n * USD);
    const expiry = BigInt((await now()) + 30 * DAY);
    await assert.rejects(guard.write.setPolicy([router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, expiry], { account: owner.account }));
    const w = await enc(guard, owner, 100n * USD);
    await assert.rejects(guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account }));
    await guard.write.queueSetPolicy([router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, expiry], { account: owner.account });
    await guard.write.queueWithdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    assert.ok((await guard.read.pendingPolicyEta([router.account.address])) > 0n);
    assert.ok((await guard.read.pendingWithdrawEta()) > 0n);
    await assert.rejects(guard.write.executeQueuedSetPolicy([router.account.address], { account: owner.account }));
    await assert.rejects(guard.write.executeQueuedWithdraw({ account: owner.account }));
    // panic freeze is NOT timelocked; unfreeze IS (fix pass, kind 3)
    await guard.write.freeze([router.account.address], { account: guardian.account });
    await assert.rejects(guard.write.unfreeze([router.account.address], { account: owner.account }));
    await guard.write.queueSensitiveAction([actionHash(3, router.account.address)], { account: owner.account });
    await advance(3601);
    await guard.write.executeQueuedSensitiveAction(
      [3, router.account.address, ZERO, ZERO, 0n, false], { account: owner.account });
    await guard.write.executeQueuedSetPolicy([router.account.address], { account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], owner), 150n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n); // re-policy reset
    await guard.write.executeQueuedWithdraw({ account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[2], owner), 100n * USD);
    await assert.rejects(guard.write.executeQueuedWithdraw({ account: owner.account })); // consumed
  });

  void it('probe cooldown up to 7 days; shortening is timelocked', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    await assert.rejects(guard.write.setProbeCooldown([BigInt(8 * DAY)], { account: owner.account }));
    await guard.write.setProbeCooldown([BigInt(2 * DAY)], { account: owner.account }); // > v9 1-day cap
    assert.equal(await guard.read.probeCooldown(), BigInt(2 * DAY));
    await guard.write.enableTimelock([3600n], { account: owner.account });
    await guard.write.setProbeCooldown([BigInt(3 * DAY)], { account: owner.account }); // lengthening instant
    await assert.rejects(guard.write.setProbeCooldown([60n], { account: owner.account })); // shortening blocked
    await guard.write.queueProbeCooldown([60n], { account: owner.account });
    await assert.rejects(guard.write.executeQueuedProbeCooldown({ account: owner.account }));
    await advance(3601);
    await guard.write.executeQueuedProbeCooldown({ account: owner.account });
    assert.equal(await guard.read.probeCooldown(), 60n);
  });

  void it('plain revokeAuditor auto-rotates; updateCaps rotates spent; re-policy handles not shared', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    assert.equal(await spend(guard, router, 40n * USD), true);
    await guard.write.grantAuditorScoped([auditor.account.address, router.account.address, BigInt((await now()) + DAY), false], { account: owner.account });
    const oldCap = (await guard.read.policyCapHandles([router.account.address]))[1];
    const oldSpent = (await guard.read.policyCapHandles([router.account.address]))[2];
    assert.equal(await dec64(guard, oldSpent, auditor), 40n * USD);
    await guard.write.revokeAuditor([auditor.account.address], { account: owner.account }); // v10: auto-rotate
    const newCap = (await guard.read.policyCapHandles([router.account.address]))[1];
    const newSpent = (await guard.read.policyCapHandles([router.account.address]))[2];
    assert.notEqual(newCap, oldCap);
    assert.notEqual(newSpent, oldSpent);
    await assert.rejects(dec64(guard, newCap, auditor));
    await assert.rejects(dec64(guard, newSpent, auditor));
    assert.equal(await dec64(guard, newSpent, owner), 40n * USD);
    assert.equal(await dec64(guard, oldSpent, auditor), 40n * USD); // old snapshot, documented
    // updateCaps rotates spent again; revoked auditor still cannot read it
    const a = await enc(guard, owner, 55n * USD), b = await enc(guard, owner, 130n * USD);
    await guard.write.updateCaps([router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof], { account: owner.account });
    const spentAfterCaps = (await guard.read.policyCapHandles([router.account.address]))[2];
    assert.notEqual(spentAfterCaps, newSpent);
    await assert.rejects(dec64(guard, spentAfterCaps, auditor));
    assert.equal(await dec64(guard, spentAfterCaps, owner), 40n * USD); // spent preserved
    // re-policy: fresh handles, revoked auditor gets nothing
    await policy(guard, router.account.address, 65n * USD, 140n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], auditor));
    assert.equal(await spend(guard, router, 10n * USD), true);
  });

  void it('queued withdraw from previous owner is stale after ownership transfer', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    await guard.write.enableTimelock([3600n], { account: owner.account });
    const w = await enc(guard, owner, 100n * USD);
    await guard.write.queueWithdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    // transferOwnership is timelocked too (fix pass, kind 7)
    await assert.rejects(guard.write.transferOwnership([recipient.account.address], { account: owner.account }));
    await guard.write.queueSensitiveAction([actionHash(7, recipient.account.address)], { account: owner.account });
    await advance(3601);
    await guard.write.executeQueuedSensitiveAction(
      [7, recipient.account.address, ZERO, ZERO, 0n, false], { account: owner.account });
    await guard.write.acceptOwnership({ account: recipient.account });
    await assert.rejects(guard.write.executeQueuedWithdraw({ account: recipient.account })); // stale
    await guard.write.cancelQueuedActions([ZERO], { account: recipient.account });
    const w2 = await enc(guard, recipient, 50n * USD);
    await guard.write.queueWithdraw([w2.externalEuint64, w2.inputProof], { account: recipient.account });
    await advance(3601);
    await guard.write.executeQueuedWithdraw({ account: recipient.account });
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[2], recipient), 50n * USD);
  });

  void it('balance-handle allow cache and v11 period reset (re-anchors to triggering spend) keep decrypts correct', async function () {
    const { guard } = await setup();
    const a = await enc(guard, owner, 50n * USD), b = await enc(guard, owner, 120n * USD);
    await guard.write.setPolicyWithPeriod([router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt((await now()) + 30 * DAY), BigInt(DAY)], { account: owner.account });
    await guard.write.grantAuditorScoped([auditor.account.address, router.account.address, BigInt((await now()) + 30 * DAY), true], { account: owner.account });
    // repeat policy-only changes: balance handle unchanged, cached allows skipped
    for (const cap of [55n, 60n]) {
      const x = await enc(guard, owner, cap * USD), y = await enc(guard, owner, 130n * USD);
      await guard.write.updateCaps([router.account.address, x.externalEuint64, x.inputProof, y.externalEuint64, y.inputProof], { account: owner.account });
    }
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 1000n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 1000n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[4], owner), BigInt(DAY));
    const start0 = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner);
    assert.ok(start0 > 0n);
    assert.equal(await spend(guard, router, 40n * USD), true);
    await advance(DAY + 1); // period rollover inside next spend
    assert.equal(await spend(guard, router, 40n * USD), true);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    // v11: window re-anchored to the triggering spend, not start0 + DAY.
    const start1 = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner);
    assert.equal(start1, BigInt(await now()));
    assert.ok(start1 > start0 + BigInt(DAY));
    assert.ok((await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[0], owner)) > start1);
    assert.equal(
      await fhevm.helpers.decryptBool({ ebool: (await guard.read.policyStateHandles([router.account.address]))[1], contractAddress: guard.address, userAddress: owner.account.address }),
      false,
    );
  });
});
