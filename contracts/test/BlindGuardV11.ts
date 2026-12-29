import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';

const USD = 1_000_000n;

void describe('BlindGuard v11 metadata-minimized', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, auditor] = await viem.getWalletClients();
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
    const hash = await guard.write.setPolicy(
      [router.account.address, capTx.externalEuint64, capTx.inputProof,
       capPeriod.externalEuint64, capPeriod.inputProof, expiry],
      { account: owner.account },
    );
    return { token, guard, expiry, setPolicyHash: hash };
  }
  async function spend(guard: any, amount: bigint) {
    const e = await enc(guard, router, amount);
    const hash = await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const result = await decBool(guard, await guard.read.lastResult([router.account.address]), owner);
    return { hash, receipt, result };
  }
  function guardEventNames(guard: any, receipt: any) {
    // Decode only logs emitted by the vault itself.
    const names: string[] = [];
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== guard.address.toLowerCase()) continue;
      names.push(log.topics[0]);
    }
    return names;
  }

  void it('ABI has one generic Activity event and no relationship getters', async function () {
    const { guard } = await setup();
    const abi = guard.abi as any[];
    const events = abi.filter((x) => x.type === 'event');
    assert.equal(events.length, 1);
    assert.equal(events[0].name, 'Activity');
    assert.deepEqual(events[0].inputs.map((i: any) => i.type), ['uint256']);
    const fns = abi.filter((x) => x.type === 'function').map((x) => x.name);
    for (const n of ['policyMeta', 'auditorMeta', 'spenders', 'auditorList',
      'frozenAll', 'guardian', 'pendingOwner', 'boundPolicy', 'policyPeriod',
      'auditorIncludeBalance', 'spendersCount']) {
      assert.ok(!fns.includes(n), `${n} must be removed`);
    }
    for (const n of ['policyExpiry', 'policyFrozen', 'frozenAllHandle',
      'policyPeriodDuration', 'policyPeriodStart']) {
      assert.ok(fns.includes(n), `${n} handle view present`);
    }
  });

  void it('expiry/freeze are encrypted owner-decryptable state', async function () {
    const { guard, expiry } = await setup();
    assert.equal(await dec64(guard, await guard.read.policyExpiry([router.account.address]), owner), expiry);
    assert.equal(await decBool(guard, await guard.read.policyFrozen([router.account.address]), owner), false);
    assert.equal(await decBool(guard, await guard.read.frozenAllHandle(), owner), false);
    await guard.write.freeze([router.account.address], { account: owner.account });
    assert.equal(await decBool(guard, await guard.read.policyFrozen([router.account.address]), owner), true);
  });

  void it('pass, cap-block and frozen-block share identical Activity log shape; frozen settles 0', async function () {
    const { token, guard } = await setup();
    const pass = await spend(guard, 40n * USD);
    assert.equal(pass.result, true);
    const blocked = await spend(guard, 900n * USD);
    assert.equal(blocked.result, false);
    await guard.write.freeze([router.account.address], { account: owner.account });
    const frozen = await spend(guard, 10n * USD); // no revert in v11
    assert.equal(frozen.result, false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    assert.equal(
      await dec64(token, await token.read.confidentialBalanceOf([router.account.address]), router),
      40n * USD);
    const shapes = [pass, blocked, frozen].map((x) => guardEventNames(guard, x.receipt));
    assert.deepEqual(shapes[0], shapes[1]);
    assert.deepEqual(shapes[1], shapes[2]);
    assert.equal(shapes[0].length, 1);
  });

  void it('expired policy settles 0 with generic event instead of PolicyExpired revert', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [
      token.address, '0x0000000000000000000000000000000000000000',
      '0x0000000000000000000000000000000000000000', false,
    ]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const capTx = await enc(guard, owner, 50n * USD);
    const capPeriod = await enc(guard, owner, 120n * USD);
    const now = Number((await publicClient.getBlock()).timestamp);
    await guard.write.setPolicy(
      [router.account.address, capTx.externalEuint64, capTx.inputProof,
       capPeriod.externalEuint64, capPeriod.inputProof, BigInt(now + 60)],
      { account: owner.account },
    );
    await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    const attempt = await spend(guard, 10n * USD);
    assert.equal(attempt.result, false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
  });

  void it('auditor grant/revoke emit only Activity; factory has no address event', async function () {
    const { token, guard } = await setup();
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 86400);
    const hash = await guard.write.grantAuditorScoped(
      [auditor.account.address, router.account.address, expiry, false], { account: owner.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(guardEventNames(guard, receipt).length, 1);
    const factory: any = await viem.deployContract('BlindGuardFactory', [token.address]);
    const fEvents = (factory.abi as any[]).filter((x) => x.type === 'event');
    assert.equal(fEvents.length, 1);
    assert.equal(fEvents[0].name, 'Activity');
    const fFns = (factory.abi as any[]).filter((x) => x.type === 'function').map((x) => x.name);
    for (const n of ['allVaults', 'allVaultsPage', 'vaultCount', 'totalVaults', 'vaultsOf']) {
      assert.ok(!fFns.includes(n), `${n} removed`);
    }
    assert.ok(fFns.includes('vaultsOfPage'));
    void token;
  });
});
