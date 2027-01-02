import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const now = () => Math.floor(Date.now() / 1000);

void describe('BlindGuard auditor selective disclosure', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, router2, auditor, auditor2, auditor3, auditor4] =
    await viem.getWalletClients();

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
  async function setPolicy(guard: any, spender: any, capTx = 50n * USD, capPeriod = 120n * USD) {
    const a = await enc(guard, owner, capTx);
    const b = await enc(guard, owner, capPeriod);
    return guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt(now() + 86400)],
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
      [who.account.address, spender.account.address, BigInt(now() + ttl)],
      { account: owner.account },
    );
  }

  void it('auditor decrypts granted caps/spent/balance, cannot move funds or manage', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    // Before grant: nothing decryptable.
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor));
    await grant(guard, auditor);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor), 50n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], auditor), 120n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 40n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 960n * USD);
    // Grant is active: the auditor may refresh its own view.
    await guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account });
    // Read-only: every state-changing path rejects the auditor.
    const e = await enc(guard, auditor, 1n * USD);
    await assert.rejects(guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: auditor.account }));
    await assert.rejects(guard.write.withdraw([e.externalEuint64, e.inputProof], { account: auditor.account }));
    await assert.rejects(guard.write.freeze([router.account.address], { account: auditor.account }));
    await assert.rejects(guard.write.revoke([router.account.address], { account: auditor.account }));
    await assert.rejects(guard.write.freezeAll({ account: auditor.account }));
    await assert.rejects(guard.write.revokeAuditor([auditor.account.address], { account: auditor.account }));
    await assert.rejects(guard.write.grantAuditor(
      [attacker.account.address, router.account.address, BigInt(now() + 86400)],
      { account: auditor.account },
    ));
  });

  void it('active auditor sees new spent/balance handles after later spends', async function () {
    const { guard } = await setup();
    await grant(guard, auditor);
    await spend(guard, router, 40n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 40n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 960n * USD);
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 50n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 950n * USD);
  });

  void it('revoke stops future handles; already-granted handle stays decryptable (ACL limit)', async function () {
    const { guard } = await setup();
    await grant(guard, auditor);
    await spend(guard, router, 40n * USD);
    const oldSpent = (await guard.read.policyCapHandles([router.account.address]))[2];
    assert.equal(await dec64(guard, oldSpent, auditor), 40n * USD);
    await guard.write.revokeAuditor([auditor.account.address], { account: owner.account });
    // Revoked: a second revoke reverts (no active grant to revoke).
    await assert.rejects(
      guard.write.revokeAuditor([auditor.account.address], { account: owner.account }),
    );
    await spend(guard, router, 10n * USD);
    const newSpent = (await guard.read.policyCapHandles([router.account.address]))[2];
    // Future handle not shared after revocation.
    await assert.rejects(dec64(guard, newSpent, auditor));
    await assert.rejects(dec64(guard, await guard.read.vaultBalance(), auditor));
    await assert.rejects(guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account }));
    // Honest ACL limitation: the previously granted handle cannot be
    // un-granted onchain and remains decryptable by that auditor.
    assert.equal(await dec64(guard, oldSpent, auditor), 40n * USD);
    // Owner still sees everything.
    assert.equal(await dec64(guard, newSpent, owner), 50n * USD);
  });

  void it('expiry stops future handles and refresh', async function () {
    const { guard } = await setup();
    await grant(guard, auditor, router, 60);
    await spend(guard, router, 40n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 40n * USD);
    const publicClient: any = await viem.getPublicClient();
    await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    // Expired grant is inactive: refresh already reverts.
    await assert.rejects(
      guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account }),
    );
    await spend(guard, router, 10n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor));
    await assert.rejects(guard.write.refreshAuditorView([auditor.account.address], { account: owner.account }));
  });

  void it('scope isolation: auditor of router cannot decrypt router2 caps', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    await grant(guard, auditor, router);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor), 50n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[0], auditor));
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[2], auditor));
  });

  void it('grant validation: zero/owner/past-expiry rejected, max 3 active auditors', async function () {
    const { guard } = await setup();
    await assert.rejects(guard.write.grantAuditor(
      [ZERO, router.account.address, BigInt(now() + 86400)], { account: owner.account },
    ));
    await assert.rejects(guard.write.grantAuditor(
      [owner.account.address, router.account.address, BigInt(now() + 86400)], { account: owner.account },
    ));
    await assert.rejects(guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt(now() - 10)], { account: owner.account },
    ));
    await grant(guard, auditor);
    await grant(guard, auditor2);
    await grant(guard, auditor3);
    await assert.rejects(grant(guard, auditor4));
    // Re-granting an already-active auditor does not consume a new slot.
    await grant(guard, auditor, router, 90000);
    // Revoking frees a slot.
    await guard.write.revokeAuditor([auditor3.account.address], { account: owner.account });
    await grant(guard, auditor4);
    // Freed slot really works: auditor4 decrypts the scoped caps and
    // may refresh its view.
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor4), 50n * USD);
    await guard.write.refreshAuditorView([auditor4.account.address], { account: auditor4.account });
  });

  void it('grant before policy exists; setPolicy shares new handles with active auditor', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    await grant(guard, auditor);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 1000n * USD);
    await setPolicy(guard, router);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor), 50n * USD);
    await spend(guard, router, 40n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 40n * USD);
  });

  void it('refreshAuditorView by auditor re-shares current handles', async function () {
    const { guard } = await setup();
    await grant(guard, auditor);
    await guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account });
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 0n);
    await assert.rejects(guard.write.refreshAuditorView([auditor.account.address], { account: attacker.account }));
  });

  void it('grantAuditor rejects zero spender; revoke unknown auditor rejects', async function () {
    const { guard } = await setup();
    await assert.rejects(guard.write.grantAuditor(
      [auditor.account.address, ZERO, BigInt(now() + 86400)], { account: owner.account },
    ));
    await assert.rejects(guard.write.revokeAuditor([auditor.account.address], { account: owner.account }));
  });

  void it('re-policy after auditor revoke rotates caps handles away from auditor', async function () {
    const { guard } = await setup();
    await grant(guard, auditor);
    const oldCap = (await guard.read.policyCapHandles([router.account.address]))[0];
    assert.equal(await dec64(guard, oldCap, auditor), 50n * USD);
    await guard.write.revokeAuditor([auditor.account.address], { account: owner.account });
    await setPolicy(guard, router, 60n * USD, 200n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor));
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], owner), 60n * USD);
  });

  void it('auditor sees withdraw balance change while grant active', async function () {
    const { guard } = await setup();
    await grant(guard, auditor);
    const w = await enc(guard, owner, 250n * USD);
    await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 750n * USD);
  });
});
