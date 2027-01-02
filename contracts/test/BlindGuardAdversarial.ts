import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';
import { decodeEventLog } from 'viem';

const USD = 1_000_000n;

// Phase-5 adversarial audit regression suite. Each test encodes an attack
// attempted against BlindGuard; several failed against v3 and drove fixes.
void describe('BlindGuard adversarial audit (phase 5)', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, router2, auditor] = await viem.getWalletClients();
  const publicClient: any = await viem.getPublicClient();

  async function enc(contract: any, user: any, value: bigint) {
    return fhevm.helpers.encryptUint64({
      value, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function encFor(contractAddr: string, userAddr: string, value: bigint) {
    return fhevm.helpers.encryptUint64({
      value, contractAddress: contractAddr, userAddress: userAddr,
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
    return Number((await publicClient.getBlock()).timestamp);
  }
  async function setPolicy(guard: any, spenderAddr: string, capTx = 50n * USD, capPeriod = 120n * USD) {
    const a = await enc(guard, owner, capTx);
    const b = await enc(guard, owner, capPeriod);
    return guard.write.setPolicy(
      [spenderAddr, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    );
  }
  async function setup(tokenName = 'MockERC7984') {
    const token: any = await viem.deployContract(tokenName);
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    await setPolicy(guard, router.account.address);
    return { token, guard };
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    const hash = await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return publicClient.waitForTransactionReceipt({ hash });
  }
  // v11 removed the public auditor-list getter; boundedness is now
  // proven by behaviour: after churn, exactly MAX_AUDITORS fresh grants
  // fit and the next one rejects (revoked/expired entries neither leak
  // slots nor accumulate into the spend/withdraw loops).
  async function assertAuditorSlotsExactlyThree(guard: any, base: number) {
    for (let i = 0; i < 3; i++) {
      const addr = `0x${(base + i).toString(16).padStart(40, '0')}` as `0x${string}`;
      await guard.write.grantAuditor(
        [addr, router.account.address, BigInt((await chainNow()) + 86400)],
        { account: owner.account },
      );
    }
    const fourth = `0x${(base + 3).toString(16).padStart(40, '0')}` as `0x${string}`;
    await assert.rejects(guard.write.grantAuditor(
      [fourth, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    ));
  }

  void it('A1 auditor churn frees slots and spends stay functional (bounded internal list)', async function () {
    const { guard } = await setup();
    // Owner grants then revokes 12 distinct auditors over the vault's life.
    for (let i = 1; i <= 12; i++) {
      const addr = `0x${i.toString(16).padStart(40, '0')}` as `0x${string}`;
      await guard.write.grantAuditor(
        [addr, router.account.address, BigInt((await chainNow()) + 86400)],
        { account: owner.account },
      );
      await guard.write.revokeAuditor([addr], { account: owner.account });
    }
    // Spend/withdraw loops iterate the internal list; revoked entries
    // must not accumulate: all 3 slots are free again, a 4th rejects.
    await assertAuditorSlotsExactlyThree(guard, 1000);
    await spend(guard, router, 10n * USD); // still functional
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 10n * USD);
  });

  void it('A2 expired auditors are pruned: slots freed after expiry churn', async function () {
    const { guard } = await setup();
    for (let i = 1; i <= 3; i++) {
      const addr = `0x${(100 + i).toString(16).padStart(40, '0')}` as `0x${string}`;
      await guard.write.grantAuditor(
        [addr, router.account.address, BigInt((await chainNow()) + 60)],
        { account: owner.account },
      );
    }
    await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    );
    // Expired entries pruned on grant: 2 more slots fit, the next rejects.
    for (const base of [2000, 2001]) {
      const addr = `0x${base.toString(16).padStart(40, '0')}` as `0x${string}`;
      await guard.write.grantAuditor(
        [addr, router.account.address, BigInt((await chainNow()) + 86400)],
        { account: owner.account },
      );
    }
    const fourth = `0x${(2002).toString(16).padStart(40, '0')}` as `0x${string}`;
    await assert.rejects(guard.write.grantAuditor(
      [fourth, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    ));
  });

  void it('A3 role separation: spender cannot be granted auditor (would read caps)', async function () {
    const { guard } = await setup();
    await assert.rejects(guard.write.grantAuditor(
      [router.account.address, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    ));
    // Even scoped to a different spender, an active spender must not audit.
    await setPolicy(guard, router2.account.address);
    await assert.rejects(guard.write.grantAuditor(
      [router.account.address, router2.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    ));
  });

  void it('A4 role separation: active auditor cannot be made a spender', async function () {
    const { guard } = await setup();
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    );
    await assert.rejects(setPolicy(guard, auditor.account.address));
    // After revocation the address may become a spender again.
    await guard.write.revokeAuditor([auditor.account.address], { account: owner.account });
    await setPolicy(guard, auditor.account.address);
  });

  void it('A5 token contract / guard itself cannot be spender or auditor', async function () {
    const { token, guard } = await setup();
    await assert.rejects(setPolicy(guard, token.address));
    await assert.rejects(setPolicy(guard, guard.address));
    await assert.rejects(guard.write.grantAuditor(
      [token.address, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    ));
    await assert.rejects(guard.write.grantAuditor(
      [guard.address, router.account.address, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    ));
  });

  void it('A6 malicious token lying about transferred cannot wrap spent accounting', async function () {
    const { token, guard } = await setup('MaliciousERC7984');
    await token.write.setLie([true], { account: owner.account });
    await spend(guard, router, 40n * USD);
    // Accounting must clamp to the settled amount, not the token's lie.
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 40n * USD);
    // Period cap still enforced afterwards: 40+40 ok, +41 over 120 blocks.
    await spend(guard, router, 40n * USD);
    await spend(guard, router, 41n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 80n * USD);
  });

  void it('A7 reentrancy: token callback into colluding router cannot double-spend period cap', async function () {
    const token: any = await viem.deployContract('MaliciousERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const evilRouter: any = await viem.deployContract('MaliciousRouter');
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    // capTx 50, capPeriod 60: two 50 spends must never both settle.
    await setPolicy(guard, evilRouter.address, 50n * USD, 60n * USD);
    // Inner (reentrant) spend input, bound to the router contract.
    const inner = await encFor(guard.address, evilRouter.address, 50n * USD);
    await evilRouter.write.arm([guard.address, inner.externalEuint64, inner.inputProof], { account: owner.account });
    await token.write.setCallback([evilRouter.address], { account: owner.account });
    // Outer spend is triggered by the router contract itself via attack()
    // with a fresh input; token callbacks mid-transfer into attack() again
    // is prevented by the mock's one-shot flag, so instead drive the outer
    // spend from an EOA policy and the inner from the router: set a second
    // policy is not needed — outer = router spend via direct call below.
    const outer = await encFor(guard.address, evilRouter.address, 50n * USD);
    await evilRouter.write.arm([guard.address, outer.externalEuint64, outer.inputProof], { account: owner.account });
    // First attack() call = outer spend; token callback fires attack()
    // again with the SAME armed input (replay) mid-transfer.
    await evilRouter.write.attack({ account: attacker.account });
    assert.equal(await evilRouter.read.attackAttempted(), true);
    const spent = await dec64(guard, (await guard.read.policyCapHandles([evilRouter.address]))[2], owner);
    assert.equal(spent, 50n * USD, 'exactly one 50 spend may settle');
  });

  void it('A8 re-policy resets stale lastResult/lastTransferred', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), true);
    await setPolicy(guard, router.account.address);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
  });

  void it('A9 owner can decrypt vault balance after spend/withdraw without extra grant tx', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 960n * USD);
    const w = await enc(guard, owner, 100n * USD);
    await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 860n * USD);
  });

  void it('A10 freezeAll/unfreezeAll emit the same generic Activity event', async function () {
    const { guard } = await setup();
    const guardEventNames = async (hash: any) => {
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      return receipt.logs
        .filter((l: any) => l.address.toLowerCase() === guard.address.toLowerCase())
        .map((l: any) => {
          try {
            const decoded: any = decodeEventLog({ abi: guard.abi, data: l.data, topics: l.topics });
            assert.deepEqual(Object.keys(decoded.args), ['timestamp']);
            return decoded.eventName;
          } catch { return '?'; }
        });
    };
    const freezeHash = await guard.write.freezeAll({ account: owner.account });
    assert.deepEqual(await guardEventNames(freezeHash), ['Activity']);
    assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], owner), true);
    const hash = await guard.write.unfreezeAll({ account: owner.account });
    assert.deepEqual(await guardEventNames(hash), ['Activity']);
    assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], owner), false);
  });

  void it('A11 constructor rejects non-ERC7984 token (EOA / wrong contract)', async function () {
    await assert.rejects(viem.deployContract('BlindGuard', [attacker.account.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]));
    const notToken: any = await viem.deployContract('MaliciousRouter');
    await assert.rejects(viem.deployContract('BlindGuard', [notToken.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]));
    const falseToken: any = await viem.deployContract('FalseInterfaceToken');
    await assert.rejects(viem.deployContract('BlindGuard', [falseToken.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]));
  });

  void it('A12 pass vs block: identical guard event and near-identical gas', async function () {
    const { guard } = await setup();
    await spend(guard, router, 10n * USD); // warm-up: same storage state
    const passReceipt = await spend(guard, router, 40n * USD);
    const blockReceipt = await spend(guard, router, 900n * USD);
    const pass2 = await spend(guard, router, 10n * USD);
    const block2 = await spend(guard, router, 900n * USD);
    console.log(`gas pass2=${pass2.gasUsed} block2=${block2.gasUsed}`);
    const guardLogs = (r: any) => r.logs.filter(
      (l: any) => l.address.toLowerCase() === guard.address.toLowerCase(),
    );
    assert.equal(guardLogs(passReceipt).length, guardLogs(blockReceipt).length);
    assert.equal(guardLogs(passReceipt)[0].topics[0], guardLogs(blockReceipt)[0].topics[0]);
    const diff = passReceipt.gasUsed > blockReceipt.gasUsed
      ? passReceipt.gasUsed - blockReceipt.gasUsed
      : blockReceipt.gasUsed - passReceipt.gasUsed;
    // Local mock-host pricing shows ~10% pass/block gas delta; on the live
    // chain (v3 receipts) warm pass vs block differed by 48 gas (~0.005%).
    // Both figures recorded in SECURITY-REVIEW phase 5; bound here guards
    // against the delta growing into an easy public classifier.
    console.log(`gas pass=${passReceipt.gasUsed} block=${blockReceipt.gasUsed} diff=${diff}`);
    assert.ok(diff * 20n < passReceipt.gasUsed * 3n, 'local mock gas diff must stay <15% (live-chain receipts govern)');
  });

  void it('A13 withdraw over balance clamps, spent untouched, later spend blocked by balance', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    const w = await enc(guard, owner, 5000n * USD);
    await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
  });

  void it('A14 spender replaying owner cap ciphertext as spend input is rejected', async function () {
    const { guard } = await setup();
    const cap = await enc(guard, owner, 50n * USD);
    await assert.rejects(guard.write.requestSpend(
      [cap.externalEuint64, cap.inputProof], { account: router.account },
    ));
  });

  void it('A15 freeze front-run bound: spend landing before freeze still capped by period', async function () {
    const { guard } = await setup();
    // Attacker drains at cap repeatedly; even racing a freeze, total <= period cap.
    await spend(guard, router, 50n * USD);
    await spend(guard, router, 50n * USD);
    await guard.write.freeze([router.account.address], { account: owner.account });
    // v11: post-freeze spend settles exactly zero instead of reverting.
    await spend(guard, router, 20n * USD);
    assert.equal(
      await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false,
    );
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n,
    );
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 100n * USD);
  });
});
