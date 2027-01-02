import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

// Mutation-killer tests (2026-12-27): each test kills a mutant that
// survived the existing suite. See MUTATION-REPORT.md (M17, M19).
const USD = 1_000_000n;
const now = () => Math.floor(Date.now() / 1000);

void describe('BlindGuard mutation killers', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, , , auditor] = await viem.getWalletClients();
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
  async function setup(tokenName = 'MockERC7984') {
    const token: any = await viem.deployContract(tokenName);
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const a = await enc(guard, owner, 50n * USD);
    const b = await enc(guard, owner, 120n * USD);
    await guard.write.setPolicy(
      [router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt(now() + 86400)],
      { account: owner.account },
    );
    return { token, guard };
  }

  // Kills M17: removing the active/expiry guard in
  // _shareBalanceWithAuditors (withdraw path). An expired auditor is
  // still in the internal auditor list until the next grant prunes it
  // (no public auditorList/auditorMeta getter in v11), so only that
  // guard stops withdraw() from sharing the fresh balance handle.
  void it('expired auditor does not get fresh balance handle after owner withdraw', async function () {
    const { guard } = await setup();
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt(now() + 60)],
      { account: owner.account },
    );
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), auditor), 1000n * USD);
    await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    // Behavior proof the auditor is expired: refresh reverts NoAuditor
    // and shares nothing.
    await assert.rejects(guard.write.refreshAuditorView(
      [auditor.account.address], { account: auditor.account }));
    const w = await enc(guard, owner, 10n * USD);
    await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    // Fresh post-withdraw balance handle must NOT be shared with the
    // expired auditor; owner still decrypts it.
    await assert.rejects(dec64(guard, await guard.read.vaultBalance(), auditor));
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 990n * USD);
  });

  // Kills M19: lastResult = ok (dropping accounted == amount). Policy
  // passes but the token only moves 10 of 40 USD, so the result must
  // be false and accounting must reflect the partial move.
  void it('partial token transfer: lastResult false, spent counts only what moved', async function () {
    const { guard } = await setup('PartialTransferERC7984');
    const e = await enc(guard, router, 40n * USD);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account });
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 10n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
  });
});
