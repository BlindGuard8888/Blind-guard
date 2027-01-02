import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';
import { decodeEventLog } from 'viem';

// BlindGuard v7 features under v11 semantics: BlindGuardFactory (generic
// Activity event only, vaultsOfPage only), encrypted global cap, time-based
// period reset re-anchoring to the triggering spend, two-step ownership
// transfer (no pendingOwner getter), freeze-only guardian (no guardian
// getter), frozen/expired spends settle 0 with lastResult=false.
const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';
const DAY = 86400;

void describe('BlindGuard v7 features, v11 semantics (factory / global cap / period / ownership / guardian)', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, router2, newOwner, guardian, auditor, user2, guardian2] =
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
  async function decBool(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  // v11: removed getters/events must be absent from the ABI entirely.
  function assertAbiAbsent(contract: any, names: string[]) {
    for (const n of names) {
      assert.equal(contract.abi.some((e: any) => e.name === n), false, `${n} must not exist in v11 ABI`);
    }
  }
  async function chainNow() {
    const block = await publicClient.getBlock();
    return Number(block.timestamp);
  }
  async function advance(seconds: number) {
    await publicClient.request({ method: 'evm_increaseTime', params: [seconds] });
    await publicClient.request({ method: 'evm_mine', params: [] });
  }
  async function setPolicy(guard: any, spender: any, capTx = 50n * USD, capPeriod = 120n * USD, ttl = DAY, who: any = owner) {
    const a = await enc(guard, who, capTx);
    const b = await enc(guard, who, capPeriod);
    return guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt((await chainNow()) + ttl)],
      { account: who.account },
    );
  }
  async function setPolicyWithPeriod(guard: any, spender: any, periodDuration: number, capTx = 50n * USD, capPeriod = 60n * USD, ttl = 30 * DAY) {
    const a = await enc(guard, owner, capTx);
    const b = await enc(guard, owner, capPeriod);
    return guard.write.setPolicyWithPeriod(
      [spender.account.address, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt((await chainNow()) + ttl), BigInt(periodDuration)],
      { account: owner.account },
    );
  }
  async function setup(withPolicy = true) {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, ZERO, ZERO, false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    if (withPolicy) await setPolicy(guard, router);
    return { token, guard };
  }
  async function spend(guard: any, who: any, amount: bigint, reader: any = owner) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return fhevm.helpers.decryptBool({
      ebool: await guard.read.lastResult([who.account.address]),
      contractAddress: guard.address, userAddress: reader.account.address,
    });
  }
  async function bal(token: any, who: any) {
    return dec64(token, await token.read.confidentialBalanceOf([who.account.address]), who);
  }
  async function setGlobalCap(guard: any, cap: bigint, who: any = owner) {
    const e = await enc(guard, who, cap);
    return guard.write.setGlobalCap([e.externalEuint64, e.inputProof], { account: who.account });
  }
  const eqAddr = (a: string, b: string) => assert.equal(a.toLowerCase(), b.toLowerCase());

  // --- Factory -----------------------------------------------------------

  void it('factory v11: createVault emits only generic Activity, vault owned by user, vaultsOfPage per-user registry, no VaultCreated/all-vault getters', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const factory: any = await viem.deployContract('BlindGuardFactory', [token.address]);

    assertAbiAbsent(factory, ['VaultCreated', 'vaultsOf', 'allVaults', 'allVaultsPage', 'vaultCount', 'totalVaults']);
    const hash = await factory.write.createVaultWithGuardian([token.address, '0x0000000000000000000000000000000000000000'], { account: owner.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    // v11: the factory's only log is one generic Activity(timestamp) —
    // no vault/user/token in the event.
    const factoryLogs = receipt.logs.filter(
      (l: any) => l.address.toLowerCase() === factory.address.toLowerCase(),
    );
    assert.equal(factoryLogs.length, 1);
    const activity: any = decodeEventLog({ abi: factory.abi, data: factoryLogs[0].data, topics: factoryLogs[0].topics });
    assert.equal(activity.eventName, 'Activity');
    const receiptBlock = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    assert.equal(activity.args.timestamp, receiptBlock.timestamp);

    const mine = await factory.read.vaultsOfPage([owner.account.address, 0n, 10n]);
    assert.equal(mine.length, 1);

    const guard: any = await viem.getContractAt('BlindGuard', mine[0]);
    eqAddr(await guard.read.owner(), owner.account.address); // not the factory
    eqAddr(await guard.read.token(), token.address);

    // Second vault for same user + one for another user; stranger empty.
    await factory.write.createVaultWithGuardian([token.address, '0x0000000000000000000000000000000000000000'], { account: owner.account });
    await factory.write.createVaultWithGuardian([token.address, '0x0000000000000000000000000000000000000000'], { account: user2.account });
    assert.equal((await factory.read.vaultsOfPage([owner.account.address, 0n, 10n])).length, 2);
    const theirs = await factory.read.vaultsOfPage([user2.account.address, 0n, 10n]);
    assert.equal(theirs.length, 1);
    assert.notEqual(theirs[0].toLowerCase(), mine[0].toLowerCase());
    const guard2: any = await viem.getContractAt('BlindGuard', theirs[0]);
    eqAddr(await guard2.read.owner(), user2.account.address);
    assert.equal((await factory.read.vaultsOfPage([attacker.account.address, 0n, 10n])).length, 0);
    // No totalVaults() in v11: total is the sum of per-user pages.
    assert.equal(
      (await factory.read.vaultsOfPage([owner.account.address, 0n, 10n])).length + theirs.length,
      3,
    );
  });

  void it('factory: vault is fully functional; invalid token reverts and registers nothing', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const factory: any = await viem.deployContract('BlindGuardFactory', [token.address]);
    await factory.write.createVaultWithGuardian([token.address, '0x0000000000000000000000000000000000000000'], { account: owner.account });
    const [vaultAddr] = await factory.read.vaultsOfPage([owner.account.address, 0n, 10n]);
    const guard: any = await viem.getContractAt('BlindGuard', vaultAddr);

    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    await assert.rejects(setPolicy(guard, router)); // v8: factory vault needs global cap first
    await setGlobalCap(guard, 200n * USD);
    await setPolicy(guard, router);
    assert.equal(await spend(guard, router, 40n * USD), true);
    assert.equal(await bal(token, router), 40n * USD);
    // Non-owner (incl. anyone but the creating user) cannot manage it.
    await assert.rejects(setPolicy(guard, router2, 5n * USD, 5n * USD, DAY, attacker));

    await assert.rejects(factory.write.createVaultWithGuardian([ZERO, '0x0000000000000000000000000000000000000000'], { account: owner.account }));
    await assert.rejects(factory.write.createVaultWithGuardian([attacker.account.address, '0x0000000000000000000000000000000000000000'], { account: owner.account }));
    // Failed creations register nothing (v11: per-user page is the registry).
    assert.equal((await factory.read.vaultsOfPage([owner.account.address, 0n, 10n])).length, 1);
  });

  void it('constructor: explicit owner_ wins over deployer; zero owner_ means deployer; token as owner reverts', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, newOwner.account.address, ZERO, false]);
    eqAddr(await guard.read.owner(), newOwner.account.address);
    await assert.rejects(setPolicy(guard, router)); // deployer is not owner
    await setPolicy(guard, router, 50n * USD, 120n * USD, DAY, newOwner);

    const guard2: any = await viem.deployContract('BlindGuard', [token.address, ZERO, ZERO, false]);
    eqAddr(await guard2.read.owner(), owner.account.address);
    await assert.rejects(viem.deployContract('BlindGuard', [token.address, token.address, ZERO, false]));
  });

  // --- Global cap --------------------------------------------------------

  void it('global cap unset: no global limit, globalSpent still accumulates across spenders', async function () {
    const { guard } = await setup();
    await setPolicy(guard, router2);
    assert.equal(await guard.read.globalCapSet(), false);
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], owner), 0n);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router2, 50n * USD), true);
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], owner), 100n * USD);
  });

  void it('global cap blocks across spenders; owner decrypts; auditor cannot decrypt global handles', async function () {
    const { token, guard } = await setup();
    await setPolicy(guard, router2);
    await setGlobalCap(guard, 70n * USD);
    assert.equal(await guard.read.globalCapSet(), true);
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[0], owner), 70n * USD);

    assert.equal(await spend(guard, router, 50n * USD), true);
    // router2 is within its own caps but 50 + 30 exceeds the global 70.
    assert.equal(await spend(guard, router2, 30n * USD), false);
    assert.equal(await bal(token, router2), 0n);
    assert.equal(await spend(guard, router2, 20n * USD), true); // exactly at global cap
    assert.equal(await spend(guard, router, 1n * USD), false); // global exhausted
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], owner), 70n * USD);

    // Auditor scoped to router still gets no global handles.
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + DAY)],
      { account: owner.account },
    );
    await assert.rejects(dec64(guard, (await guard.read.globalHandles())[0], auditor));
    await assert.rejects(dec64(guard, (await guard.read.globalHandles())[1], auditor));

    // Only owner manages the global cap; empty proof rejected.
    await assert.rejects(setGlobalCap(guard, 999n * USD, attacker));
    await assert.rejects(guard.write.resetGlobalSpent({ account: attacker.account }));
    const e = await enc(guard, owner, 1n * USD);
    await assert.rejects(guard.write.setGlobalCap([e.externalEuint64, '0x'], { account: owner.account }));
  });

  void it('setGlobalCap does not reset spent; lowering below spent fails closed; resetGlobalSpent re-arms; withdraw not counted', async function () {
    const { guard } = await setup();
    await setGlobalCap(guard, 70n * USD);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 20n * USD), true);
    assert.equal(await spend(guard, router, 1n * USD), false);

    // Raising extends the same cumulative budget: only 30 of headroom.
    await setGlobalCap(guard, 100n * USD);
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], owner), 70n * USD);
    assert.equal(await spend(guard, router, 30n * USD), true);
    assert.equal(await spend(guard, router, 1n * USD), false);

    // Lowering below spent blocks positive spends until reset.
    await setGlobalCap(guard, 50n * USD);
    assert.equal(await spend(guard, router, 1n * USD), false);
    await guard.write.resetGlobalSpent({ account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], owner), 0n);
    // Per-spender spent was reset only by re-policy; give router a fresh
    // policy so the global check is the binding one.
    await setPolicy(guard, router);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], owner), 50n * USD);

    // Owner withdraw bypasses policy and does not count as global spent.
    const w = await enc(guard, owner, 10n * USD);
    await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], owner), 50n * USD);
  });

  // --- Period reset --------------------------------------------------------

  void it('period reset v11: spent resets after duration, window re-anchors to triggering spend, expiry/period handles owner-decrypt only', async function () {
    const { guard } = await setup(false);
    assertAbiAbsent(guard, ['policyPeriod', 'policyMeta', 'frozenAll', 'guardian', 'pendingOwner']);
    await setPolicyWithPeriod(guard, router, 3600);
    const duration = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[4], owner);
    const start0 = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner);
    assert.equal(duration, 3600n);
    assert.ok(start0 > 0n);
    const expiry = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[0], owner);
    assert.ok(expiry > start0 && expiry - start0 <= BigInt(30 * DAY) && expiry - start0 > BigInt(30 * DAY - 60));
    assert.equal(await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), false);
    // Encrypted policy-state handles are owner-decrypt only.
    await assert.rejects(dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[0], attacker));
    await assert.rejects(dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], attacker));

    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 20n * USD), false); // 50 + 20 > capPeriod 60
    await advance(1800); // mid-period: still blocked
    assert.equal(await spend(guard, router, 20n * USD), false);

    await advance(1900); // now past start0 + 3600
    assert.equal(await spend(guard, router, 50n * USD), true); // reset, then spend
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 50n * USD);
    const start1 = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner);
    // v11: window re-anchors to the triggering spend, not start0 + 3600.
    assert.equal(start1, BigInt(await chainNow()));
    assert.ok(start1 > start0 + 3600n);
  });

  void it('period reset v11: multiple elapsed periods re-anchor to trigger, frozen spend settles 0/false and consumes reset, legacy policy never auto-resets', async function () {
    const { token, guard } = await setup(false);
    await setPolicyWithPeriod(guard, router, 3600);
    assert.equal(await spend(guard, router, 50n * USD), true);
    const start0 = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner);

    await advance(3 * 3600 + 100); // >3 periods idle
    assert.equal(await spend(guard, router, 50n * USD), true);
    const start1 = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner);
    // v11: re-anchored to this triggering spend, not whole-period multiples.
    assert.equal(start1, BigInt(await chainNow()));
    assert.ok(start1 > start0 + 3n * 3600n);

    // Frozen (v11): spend does NOT revert — it settles exactly 0 with
    // lastResult=false, and the lazy period reset still triggers and
    // re-anchors to this frozen attempt.
    await guard.write.freeze([router.account.address], { account: owner.account });
    assert.equal(await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), true);
    await advance(3700);
    assert.equal(await spend(guard, router, 50n * USD), false);
    assert.equal(await bal(token, router), 100n * USD); // nothing moved
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n); // reset consumed
    assert.equal(
      await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner),
      BigInt(await chainNow()),
    );
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), false);
    assert.equal(await spend(guard, router, 50n * USD), true);

    // Legacy setPolicy (duration 0): no auto-reset however long passes.
    const { guard: legacy } = await setup(false);
    await setPolicy(legacy, router, 50n * USD, 60n * USD, 30 * DAY);
    const legacyDuration = await dec64(legacy, (await legacy.read.policyStateHandles([router.account.address]))[4], owner);
    assert.equal(legacyDuration, 0n);
    assert.equal(await spend(legacy, router, 50n * USD), true);
    await advance(2 * DAY);
    assert.equal(await spend(legacy, router, 20n * USD), false);
    assert.equal(await dec64(legacy, (await legacy.read.policyCapHandles([router.account.address]))[2], owner), 50n * USD);

    // Zero duration via the period entry point and non-owner both revert.
    await assert.rejects(setPolicyWithPeriod(legacy, router2, 0));
    const a = await enc(legacy, attacker, 1n * USD);
    const b = await enc(legacy, attacker, 1n * USD);
    await assert.rejects(legacy.write.setPolicyWithPeriod(
      [router2.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof,
       BigInt((await chainNow()) + DAY), 3600n],
      { account: attacker.account },
    ));
  });

  // --- Ownership -----------------------------------------------------------

  void it('ownership v11: two-step transfer without pendingOwner getter, pending has no powers, validation, overwrite nomination', async function () {
    const { token, guard } = await setup();
    await assert.rejects(guard.write.transferOwnership([newOwner.account.address], { account: attacker.account }));
    await assert.rejects(guard.write.transferOwnership([ZERO], { account: owner.account }));
    await assert.rejects(guard.write.transferOwnership([owner.account.address], { account: owner.account }));
    await assert.rejects(guard.write.transferOwnership([token.address], { account: owner.account }));
    await assert.rejects(guard.write.transferOwnership([guard.address], { account: owner.account }));
    await assert.rejects(guard.write.acceptOwnership({ account: newOwner.account })); // nothing pending

    assertAbiAbsent(guard, ['pendingOwner']);
    await guard.write.transferOwnership([newOwner.account.address], { account: owner.account });
    // No pendingOwner getter in v11: nomination is proven behaviourally
    // below (pending has no powers, only the nominee can accept).
    eqAddr(await guard.read.owner(), owner.account.address);
    // Pending owner has no powers before accepting.
    const w = await enc(guard, newOwner, 1n * USD);
    await assert.rejects(guard.write.withdraw([w.externalEuint64, w.inputProof], { account: newOwner.account }));
    await assert.rejects(setPolicy(guard, router2, 5n * USD, 5n * USD, DAY, newOwner));
    await assert.rejects(guard.write.acceptOwnership({ account: attacker.account }));

    // Overwrite nomination: first nominee can no longer accept.
    await guard.write.transferOwnership([user2.account.address], { account: owner.account });
    await assert.rejects(guard.write.acceptOwnership({ account: newOwner.account }));
    await guard.write.acceptOwnership({ account: user2.account });
    eqAddr(await guard.read.owner(), user2.account.address);
    // Pending nomination cleared: nobody can accept a second time.
    await assert.rejects(guard.write.acceptOwnership({ account: user2.account }));
    await assert.rejects(guard.write.acceptOwnership({ account: newOwner.account }));

    // Old owner has no powers; new owner does.
    await assert.rejects(setPolicy(guard, router2));
    await assert.rejects(guard.write.freezeAll({ account: owner.account }));
    await setPolicy(guard, router2, 5n * USD, 5n * USD, DAY, user2);
  });

  void it('ownership accept: new owner decrypts caps/spent/balance/global; guardian+auditors cleared; old owner cut off from new handles', async function () {
    const { guard } = await setup();
    await setGlobalCap(guard, 500n * USD);
    assert.equal(await spend(guard, router, 40n * USD), true);
    await guard.write.setGuardian([guardian.account.address], { account: owner.account });
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + DAY)],
      { account: owner.account },
    );

    await guard.write.transferOwnership([newOwner.account.address], { account: owner.account });
    await guard.write.acceptOwnership({ account: newOwner.account });

    await guard.write.refreshOwnershipHandles([0n, 10n], { account: newOwner.account }); // v8 paginated
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], newOwner), 50n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], newOwner), 120n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], newOwner), 40n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), newOwner), 960n * USD);
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[0], newOwner), 500n * USD);
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], newOwner), 40n * USD);

    // Old owner's guardian/auditor appointments cleared (v11: no
    // guardian/auditorMeta getters — proven by lost powers).
    assertAbiAbsent(guard, ['guardian', 'auditorMeta', 'auditorList', 'spenders']);
    await assert.rejects(guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account }));
    await assert.rejects(guard.write.freezeAll({ account: guardian.account }));
    // New owner decrypts the v11 encrypted policy-state handles too.
    assert.ok((await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[0], newOwner)) > 0n);
    assert.equal(await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], newOwner), false);
    assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], newOwner), false);
    assert.equal(await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[4], newOwner), 0n);
    assert.ok((await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[5], newOwner)) > 0n);

    // New spend creates new handles: new owner decrypts, old owner and
    // ex-auditor do not (old handles remain theirs — documented ACL limit).
    assert.equal(await spend(guard, router, 10n * USD, newOwner), true);
    const newSpent = (await guard.read.policyCapHandles([router.account.address]))[2];
    assert.equal(await dec64(guard, newSpent, newOwner), 50n * USD);
    await assert.rejects(dec64(guard, newSpent, owner));
    await assert.rejects(dec64(guard, newSpent, auditor));
    assert.equal(await dec64(guard, (await guard.read.globalHandles())[1], newOwner), 50n * USD);
  });

  // --- Guardian --------------------------------------------------------------

  void it('guardian v11: freeze/freezeAll only (no guardian getter), frozen spend settles 0/false — cannot unfreeze, withdraw, set policy/cap, or manage roles', async function () {
    const { token, guard } = await setup();
    assertAbiAbsent(guard, ['guardian', 'frozenAll']);
    await guard.write.setGuardian([guardian.account.address], { account: owner.account });

    await guard.write.freeze([router.account.address], { account: guardian.account });
    assert.equal(await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), true);
    // v11: frozen spend settles exactly 0, lastResult=false, no revert.
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(await bal(token, router), 0n);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);

    // Everything beyond freeze is owner-only for the guardian.
    await assert.rejects(guard.write.unfreeze([router.account.address], { account: guardian.account }));
    await assert.rejects(guard.write.unfreezeAll({ account: guardian.account }));
    const w = await enc(guard, guardian, 1n * USD);
    await assert.rejects(guard.write.withdraw([w.externalEuint64, w.inputProof], { account: guardian.account }));
    await assert.rejects(setPolicy(guard, router2, 5n * USD, 5n * USD, DAY, guardian));
    await assert.rejects(setGlobalCap(guard, 5n * USD, guardian));
    await assert.rejects(guard.write.resetGlobalSpent({ account: guardian.account }));
    await assert.rejects(guard.write.revoke([router.account.address], { account: guardian.account }));
    await assert.rejects(guard.write.setGuardian([attacker.account.address], { account: guardian.account }));
    await assert.rejects(guard.write.transferOwnership([attacker.account.address], { account: guardian.account }));
    await assert.rejects(guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + DAY)],
      { account: guardian.account },
    ));

    // Owner unfreezes; guardian freezeAll blocks again; stranger cannot freeze.
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await spend(guard, router, 10n * USD), true);
    await guard.write.freezeAll({ account: guardian.account });
    assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], owner), true);
    assert.equal(await spend(guard, router, 1n * USD), false); // settles 0, no revert
    assert.equal(await bal(token, router), 10n * USD); // only the earlier legit spend
    await guard.write.unfreezeAll({ account: owner.account });
    assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], owner), false);
    await assert.rejects(guard.write.freeze([router.account.address], { account: attacker.account }));
    await assert.rejects(guard.write.freezeAll({ account: attacker.account }));

    // Expired (v11): same constant shape — settles 0, lastResult=false,
    // no PolicyExpired revert.
    await setPolicy(guard, router2, 50n * USD, 120n * USD, 10);
    await advance(20);
    assert.ok((await dec64(guard, (await guard.read.policyStateHandles([router2.account.address]))[0], owner)) <= BigInt(await chainNow()));
    assert.equal(await spend(guard, router2, 1n * USD), false);
    assert.equal(await bal(token, router2), 0n);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router2.account.address]), owner), 0n);
  });

  void it('guardian: role separation, replacement and removal', async function () {
    const { token, guard } = await setup();
    await assert.rejects(guard.write.setGuardian([owner.account.address], { account: owner.account }));
    await assert.rejects(guard.write.setGuardian([token.address], { account: owner.account }));
    await assert.rejects(guard.write.setGuardian([guard.address], { account: owner.account }));
    await assert.rejects(guard.write.setGuardian([router.account.address], { account: owner.account })); // active spender
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + DAY)],
      { account: owner.account },
    );
    await assert.rejects(guard.write.setGuardian([auditor.account.address], { account: owner.account })); // active auditor
    await assert.rejects(guard.write.setGuardian([guardian.account.address], { account: attacker.account }));

    await guard.write.setGuardian([guardian.account.address], { account: owner.account });
    // Guardian cannot later become spender or auditor.
    await assert.rejects(setPolicy(guard, guardian, 5n * USD, 5n * USD));
    await assert.rejects(guard.write.grantAuditor(
      [guardian.account.address, router.account.address, BigInt((await chainNow()) + DAY)],
      { account: owner.account },
    ));

    // Replacement: old guardian loses freeze power immediately.
    await guard.write.setGuardian([guardian2.account.address], { account: owner.account });
    await assert.rejects(guard.write.freezeAll({ account: guardian.account }));
    await guard.write.freezeAll({ account: guardian2.account });
    await guard.write.unfreezeAll({ account: owner.account });

    // Removal via zero address (no guardian getter in v11: lost freeze
    // power is the proof).
    await guard.write.setGuardian([ZERO], { account: owner.account });
    await assert.rejects(guard.write.freezeAll({ account: guardian2.account }));
  });
});
