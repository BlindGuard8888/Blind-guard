import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';
import { decodeEventLog } from 'viem';

const USD = 1_000_000n;

void describe('BlindGuard access control, ACL denials, proofs, events', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, router2, auditor] = await viem.getWalletClients();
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
  async function chainNow() {
    const block = await publicClient.getBlock();
    return Number(block.timestamp);
  }
  async function setup() {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const a = await enc(guard, owner, 50n * USD);
    const b = await enc(guard, owner, 120n * USD);
    await guard.write.setPolicy(
      [router.account.address, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    );
    return { token, guard };
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    const hash = await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    const result = await fhevm.helpers.decryptBool({
      ebool: await guard.read.lastResult([who.account.address]),
      contractAddress: guard.address, userAddress: owner.account.address,
    });
    return { hash, result };
  }
  async function guardEvents(guard: any, hash: any) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const events: any[] = [];
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== guard.address.toLowerCase()) continue;
      try {
        events.push(decodeEventLog({ abi: guard.abi, data: log.data, topics: log.topics }));
      } catch { /* foreign log from same address: none expected */ }
    }
    return events;
  }

  // Every owner-only management entry point, attacked individually by a
  // non-owner. Each is a distinct external function with its own guard.
  const managementCalls: Array<[string, (guard: any) => Promise<any>]> = [
    ['setPolicy', async (guard) => {
      const a = await enc(guard, attacker, 1n);
      const b = await enc(guard, attacker, 1n);
      return guard.write.setPolicy(
        [attacker.account.address, a.externalEuint64, a.inputProof,
         b.externalEuint64, b.inputProof, BigInt((await chainNow()) + 86400)],
        { account: attacker.account },
      );
    }],
    ['freeze', (guard) => guard.write.freeze([router.account.address], { account: attacker.account })],
    ['unfreeze', (guard) => guard.write.unfreeze([router.account.address], { account: attacker.account })],
    ['revoke', (guard) => guard.write.revoke([router.account.address], { account: attacker.account })],
    ['freezeAll', (guard) => guard.write.freezeAll({ account: attacker.account })],
    ['unfreezeAll', (guard) => guard.write.unfreezeAll({ account: attacker.account })],
    ['withdraw', async (guard) => {
      const e = await enc(guard, attacker, 1n * USD);
      return guard.write.withdraw([e.externalEuint64, e.inputProof], { account: attacker.account });
    }],
    ['grantBalanceView', (guard) => guard.write.grantBalanceView({ account: attacker.account })],
    ['grantAuditor', async (guard) => guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: attacker.account },
    )],
    ['revokeAuditor', (guard) => guard.write.revokeAuditor([auditor.account.address], { account: attacker.account })],
  ];
  for (const [name, call] of managementCalls) {
    void it(`non-owner cannot call ${name}`, async function () {
      const { guard } = await setup();
      await assert.rejects(call(guard));
      // State untouched by the rejected call: policy still in place
      // (caps decrypt), neither freeze flag set (owner decrypts the
      // v11 encrypted freeze state), expiry still in the future.
      assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], owner), 50n * USD);
      assert.equal(
        await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), false,
      );
      assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], owner), false);
      assert.ok(
        (await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[0], owner))
          > BigInt(await chainNow()),
      );
    });
  }

  void it('refreshAuditorView for unknown auditor reverts even for owner', async function () {
    const { guard } = await setup();
    await assert.rejects(
      guard.write.refreshAuditorView([auditor.account.address], { account: owner.account }),
    );
  });

  void it('spender cannot decrypt period cap', async function () {
    const { guard } = await setup();
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], router));
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], owner), 120n * USD);
  });

  void it('spender cannot decrypt cumulative spent', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], router));
  });

  void it('spender cannot decrypt vault balance', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    await assert.rejects(dec64(guard, await guard.read.vaultBalance(), router));
    await assert.rejects(dec64(guard, await guard.read.vaultBalance(), attacker));
  });

  void it('v14: spender cannot decrypt lastResult; owner can, attacker cannot', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    const handle = await guard.read.lastResult([router.account.address]);
    await assert.rejects(fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: guard.address, userAddress: router.account.address,
    }));
    const own = await fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: guard.address, userAddress: owner.account.address,
    });
    assert.equal(own, true);
    await assert.rejects(fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: guard.address, userAddress: attacker.account.address,
    }));
  });

  void it('v14: spender cannot decrypt lastTransferred; owner can, attacker cannot', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    const handle = await guard.read.lastTransferred([router.account.address]);
    await assert.rejects(dec64(guard, handle, router));
    assert.equal(await dec64(guard, handle, owner), 40n * USD);
    await assert.rejects(dec64(guard, handle, attacker));
  });

  void it('auditor is not shared lastResult/lastTransferred (caps/spent/balance only)', async function () {
    const { guard } = await setup();
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    );
    await spend(guard, router, 40n * USD);
    await assert.rejects(fhevm.helpers.decryptBool({
      ebool: await guard.read.lastResult([router.account.address]),
      contractAddress: guard.address, userAddress: auditor.account.address,
    }));
    await assert.rejects(dec64(guard, await guard.read.lastTransferred([router.account.address]), auditor));
    // But the scoped disclosure itself works.
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 40n * USD);
  });

  void it('input proof bound to another user cannot be replayed by the spender', async function () {
    const { guard } = await setup();
    const e = await enc(guard, attacker, 10n * USD); // proof binds attacker
    await assert.rejects(
      guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account }),
    );
  });

  void it('input proof bound to another contract cannot be used on BlindGuard', async function () {
    const { token, guard } = await setup();
    const e = await enc(token, router, 10n * USD); // proof binds token contract
    await assert.rejects(
      guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account }),
    );
  });

  void it('cap input proof bound to non-owner cannot set policy even via owner call', async function () {
    const { guard } = await setup();
    const a = await enc(guard, attacker, 999n * USD);
    const b = await enc(guard, owner, 120n * USD);
    await assert.rejects(guard.write.setPolicy(
      [router2.account.address, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    ));
  });

  void it('pass and block emit identical Activity shape (no outcome leak)', async function () {
    const { guard } = await setup();
    const pass = await spend(guard, router, 40n * USD);
    const block = await spend(guard, router, 900n * USD);
    assert.equal(pass.result, true);
    assert.equal(block.result, false);
    const passEvents = await guardEvents(guard, pass.hash);
    const blockEvents = await guardEvents(guard, block.hash);
    assert.equal(passEvents.length, 1);
    assert.equal(blockEvents.length, 1);
    assert.equal(passEvents[0].eventName, 'Activity');
    assert.equal(blockEvents[0].eventName, 'Activity');
    // Same fields: timestamp only. No spender, amount, result or reason.
    assert.deepEqual(Object.keys(passEvents[0].args), ['timestamp']);
    assert.deepEqual(Object.keys(blockEvents[0].args), ['timestamp']);
    assert.ok(passEvents[0].args.timestamp > 0n);
    assert.ok(blockEvents[0].args.timestamp > 0n);
  });

  void it('management actions emit only generic Activity(timestamp)', async function () {
    const { guard } = await setup();
    const expiry = (await chainNow()) + 86400;
    const a = await enc(guard, owner, 5n * USD);
    const b = await enc(guard, owner, 5n * USD);
    const hashes = [
      await guard.write.setPolicy(
        [router2.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt(expiry)],
        { account: owner.account },
      ),
      await guard.write.freeze([router2.account.address], { account: owner.account }),
      await guard.write.unfreeze([router2.account.address], { account: owner.account }),
      await guard.write.freezeAll({ account: owner.account }),
      await guard.write.unfreezeAll({ account: owner.account }),
      await guard.write.revoke([router2.account.address], { account: owner.account }),
    ];
    const w = await enc(guard, owner, 1n * USD);
    hashes.push(await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account }));
    // Every action: exactly one guard event, Activity(timestamp) only --
    // no spender, expiry or action kind in the log.
    for (const hash of hashes) {
      const events = await guardEvents(guard, hash);
      assert.equal(events.length, 1);
      assert.equal(events[0].eventName, 'Activity');
      assert.deepEqual(Object.keys(events[0].args), ['timestamp']);
    }
    // The setPolicy expiry is not in any log; owner decrypts it instead.
    assert.equal(
      await dec64(guard, (await guard.read.policyStateHandles([router2.account.address]))[0], owner),
      BigInt(expiry),
    );
  });

  void it('auditor grant/revoke emit only generic Activity(timestamp) (no scope/expiry leak)', async function () {
    const { guard } = await setup();
    const expiry = (await chainNow()) + 86400;
    const h1 = await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt(expiry)],
      { account: owner.account },
    );
    const granted = await guardEvents(guard, h1);
    assert.equal(granted.length, 1);
    assert.equal(granted[0].eventName, 'Activity');
    assert.deepEqual(Object.keys(granted[0].args), ['timestamp']);
    const h2 = await guard.write.revokeAuditor([auditor.account.address], { account: owner.account });
    const revoked = await guardEvents(guard, h2);
    // Revoke also rotates handles, which emits its own Activity; every
    // guard log is still the same generic shape, none names the auditor.
    assert.ok(revoked.length >= 1);
    for (const event of revoked) {
      assert.equal(event.eventName, 'Activity');
      assert.deepEqual(Object.keys(event.args), ['timestamp']);
    }
  });
});
