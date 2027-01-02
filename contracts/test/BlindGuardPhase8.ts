import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';

// Phase-8 independent re-audit regression tests (F-A1/F-A2/F-A5/F-A6/F-A7/F-A8).
const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const now = () => Math.floor(Date.now() / 1000);

void describe('BlindGuard phase-8 re-audit', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, router2, , auditor] = await viem.getWalletClients();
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
  async function decBool(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function frozenOf(guard: any, spender: any = router) {
    return decBool(guard, (await guard.read.policyStateHandles([spender.account.address]))[1], owner);
  }
  async function setup(tokenName = 'MockERC7984', withPolicy = true) {
    const token: any = await viem.deployContract(tokenName);
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    if (withPolicy) await setPolicy(guard, router);
    return { token, guard };
  }
  async function setPolicy(guard: any, spender: any, expiry = now() + 86400) {
    const a = await enc(guard, owner, 50n * USD);
    const b = await enc(guard, owner, 120n * USD);
    await guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt(expiry)],
      { account: owner.account },
    );
  }
  async function spend(guard: any, spender: any, amt: bigint) {
    const e = await enc(guard, spender, amt);
    return guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: spender.account });
  }

  // F-A1: fee-on-transfer token reporting net must not break period cap.
  void it('fee token: spent counts gross vault debit, period cap holds', async function () {
    const { guard } = await setup('FeeERC7984');
    await spend(guard, router, 50n * USD);
    await spend(guard, router, 50n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 100n * USD);
    await spend(guard, router, 50n * USD); // headroom 20 < 50: blocked, zero gross
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 100n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    await guard.write.grantBalanceView({ account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 900n * USD);
  });

  // F-A2: decimals fail-open guard.
  void it('constructor rejects non-6-decimals token', async function () {
    const token: any = await viem.deployContract('WrongDecimalsERC7984');
    await assert.rejects(viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]));
  });

  void it('constructor rejects token whose decimals() reverts', async function () {
    const token: any = await viem.deployContract('RevertingDecimalsERC7984');
    await assert.rejects(viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]));
  });

  // F-A5: internal spenders[] duplicates (no public getter in v11, so
  // assert behavior: cycles stay functional, revoke's encrypted freeze
  // survives re-policy until explicit unfreeze).
  void it('revoke + re-policy cycles keep spender functional after unfreeze (no public spenders list)', async function () {
    const { guard } = await setup();
    for (let i = 0; i < 2; i++) {
      await guard.write.revoke([router.account.address], { account: owner.account });
      await setPolicy(guard, router);
    }
    assert.equal(await frozenOf(guard), true);
    await spend(guard, router, 10n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 10n * USD);
  });

  // F-A6: pre-emptive freeze of unknown spender survives first setPolicy.
  void it('freeze before first policy is preserved by setPolicy and settles zero (v11)', async function () {
    const { guard } = await setup('MockERC7984', false);
    await guard.write.freeze([router.account.address], { account: owner.account });
    await setPolicy(guard, router);
    assert.equal(await frozenOf(guard), true);
    await spend(guard, router, 10n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 10n * USD);
  });

  // F-A7: owner-as-spender.
  void it('setPolicy rejects owner as spender', async function () {
    const { guard } = await setup('MockERC7984', false);
    await assert.rejects(setPolicy(guard, owner));
  });

  // F-A8/v11: expiry is encrypted, so role separation is conservative —
  // an expired-but-still-active policy blocks auditor AND guardian roles
  // for any scope until the owner revokes it. After revoke, other-scope
  // auditing is allowed, own scope never is.
  void it('expired-but-active spender cannot audit any scope or be guardian until revoked; after revoke other scope only', async function () {
    const { guard } = await setup('MockERC7984', false);
    await setPolicy(guard, router, now() + 60);
    await setPolicy(guard, router2);
    await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    // Expired spend itself settles zero (v11), policy still active.
    await spend(guard, router, 10n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    // Own scope and other scope both reject while policy is active.
    await assert.rejects(guard.write.grantAuditor(
      [router.account.address, router.account.address, BigInt(now() + 86400)],
      { account: owner.account },
    ));
    await assert.rejects(guard.write.grantAuditor(
      [router.account.address, router2.account.address, BigInt(now() + 86400)],
      { account: owner.account },
    ));
    await assert.rejects(guard.write.setGuardian(
      [router.account.address], { account: owner.account }));
    // Revoke lifts the conservative block.
    await guard.write.revoke([router.account.address], { account: owner.account });
    await guard.write.setGuardian([router.account.address], { account: owner.account });
    await guard.write.setGuardian([ZERO], { account: owner.account });
    // Own scope: still must reject (would decrypt own caps).
    await assert.rejects(guard.write.grantAuditor(
      [router.account.address, router.account.address, BigInt(now() + 86400)],
      { account: owner.account },
    ));
    // Other scope: allowed after revoke.
    await guard.write.grantAuditor(
      [router.account.address, router2.account.address, BigInt(now() + 86400)],
      { account: owner.account },
    );
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[0], router), 50n * USD);
    // Own old caps still not decryptable by router.
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], router));
  });

  // F-A3/F-A4 documented behaviour locked in: balance is vault-wide for
  // any active auditor even with a scopeless grant; caps stay scoped.
  void it('auditor balance disclosure is vault-wide, caps remain scoped', async function () {
    const { guard } = await setup();
    await guard.write.grantAuditor(
      [auditor.account.address, router2.account.address, BigInt(now() + 86400)],
      { account: owner.account },
    );
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 1000n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor));
  });
});
