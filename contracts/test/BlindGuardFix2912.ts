import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeAbiParameters, encodeFunctionData, keccak256 } from 'viem';

// Fix pass 2026-12-29:
//  (1) OwnerMultisig: nonexistent-id reverts, revokeConfirmation, tx
//      expiry, owner rotation/threshold via self-call only.
//  (2) BlindGuard timelock covers clearBound/unfreeze(-all)/
//      grantAuditor/guardian-removal/transferOwnership; queued
//      actions expire and remember who queued them.
//  (3) Bound nonce monotonic across clear/re-bind (router never wedges).
//  (4) expiry/periodDuration uint64 range validation.
//  (5) Factory immutable token whitelist (constructor param).
const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const DAY = 86400;
const UINT64_MAX = 2n ** 64n - 1n;

void describe('BlindGuard fix pass 2026-12-29', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, spender, attacker, recipient, guardian, auditor, initiator, co1, co2, co3] =
    await viem.getWalletClients();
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
  async function queueAction(guard: any, kind: number, a: string, b: string = ZERO, c: string = ZERO, expiry: bigint = 0n, flag: boolean = false, who: any = owner) {
    await guard.write.queueSensitiveAction([actionHash(kind, a, b, c, expiry, flag)] as any, { account: who.account });
  }
  async function execAction(guard: any, kind: number, a: string, b: string = ZERO, c: string = ZERO, expiry: bigint = 0n, flag: boolean = false, who: any = owner) {
    return guard.write.executeQueuedSensitiveAction([kind, a, b, c, expiry, flag] as any, { account: who.account });
  }
  async function setup(guardianAddr: any = guardian.account.address) {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, ZERO, guardianAddr, false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    return { token, guard };
  }
  async function policy(guard: any, who: string) {
    const a = await enc(guard, owner, 50n * USD), b = await enc(guard, owner, 120n * USD);
    await guard.write.setPolicy([who, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt((await now()) + 30 * DAY)], { account: owner.account });
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return fhevm.helpers.decryptBool({ ebool: await guard.read.lastResult([who.account.address]), contractAddress: guard.address, userAddress: owner.account.address });
  }

  // --- (1) OwnerMultisig ------------------------------------------------
  void it('multisig: confirm/execute/revoke on nonexistent id revert; zero target reverts', async function () {
    const ms: any = await viem.deployContract('OwnerMultisig',
      [[owner.account.address, co1.account.address, co2.account.address], 2n]);
    await assert.rejects(ms.write.confirm([0n], { account: owner.account }));
    await assert.rejects(ms.write.confirm([99n], { account: co1.account }));
    await assert.rejects(ms.write.execute([0n], { account: owner.account }));
    await assert.rejects(ms.write.revokeConfirmation([0n], { account: owner.account }));
    await assert.rejects(ms.write.submit([ZERO, 0n, '0x'], { account: owner.account }));
    assert.equal(await ms.read.txCount(), 0n);
    assert.equal(await ms.read.threshold(), 2n);
    assert.equal((await ms.read.owners()).length, 3);
  });

  void it('multisig: revokeConfirmation drops below threshold; re-confirm restores', async function () {
    const ms: any = await viem.deployContract('OwnerMultisig',
      [[owner.account.address, co1.account.address, co2.account.address], 2n]);
    await ms.write.submit([recipient.account.address, 0n, '0x'], { account: owner.account }); // id 0, 1 conf
    await ms.write.confirm([0n], { account: co1.account }); // 2 conf
    await assert.rejects(ms.write.revokeConfirmation([0n], { account: co2.account })); // never confirmed
    await ms.write.revokeConfirmation([0n], { account: co1.account });
    assert.equal(await ms.read.isConfirmed([0n, co1.account.address]), false);
    await assert.rejects(ms.write.execute([0n], { account: owner.account })); // back to 1/2
    await ms.write.confirm([0n], { account: co2.account });
    await ms.write.execute([0n], { account: owner.account });
    await assert.rejects(ms.write.execute([0n], { account: owner.account })); // already executed
    await assert.rejects(ms.write.revokeConfirmation([0n], { account: owner.account }));
    const tx = await ms.read.getTx([0n]);
    assert.equal(tx[3], true); // executed
  });

  void it('multisig: rotation/threshold only via self-call; removed owner confirmation stops counting', async function () {
    const ms: any = await viem.deployContract('OwnerMultisig',
      [[owner.account.address, co1.account.address, co2.account.address], 2n]);
    // Direct calls by a single owner revert.
    await assert.rejects(ms.write.addOwner([co3.account.address], { account: owner.account }));
    await assert.rejects(ms.write.removeOwner([co1.account.address], { account: owner.account }));
    await assert.rejects(ms.write.changeThreshold([1n], { account: owner.account }));
    await assert.rejects(ms.write.replaceOwner([co1.account.address, co3.account.address], { account: owner.account }));

    async function selfExec(data: `0x${string}`, id: bigint, submitter: any = owner, confirmer: any = co2) {
      await ms.write.submit([ms.address, 0n, data], { account: submitter.account });
      await ms.write.confirm([id], { account: confirmer.account });
      await ms.write.execute([id], { account: submitter.account });
    }
    // Pending tx id 0 confirmed by owner + co1.
    await ms.write.submit([recipient.account.address, 0n, '0x'], { account: owner.account });
    await ms.write.confirm([0n], { account: co1.account });
    // Remove co1 via self-call (id 1, confirmed by owner + co2).
    await selfExec(encodeFunctionData({ abi: ms.abi, functionName: 'removeOwner', args: [co1.account.address] }), 1n);
    assert.equal(await ms.read.isOwner([co1.account.address]), false);
    assert.equal((await ms.read.owners()).length, 2);
    // co1's confirmation on tx 0 no longer counts: 1 current of 2 needed.
    await assert.rejects(ms.write.execute([0n], { account: owner.account }));
    await assert.rejects(ms.write.submit([recipient.account.address, 0n, '0x'], { account: co1.account }));
    await ms.write.confirm([0n], { account: co2.account });
    await ms.write.execute([0n], { account: owner.account });
    // Cannot remove below threshold (2 owners, threshold 2).
    await ms.write.submit([ms.address, 0n,
      encodeFunctionData({ abi: ms.abi, functionName: 'removeOwner', args: [co2.account.address] })],
      { account: owner.account }); // id 2
    await ms.write.confirm([2n], { account: co2.account });
    await assert.rejects(ms.write.execute([2n], { account: owner.account }));
    // Add co3 (id 3), replace co2 with co1 (id 4), raise threshold to 3 (id 5).
    await selfExec(encodeFunctionData({ abi: ms.abi, functionName: 'addOwner', args: [co3.account.address] }), 3n);
    await selfExec(encodeFunctionData({ abi: ms.abi, functionName: 'replaceOwner', args: [co2.account.address, co1.account.address] }), 4n, owner, co3);
    assert.equal(await ms.read.isOwner([co2.account.address]), false);
    assert.equal(await ms.read.isOwner([co1.account.address]), true);
    await selfExec(encodeFunctionData({ abi: ms.abi, functionName: 'changeThreshold', args: [3n] }), 5n, owner, co1);
    assert.equal(await ms.read.threshold(), 3n);
    // New tx needs all 3 confirmations now.
    await ms.write.submit([recipient.account.address, 0n, '0x'], { account: owner.account }); // id 6
    await ms.write.confirm([6n], { account: co1.account });
    await assert.rejects(ms.write.execute([6n], { account: owner.account }));
    await ms.write.confirm([6n], { account: co3.account });
    await ms.write.execute([6n], { account: owner.account });
  });

  void it('multisig: submitted tx expires after TX_TTL (confirm and execute revert)', async function () {
    const ms: any = await viem.deployContract('OwnerMultisig',
      [[owner.account.address, co1.account.address], 2n]);
    await ms.write.submit([recipient.account.address, 0n, '0x'], { account: owner.account });
    await ms.write.confirm([0n], { account: co1.account });
    await advance(7 * DAY + 1);
    await assert.rejects(ms.write.execute([0n], { account: owner.account }));
    await ms.write.submit([recipient.account.address, 0n, '0x'], { account: owner.account }); // id 1, fresh
    await advance(7 * DAY + 1);
    await assert.rejects(ms.write.confirm([1n], { account: co1.account }));
  });

  // --- (2) Timelock covers sensitive actions ----------------------------
  void it('timelock: clearBound/unfreeze(-all)/grantAuditor/guardian-removal/transfer queue+execute; freeze instant', async function () {
    const { guard } = await setup();
    await policy(guard, spender.account.address);
    await guard.write.setBoundPolicy(
      [spender.account.address, initiator.account.address, recipient.account.address], { account: owner.account });
    await guard.write.freeze([spender.account.address], { account: owner.account });
    await guard.write.freezeAll({ account: guardian.account });
    await guard.write.enableTimelock([3600n], { account: owner.account });

    const audExpiry = BigInt((await now()) + 30 * DAY);
    // Direct sensitive actions all revert under the timelock.
    await assert.rejects(guard.write.unfreeze([spender.account.address], { account: owner.account }));
    await assert.rejects(guard.write.unfreezeAll({ account: owner.account }));
    await assert.rejects(guard.write.clearBoundPolicy([spender.account.address], { account: owner.account }));
    await assert.rejects(guard.write.setBoundPolicy(
      [spender.account.address, initiator.account.address, attacker.account.address], { account: owner.account })); // replace binding
    await assert.rejects(guard.write.grantAuditor(
      [auditor.account.address, spender.account.address, audExpiry], { account: owner.account }));
    await assert.rejects(guard.write.grantAuditorScoped(
      [auditor.account.address, spender.account.address, audExpiry, false], { account: owner.account }));
    await assert.rejects(guard.write.setGuardian([ZERO], { account: owner.account })); // removal
    await assert.rejects(guard.write.setGuardian([co1.account.address], { account: owner.account })); // replacement
    await assert.rejects(guard.write.transferOwnership([recipient.account.address], { account: owner.account }));
    // Panic/tightening paths stay instant.
    await guard.write.freeze([spender.account.address], { account: guardian.account });
    await guard.write.setGuardian([guardian.account.address], { account: owner.account }); // same guardian

    // Queue every sensitive kind.
    await queueAction(guard, 3, spender.account.address); // unfreeze
    await queueAction(guard, 4, ZERO); // unfreezeAll
    await queueAction(guard, 5, auditor.account.address, spender.account.address, ZERO, audExpiry, false);
    await queueAction(guard, 1, spender.account.address); // clearBound
    await queueAction(guard, 6, ZERO); // remove guardian
    await queueAction(guard, 7, recipient.account.address); // transfer ownership
    // Early execute and parameter mismatch (hash not queued) revert.
    await assert.rejects(execAction(guard, 3, spender.account.address));
    await advance(3601);
    await assert.rejects(execAction(guard, 3, attacker.account.address));
    await assert.rejects(execAction(guard, 5, auditor.account.address, spender.account.address, ZERO, audExpiry, true));

    await execAction(guard, 3, spender.account.address);
    await execAction(guard, 4, ZERO);
    await execAction(guard, 5, auditor.account.address, spender.account.address, ZERO, audExpiry, false);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([spender.account.address]))[1], auditor), 120n * USD);
    await execAction(guard, 1, spender.account.address); // bound cleared
    // First-time (re)bind after a queued clear is instant again.
    await guard.write.setBoundPolicy(
      [spender.account.address, initiator.account.address, recipient.account.address], { account: owner.account });
    await execAction(guard, 6, ZERO); // guardian removed
    await assert.rejects(guard.write.freezeAll({ account: guardian.account }));
    await execAction(guard, 7, recipient.account.address);
    await guard.write.acceptOwnership({ account: recipient.account });
    assert.equal((await guard.read.owner()).toLowerCase(), recipient.account.address.toLowerCase());
  });

  void it('timelock: first guardian set is instant, removal queues; pre-timelock nomination cannot accept', async function () {
    const { guard } = await setup(ZERO);
    await guard.write.transferOwnership([recipient.account.address], { account: owner.account });
    await guard.write.enableTimelock([3600n], { account: owner.account });
    await assert.rejects(guard.write.acceptOwnership({ account: recipient.account })); // nominated pre-timelock
    await guard.write.setGuardian([guardian.account.address], { account: owner.account }); // first set instant
    await assert.rejects(guard.write.setGuardian([ZERO], { account: owner.account }));
    await queueAction(guard, 6, ZERO);
    await queueAction(guard, 7, recipient.account.address); // re-nominate through queue
    await advance(3601);
    await execAction(guard, 6, ZERO);
    await assert.rejects(guard.write.freezeAll({ account: guardian.account }));
    await execAction(guard, 7, recipient.account.address);
    await guard.write.acceptOwnership({ account: recipient.account });
    assert.equal((await guard.read.owner()).toLowerCase(), recipient.account.address.toLowerCase());
  });

  void it('timelock: queued actions expire after window and are stale for a new owner (incl. reset queue)', async function () {
    const { guard } = await setup();
    await policy(guard, spender.account.address);
    await guard.write.freeze([spender.account.address], { account: owner.account });
    await guard.write.enableTimelock([3600n], { account: owner.account });
    await queueAction(guard, 3, spender.account.address); // unfreeze, queued by owner
    await guard.write.queueResetGlobalSpent({ account: owner.account });
    await queueAction(guard, 7, recipient.account.address);
    await advance(3601);
    await execAction(guard, 7, recipient.account.address);
    await guard.write.acceptOwnership({ account: recipient.account });
    // New owner cannot execute the previous owner's queued actions.
    await assert.rejects(execAction(guard, 3, spender.account.address, ZERO, ZERO, 0n, false, recipient));
    await assert.rejects(guard.write.executeQueuedReset({ account: recipient.account }));
    // Re-queue as new owner, let it expire (delay + 7d window), re-queue, execute.
    await queueAction(guard, 3, spender.account.address, ZERO, ZERO, 0n, false, recipient);
    await advance(3601 + 7 * DAY + 1);
    await assert.rejects(execAction(guard, 3, spender.account.address, ZERO, ZERO, 0n, false, recipient));
    await queueAction(guard, 3, spender.account.address, ZERO, ZERO, 0n, false, recipient);
    await advance(3601);
    await execAction(guard, 3, spender.account.address, ZERO, ZERO, 0n, false, recipient);
    // Unfrozen, policy still live (v14: lastResult decrypts as the
    // vault owner, now recipient; the spender has no grant).
    const e = await enc(guard, spender, 10n * USD);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: spender.account });
    assert.equal(await fhevm.helpers.decryptBool(
      { ebool: await guard.read.lastResult([spender.account.address]), contractAddress: guard.address, userAddress: recipient.account.address }), true);
  });

  // --- (3) Bound nonce desync -------------------------------------------
  void it('bound router: clear + re-bind same router resumes nonce instead of wedging', async function () {
    const { token, guard } = await setup();
    const router: any = await viem.deployContract('BoundSpendRouter',
      [guard.address, initiator.account.address, recipient.account.address]);
    await policy(guard, router.address);
    await guard.write.setBoundPolicy(
      [router.address, initiator.account.address, recipient.account.address], { account: owner.account });
    async function boundSpend(amount: bigint, nonce: bigint) {
      const e = await fhevm.helpers.encryptUint64({ value: amount, contractAddress: guard.address, userAddress: router.address });
      await router.write.execute([e.externalEuint64, e.inputProof, BigInt((await now()) + 3600), nonce], { account: initiator.account });
    }
    await boundSpend(10n * USD, 0n);
    assert.equal(await guard.read.boundNonce([router.address]), 1n);
    assert.equal(await router.read.nextNonce(), 1n);
    // Clear and re-bind the SAME router: vault nonce must not reset to 0.
    await guard.write.clearBoundPolicy([router.address], { account: owner.account });
    assert.equal(await guard.read.boundNonce([router.address]), 1n);
    await guard.write.setBoundPolicy(
      [router.address, initiator.account.address, recipient.account.address], { account: owner.account });
    await boundSpend(10n * USD, 1n); // would wedge forever before the fix
    assert.equal(await guard.read.boundNonce([router.address]), 2n);
    assert.equal(await dec64(token, await token.read.confidentialBalanceOf([recipient.account.address]), recipient), 20n * USD);
    // syncNonce: initiator only, forward only.
    await assert.rejects(router.write.syncNonce([5n], { account: attacker.account }));
    await assert.rejects(router.write.syncNonce([1n], { account: initiator.account })); // backward
    await router.write.syncNonce([2n], { account: initiator.account }); // no-op forward
    assert.equal(await router.read.nextNonce(), 2n);
    // Router constructor rejects zero addresses.
    await assert.rejects(viem.deployContract('BoundSpendRouter', [ZERO, initiator.account.address, recipient.account.address]));
    await assert.rejects(viem.deployContract('BoundSpendRouter', [guard.address, ZERO, recipient.account.address]));
    await assert.rejects(viem.deployContract('BoundSpendRouter', [guard.address, initiator.account.address, ZERO]));
  });

  // --- (4) uint64 range validation ---------------------------------------
  void it('expiry/period above uint64 max revert instead of truncating; uint64 max itself works', async function () {
    const { guard } = await setup();
    const a = await enc(guard, owner, 50n * USD), b = await enc(guard, owner, 120n * USD);
    await assert.rejects(guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, UINT64_MAX + 1n],
      { account: owner.account }));
    await assert.rejects(guard.write.setPolicyWithPeriod(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof,
        BigInt((await now()) + 30 * DAY), UINT64_MAX + 1n],
      { account: owner.account }));
    await assert.rejects(guard.write.queueSetPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, UINT64_MAX + 1n],
      { account: owner.account }));
    await assert.rejects(guard.write.grantAuditorScoped(
      [auditor.account.address, spender.account.address, UINT64_MAX + 1n, false], { account: owner.account }));
    // Boundary: exactly uint64 max is stored without truncation.
    await guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, UINT64_MAX],
      { account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.policyStateHandles([spender.account.address]))[0], owner), UINT64_MAX);
    assert.equal(await spend(guard, spender, 10n * USD), true);
  });

  // --- (5) Factory token whitelist ---------------------------------------
  void it('factory: immutable allowed token enforced; zero = legacy unrestricted', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const other: any = await viem.deployContract('MockERC7984');
    const factory: any = await viem.deployContract('BlindGuardFactory', [token.address]);
    assert.equal((await factory.read.allowedToken()).toLowerCase(), token.address.toLowerCase());
    await factory.write.createVaultWithGuardian([token.address, '0x0000000000000000000000000000000000000000'], { account: owner.account });
    await factory.write.createVaultWithGuardian([token.address, guardian.account.address], { account: owner.account });
    await assert.rejects(factory.write.createVaultWithGuardian([other.address, '0x0000000000000000000000000000000000000000'], { account: owner.account }));
    await assert.rejects(factory.write.createVaultWithGuardian([other.address, guardian.account.address], { account: owner.account }));
    await assert.rejects(factory.write.createVaultWithGuardian([ZERO, '0x0000000000000000000000000000000000000000'], { account: owner.account }));
    assert.equal((await factory.read.vaultsOfPage([owner.account.address, 0n, 10n])).length, 2);
    assert.equal((await factory.read.vaultsOfPage([owner.account.address, 1n, 1n])).length, 1);
    // Legacy unrestricted factory (local tests only) accepts any valid token.
    const legacy: any = await viem.deployContract('BlindGuardFactory', [ZERO]);
    await legacy.write.createVaultWithGuardian([other.address, '0x0000000000000000000000000000000000000000'], { account: owner.account });
    assert.equal((await legacy.read.vaultsOfPage([owner.account.address, 0n, 10n])).length, 1);
  });
});
