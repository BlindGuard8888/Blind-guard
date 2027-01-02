import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeAbiParameters, encodeFunctionData, keccak256, toBytes } from 'viem';
const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const DAY = 86400;
void describe('BlindGuard v9 hardening, v11 semantics', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, recipient, guardian, auditor, co1, co2] = await viem.getWalletClients();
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
  async function setup() {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, ZERO, guardian.account.address, true]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const g = await enc(guard, owner, 200n * USD);
    await guard.write.setGlobalCap([g.externalEuint64, g.inputProof], { account: owner.account });
    return { token, guard };
  }
  async function policy(guard: any, spender: any, capTx = 50n * USD, capPeriod = 120n * USD) {
    const a = await enc(guard, owner, capTx), b = await enc(guard, owner, capPeriod);
    await guard.write.setPolicy([spender, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt((await now()) + 7 * DAY)], { account: owner.account });
  }
  async function decBool(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptBool({ ebool: handle, contractAddress: contract.address, userAddress: user.account.address });
  }
  // v11: every log from the given app contracts must be the single
  // generic Activity(uint256) event — nothing else.
  const ACTIVITY_TOPIC = keccak256(toBytes('Activity(uint256)'));
  async function assertOnlyActivity(hash: any, addresses: string[]) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const wanted = addresses.map((a) => a.toLowerCase());
    const logs = receipt.logs.filter((l: any) => wanted.includes(l.address.toLowerCase()));
    assert.ok(logs.length > 0, 'expected at least one Activity log');
    for (const l of logs) assert.equal(l.topics[0], ACTIVITY_TOPIC);
    return logs.length;
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return fhevm.helpers.decryptBool({ ebool: await guard.read.lastResult([who.account.address]), contractAddress: guard.address, userAddress: owner.account.address });
  }

  void it('timelock: cap change/reset/updateCaps queue, early execute reverts, after delay applies, freeze stays instant', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    await assert.rejects(guard.write.enableTimelock([60n], { account: owner.account }));
    await guard.write.enableTimelock([3600n], { account: owner.account });
    await assert.rejects(guard.write.enableTimelock([3600n], { account: owner.account })); // cannot shorten/repeat
    const g = await enc(guard, owner, 500n * USD);
    await assert.rejects(guard.write.setGlobalCap([g.externalEuint64, g.inputProof], { account: owner.account }));
    await assert.rejects(guard.write.resetGlobalSpent({ account: owner.account }));
    const a = await enc(guard, owner, 60n * USD), b = await enc(guard, owner, 150n * USD);
    await assert.rejects(guard.write.updateCaps([router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof], { account: owner.account }));
    // queue all three
    await guard.write.queueGlobalCap([g.externalEuint64, g.inputProof], { account: owner.account });
    await guard.write.queueResetGlobalSpent({ account: owner.account });
    await guard.write.queueUpdateCaps([router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof], { account: owner.account });
    await assert.rejects(guard.write.executeQueuedGlobalCap({ account: owner.account }));
    await assert.rejects(guard.write.executeQueuedReset({ account: owner.account }));
    await assert.rejects(guard.write.executeQueuedUpdateCaps([router.account.address], { account: owner.account }));
    // panic freeze is NOT timelocked; unfreeze IS (fix pass, kind 3)
    await guard.write.freeze([router.account.address], { account: guardian.account });
    await assert.rejects(guard.write.unfreeze([router.account.address], { account: owner.account }));
    const unfreezeHash = keccak256(encodeAbiParameters(
      [{ type: 'uint8' }, { type: 'address' }, { type: 'address' }, { type: 'address' }, { type: 'uint256' }, { type: 'bool' }],
      [3, router.account.address, ZERO, ZERO, 0n, false]));
    await guard.write.queueSensitiveAction([unfreezeHash], { account: owner.account });
    await advance(3601);
    await guard.write.executeQueuedSensitiveAction(
      [3, router.account.address, ZERO, ZERO, 0n, false], { account: owner.account });
    await guard.write.executeQueuedGlobalCap({ account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[0], owner), 500n * USD);
    await guard.write.executeQueuedReset({ account: owner.account });
    await guard.write.executeQueuedUpdateCaps([router.account.address], { account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], owner), 150n * USD);
    await assert.rejects(guard.write.executeQueuedGlobalCap({ account: owner.account })); // consumed
  });

  void it('timelock cancel clears queued actions', async function () {
    const { guard } = await setup();
    await guard.write.enableTimelock([3600n], { account: owner.account });
    const g = await enc(guard, owner, 500n * USD);
    await guard.write.queueGlobalCap([g.externalEuint64, g.inputProof], { account: owner.account });
    await guard.write.cancelQueuedActions([ZERO], { account: owner.account });
    await advance(3601);
    await assert.rejects(guard.write.executeQueuedGlobalCap({ account: owner.account }));
  });

  void it('probe cooldown rate-limits attempts incl. blocked probes', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    await assert.rejects(guard.write.setProbeCooldown([BigInt(8 * 86400)], { account: owner.account }));
    await guard.write.setProbeCooldown([600n], { account: owner.account });
    assert.equal(await spend(guard, router, 900n * USD), false); // blocked probe starts clock
    const e = await enc(guard, router, 10n * USD);
    await assert.rejects(guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account }));
    await advance(601);
    assert.equal(await spend(guard, router, 10n * USD), true);
  });

  void it('revokeAuditorAndRotate: revoked auditor cannot read new caps/spent, owner can, old snapshot remains', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    await guard.write.grantAuditorScoped([auditor.account.address, router.account.address, BigInt((await now()) + DAY), false], { account: owner.account });
    const oldCap = (await guard.read.policyCapHandles([router.account.address]))[1];
    assert.equal(await dec64(guard, oldCap, auditor), 120n * USD);
    await guard.write.revokeAuditorAndRotate([auditor.account.address], { account: owner.account });
    const newCap = (await guard.read.policyCapHandles([router.account.address]))[1];
    assert.notEqual(newCap, oldCap);
    await assert.rejects(dec64(guard, newCap, auditor));
    assert.equal(await dec64(guard, newCap, owner), 120n * USD);
    assert.equal(await dec64(guard, oldCap, auditor), 120n * USD); // snapshot, documented
    assert.equal(await spend(guard, router, 40n * USD), true); // policy still works
  });

  void it('multisig owner v11: 2-of-3 accepts ownership and freezes (generic Activity only), 1 confirmation cannot execute, frozen spend settles 0/false', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    const ms: any = await viem.deployContract('OwnerMultisig', [[owner.account.address, co1.account.address, co2.account.address], 2n]);
    await guard.write.transferOwnership([ms.address], { account: owner.account });
    const acceptData = encodeFunctionData({ abi: guard.abi, functionName: 'acceptOwnership', args: [] });
    const submitHash = await ms.write.submit([guard.address, 0n, acceptData], { account: owner.account });
    await assertOnlyActivity(submitHash, [ms.address]);
    await assert.rejects(ms.write.execute([0n], { account: owner.account })); // 1/2
    const confirmHash = await ms.write.confirm([0n], { account: co1.account });
    await assertOnlyActivity(confirmHash, [ms.address]);
    const executeHash = await ms.write.execute([0n], { account: co1.account });
    await assertOnlyActivity(executeHash, [ms.address, guard.address]);
    assert.equal((await guard.read.owner()).toLowerCase(), ms.address.toLowerCase());
    // old owner EOA has no power now
    await assert.rejects(guard.write.freeze([router.account.address], { account: owner.account }));
    const freezeData = encodeFunctionData({ abi: guard.abi, functionName: 'freeze', args: [router.account.address] });
    await ms.write.submit([guard.address, 0n, freezeData], { account: co1.account });
    await ms.write.confirm([1n], { account: co2.account });
    const freezeHash = await ms.write.execute([1n], { account: co2.account });
    await assertOnlyActivity(freezeHash, [ms.address, guard.address]);
    // No policyMeta in v11, and policyFrozen is decryptable by the owner
    // (now the multisig contract, not the EOA): freeze is proven by the
    // frozen spend settling exactly 0 with lastResult=false (v14:
    // owner-only decrypt, here the multisig), not by a revert.
    assert.equal(guard.abi.some((e: any) => e.name === 'policyMeta'), false);
    const e = await enc(guard, router, 10n * USD);
    const spendHash = await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account });
    await assertOnlyActivity(spendHash, [guard.address]);
    // v14: result/amount are owner-only (the multisig contract), so
    // neither spender nor old owner EOA can decrypt them. Prove the
    // frozen spend settled zero via an auditor grant executed by the
    // multisig: spent stays 0.
    await assert.rejects(decBool(guard, await guard.read.lastResult([router.account.address]), router));
    await assert.rejects(dec64(guard, await guard.read.lastTransferred([router.account.address]), owner));
    const grantData = encodeFunctionData({
      abi: guard.abi, functionName: 'grantAuditor',
      args: [auditor.account.address, router.account.address, BigInt((await now()) + 7 * DAY)],
    });
    await ms.write.submit([guard.address, 0n, grantData], { account: owner.account });
    await ms.write.confirm([2n], { account: co1.account });
    await ms.write.execute([2n], { account: co1.account });
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 0n);
    await assert.rejects(ms.write.submit([guard.address, 0n, freezeData], { account: attacker.account }));
  });

  void it('scoped sharing: out-of-scope auditor without balance gets no caps of other spender', async function () {
    const { guard } = await setup();
    await policy(guard, router.account.address);
    await policy(guard, recipient.account.address);
    await guard.write.grantAuditorScoped([auditor.account.address, recipient.account.address, BigInt((await now()) + DAY), false], { account: owner.account });
    // re-policy router (new handles) must not share router caps with recipient-scoped auditor
    await policy(guard, router.account.address, 55n * USD, 130n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], auditor));
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([recipient.account.address]))[1], auditor), 120n * USD);
  });
});
