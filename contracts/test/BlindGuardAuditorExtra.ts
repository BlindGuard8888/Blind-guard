import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

const USD = 1_000_000n;

void describe('BlindGuard auditor disclosure — extended', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, router2, auditor, auditor2, auditor3, auditor4] =
    await viem.getWalletClients();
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
  async function setPolicy(guard: any, spender: any, capTx = 50n * USD, capPeriod = 120n * USD) {
    const a = await enc(guard, owner, capTx);
    const b = await enc(guard, owner, capPeriod);
    return guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    );
  }
  async function setup() {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    await setPolicy(guard, router);
    return { token, guard };
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
  }
  async function grant(guard: any, who: any, spender: any = router, ttl = 86400) {
    return guard.write.grantAuditor(
      [who.account.address, spender.account.address, BigInt((await chainNow()) + ttl)],
      { account: owner.account },
    );
  }
  async function advance(seconds: number) {
    await publicClient.request({ method: 'evm_increaseTime', params: [seconds] });
    await publicClient.request({ method: 'evm_mine', params: [] });
  }

  void it('re-grant extends expiry without consuming a second auditor slot', async function () {
    const { guard } = await setup();
    await grant(guard, auditor, router, 3600);
    await grant(guard, auditor, router, 7200);
    // No duplicate slot: two more auditors fit (3 total), a 4th rejects.
    await grant(guard, auditor2);
    await grant(guard, auditor3);
    await assert.rejects(grant(guard, auditor4));
    // Past the first expiry but inside the extended one, the grant is
    // still active: refresh works and new spent handles are shared.
    await advance(4000);
    await guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account });
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 10n * USD);
  });

  void it('re-grant after revoke restores access to future handles', async function () {
    const { guard } = await setup();
    await grant(guard, auditor);
    await guard.write.revokeAuditor([auditor.account.address], { account: owner.account });
    await spend(guard, router, 10n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor));
    await grant(guard, auditor);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 10n * USD);
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 20n * USD);
  });

  void it('re-grant after expiry restores access', async function () {
    const { guard } = await setup();
    await grant(guard, auditor, router, 60);
    await advance(3600);
    // Expired grant is inactive until re-granted.
    await assert.rejects(
      guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account }),
    );
    await grant(guard, auditor);
    await guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account });
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 10n * USD);
  });

  void it('auditor expiry boundary: at expiry timestamp grant is already inactive', async function () {
    const { guard } = await setup();
    const expiry = (await chainNow()) + 100;
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt(expiry)],
      { account: owner.account },
    );
    await publicClient.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    await assert.rejects(guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account }));
    // And future handles stop being shared at the boundary.
    await spend(guard, router, 10n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor));
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 10n * USD);
  });

  void it('max-3 slot is freed when an auditor grant expires', async function () {
    const { guard } = await setup();
    await grant(guard, auditor, router, 60);
    await grant(guard, auditor2);
    await grant(guard, auditor3);
    await assert.rejects(grant(guard, auditor4));
    await advance(3600);
    await grant(guard, auditor4);
    // Freed slot really works for auditor4.
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor4), 50n * USD);
    await guard.write.refreshAuditorView([auditor4.account.address], { account: auditor4.account });
  });

  void it('re-scoping auditor to another spender cuts future handles of old scope', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    await grant(guard, auditor, router);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor), 50n * USD);
    await grant(guard, auditor, router2);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[0], auditor), 5n * USD);
    await spend(guard, router, 10n * USD);
    // New spent handle of the old scope is no longer shared.
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor));
    // Balance disclosure is vault-wide by design and keeps updating.
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 990n * USD);
  });

  void it('auditor sees vault balance move from other spender, not their spent', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    await grant(guard, auditor, router);
    await spend(guard, router2, 5n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 995n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[2], auditor));
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[0], auditor));
  });

  void it('scoped policy revoked: auditor keeps old caps view, balance still updates', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    await grant(guard, auditor, router);
    await guard.write.revoke([router.account.address], { account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor), 50n * USD);
    await spend(guard, router2, 5n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 995n * USD);
  });

  void it('two auditors with different scopes each see only their own policy', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2, 5n * USD, 7n * USD);
    await grant(guard, auditor, router);
    await grant(guard, auditor2, router2);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], auditor), 120n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[1], auditor2), 7n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[1], auditor));
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], auditor2));
  });

  void it('auditor grant expiring does not affect owner or spender operation', async function () {
    const { guard } = await setup();
    await grant(guard, auditor, router, 60);
    await advance(3600);
    await spend(guard, router, 40n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor));
  });

  void it('revoking an already-revoked auditor reverts', async function () {
    const { guard } = await setup();
    await grant(guard, auditor);
    await guard.write.revokeAuditor([auditor.account.address], { account: owner.account });
    await assert.rejects(guard.write.revokeAuditor([auditor.account.address], { account: owner.account }));
  });

  void it('before any grant, auditor decrypts nothing: period cap, spent, balance denied', async function () {
    const { guard } = await setup();
    await spend(guard, router, 10n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], auditor));
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor));
    await assert.rejects(dec64(guard, await guard.read.vaultBalance(), auditor));
    void attacker;
  });

  void it('grant scoped to spender with no policy yet: balance only, caps after setPolicy', async function () {
    const { guard } = await setup();
    await grant(guard, auditor, router2); // router2 has no policy yet
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 1000n * USD);
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[0], auditor), 5n * USD);
    await spend(guard, router2, 5n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[2], auditor), 5n * USD);
  });
});
