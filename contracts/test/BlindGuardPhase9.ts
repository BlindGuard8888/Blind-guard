import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { decodeEventLog, encodeFunctionData } from 'viem';

// Phase-9 audit-slice regression tests (test-first):
//  1. Empty-proof handle reuse must revert EmptyProof.
//  2. Management functions must be nonReentrant (token callback ->
//     owner-contract public execute -> management mid-spend).
//  3. Re-policy must preserve frozen state (no silent auto-unfreeze).
//  4. Empty (never-shielded) vault: spend/withdraw settle zero instead
//     of reverting on OZ ERC7984ZeroBalance; mock mirrors that revert.
const USD = 1_000_000n;
const now = () => Math.floor(Date.now() / 1000);
const ZERO_HANDLE = `0x${'0'.repeat(64)}`;

void describe('BlindGuard phase-9 audit fixes', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, router2, , auditor] = await viem.getWalletClients();
  const publicClient: any = await viem.getPublicClient();

  async function encFor(contractAddr: string, userAddr: string, value: bigint) {
    return fhevm.helpers.encryptUint64({ value, contractAddress: contractAddr, userAddress: userAddr });
  }
  async function enc(contract: any, user: any, value: bigint) {
    return encFor(contract.address, user.account.address, value);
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
  async function expectError(promise: Promise<unknown>, name: string) {
    try {
      await promise;
    } catch (e: any) {
      const text = `${e?.message ?? ''} ${e?.cause?.message ?? ''} ${e?.shortMessage ?? ''}`;
      assert.match(text, new RegExp(name), `expected ${name}, got: ${text.slice(0, 300)}`);
      return;
    }
    assert.fail(`expected revert ${name}, call succeeded`);
  }
  async function setPolicy(guard: any, spender: any, capTx = 50n * USD, capPeriod = 120n * USD) {
    const a = await enc(guard, owner, capTx);
    const b = await enc(guard, owner, capPeriod);
    await guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt(now() + 86400)],
      { account: owner.account },
    );
  }
  async function frozenOf(guard: any, spender: any = router) {
    return decBool(guard, (await guard.read.policyStateHandles([spender.account.address]))[1], owner);
  }
  async function spend(guard: any, spender: any, amt: bigint) {
    const e = await enc(guard, spender, amt);
    return guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: spender.account });
  }
  async function setup(fund = true, tokenName = 'MockERC7984') {
    const token: any = await viem.deployContract(tokenName);
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    if (fund) {
      const dep = await enc(token, owner, 1000n * USD);
      await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    }
    await setPolicy(guard, router);
    return { token, guard };
  }

  // ---- Fix 1: empty-proof handle reuse ---------------------------------

  void it('P9-1 requestSpend with empty proof reusing lastTransferred handle reverts EmptyProof', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    const handle = await guard.read.lastTransferred([router.account.address]);
    await expectError(
      guard.write.requestSpend([handle, '0x'], { account: router.account }),
      'EmptyProof',
    );
    // Nothing moved a second time; spent/result untouched.
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 40n * USD);
  });

  void it('P9-1 requestSpend with empty proof and zero handle reverts EmptyProof (no lastResult overwrite)', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), true);
    await expectError(
      guard.write.requestSpend([ZERO_HANDLE, '0x'], { account: router.account }),
      'EmptyProof',
    );
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), true);
  });

  void it('P9-1 setPolicy with empty proof on either cap reverts EmptyProof', async function () {
    const { guard } = await setup();
    const capTxHandle = (await guard.read.policyCapHandles([router.account.address]))[0];
    const capPeriodHandle = (await guard.read.policyCapHandles([router.account.address]))[1];
    const fresh = await enc(guard, owner, 10n * USD);
    const expiry = BigInt(now() + 86400);
    await expectError(guard.write.setPolicy(
      [router.account.address, capTxHandle, '0x', fresh.externalEuint64, fresh.inputProof, expiry],
      { account: owner.account },
    ), 'EmptyProof');
    await expectError(guard.write.setPolicy(
      [router.account.address, fresh.externalEuint64, fresh.inputProof, capPeriodHandle, '0x', expiry],
      { account: owner.account },
    ), 'EmptyProof');
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], owner), 50n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], owner), 120n * USD);
  });

  void it('P9-1 withdraw with empty proof reusing vault balance handle reverts EmptyProof', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD); // shares balance handle with owner
    const balHandle = await guard.read.vaultBalance();
    await expectError(
      guard.write.withdraw([balHandle, '0x'], { account: owner.account }),
      'EmptyProof',
    );
    await guard.write.grantBalanceView({ account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 960n * USD);
  });

  // ---- Fix 3: re-policy preserves frozen -------------------------------

  void it('P9-3 re-policy while frozen stays frozen until explicit unfreeze; frozen spend settles zero (spent still resets)', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    await guard.write.freeze([router.account.address], { account: owner.account });
    await setPolicy(guard, router, 10n * USD, 25n * USD); // owner lowers caps while frozen
    assert.equal(await frozenOf(guard), true);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n);
    await spend(guard, router, 10n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 10n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 10n * USD);
  });

  void it('P9-3 re-policy after revoke stays frozen until explicit unfreeze; frozen spend settles zero', async function () {
    const { guard } = await setup();
    await guard.write.revoke([router.account.address], { account: owner.account });
    await setPolicy(guard, router);
    assert.equal(await frozenOf(guard), true);
    await spend(guard, router, 1n * USD);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    await spend(guard, router, 1n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 1n * USD);
  });

  // ---- Fix 4: empty-vault distinguisher --------------------------------

  void it('P9-4 mock mirrors OZ ERC7984ZeroBalance for never-funded sender', async function () {
    const token: any = await viem.deployContract('MockERC7984');
    const e = await enc(token, router, 1n * USD);
    await expectError(token.write.confidentialTransfer(
      [owner.account.address, e.externalEuint64, e.inputProof],
      { account: router.account },
    ), 'ERC7984ZeroBalance');
  });

  void it('P9-4 spend from never-shielded vault settles zero, emits generic Activity, no revert', async function () {
    const { token, guard } = await setup(false);
    const hash = await spend(guard, router, 40n * USD);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const names = receipt.logs
      .filter((l: any) => l.address.toLowerCase() === guard.address.toLowerCase())
      .map((l: any) => {
        try { return decodeEventLog({ abi: guard.abi, data: l.data, topics: l.topics }).eventName; }
        catch { return '?'; }
      });
    assert.deepEqual(names, ['Activity']);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), false);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n);
    // Zero-amount spend on empty vault passes exactly like an initialized
    // zero-balance vault (no distinguisher).
    await spend(guard, router, 0n);
    assert.equal(await decBool(guard, await guard.read.lastResult([router.account.address]), owner), true);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    // Shielding afterwards recovers normal spending.
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    await spend(guard, router, 40n * USD);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 40n * USD);
  });

  void it('P9-4 withdraw from never-shielded vault is graceful zero, emits generic Activity', async function () {
    const { guard } = await setup(false);
    const w = await enc(guard, owner, 100n * USD);
    const hash = await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const names = receipt.logs
      .filter((l: any) => l.address.toLowerCase() === guard.address.toLowerCase())
      .map((l: any) => {
        try { return decodeEventLog({ abi: guard.abi, data: l.data, topics: l.topics }).eventName; }
        catch { return '?'; }
      });
    assert.deepEqual(names, ['Activity']);
  });

  // ---- Fix 2: management reentrancy ------------------------------------
  // Owner is a contract with a public execute(); the malicious token
  // calls back mid-transfer and drives one management call through it.
  // Every management function must revert Reentrant in that window while
  // the outer spend still settles exactly once.

  const mgmtCases: Array<{
    name: string;
    prepare?: (ctx: any) => Promise<void>;
    data: (ctx: any) => Promise<string>;
    check?: (ctx: any) => Promise<void>;
  }> = [
    {
      name: 'setPolicy',
      data: async ({ guard }) => {
        const a = await encFor(guard.address, guard.ownerExecAddr, 10n * USD);
        const b = await encFor(guard.address, guard.ownerExecAddr, 20n * USD);
        return encodeFunctionData({
          abi: guard.abi, functionName: 'setPolicy',
          args: [router.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt(now() + 86400)],
        });
      },
      check: async ({ guard }) => {
        // Caps/spent epoch untouched: outer 40 spend lands in original epoch.
        assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], owner), 120n * USD);
      },
    },
    {
      name: 'freeze',
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'freeze', args: [router.account.address] }),
      // Behavior: router is not frozen, a follow-up spend still passes.
      check: async ({ guard }) => {
        await spend(guard, router, 40n * USD);
        // v14: lastTransferred is owner-contract-only; spent (auditor
        // view) proves the follow-up spend settled: 40 + 40 = 80.
        assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 80n * USD);
      },
    },
    {
      name: 'unfreeze',
      prepare: async ({ guard, exec }) => {
        await exec(encodeFunctionData({ abi: guard.abi, functionName: 'setPolicy', args: await policyArgs(guard, router2) }));
        await exec(encodeFunctionData({ abi: guard.abi, functionName: 'freeze', args: [router2.account.address] }));
      },
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'unfreeze', args: [router2.account.address] }),
      // Behavior: router2 stayed frozen, its spend settles exactly zero.
      check: async ({ guard, exec }: any) => {
        await spend(guard, router2, 10n * USD);
        // v14: result/amount owner-contract-only; prove zero settle
        // via an auditor grant for router2 scope: spent stays 0.
        await exec(encodeFunctionData({
          abi: guard.abi, functionName: 'grantAuditor',
          args: [auditor.account.address, router2.account.address, BigInt(now() + 86400)],
        }));
        assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router2.account.address]))[2], auditor), 0n);
      },
    },
    {
      name: 'freezeAll',
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'freezeAll', args: [] }),
      // Behavior: no global freeze landed, a follow-up spend still passes.
      check: async ({ guard }) => {
        await spend(guard, router, 40n * USD);
        // v14: lastTransferred is owner-contract-only; spent (auditor
        // view) proves the follow-up spend settled: 40 + 40 = 80.
        assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 80n * USD);
      },
    },
    {
      name: 'unfreezeAll',
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'unfreezeAll', args: [] }),
    },
    {
      name: 'revoke',
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'revoke', args: [router.account.address] }),
      // Behavior: policy still active (revoke would make spend revert
      // NoPolicy), a follow-up spend still passes.
      check: async ({ guard }) => {
        await spend(guard, router, 40n * USD);
        // v14: lastTransferred is owner-contract-only; spent (auditor
        // view) proves the follow-up spend settled: 40 + 40 = 80.
        assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 80n * USD);
      },
    },
    {
      name: 'grantAuditor',
      data: async ({ guard }) => encodeFunctionData({
        abi: guard.abi, functionName: 'grantAuditor',
        args: [auditor.account.address, router.account.address, BigInt(now() + 86400)],
      }),
      // Behavior: auditor was not granted, caps stay undecryptable.
      check: async ({ guard }) => {
        await assert.rejects(dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], auditor));
      },
    },
    {
      name: 'revokeAuditor',
      prepare: async ({ guard, exec }) => {
        await exec(encodeFunctionData({
          abi: guard.abi, functionName: 'grantAuditor',
          args: [auditor.account.address, router.account.address, BigInt(now() + 86400)],
        }));
      },
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'revokeAuditor', args: [auditor.account.address] }),
      // Behavior: auditor was not revoked, fresh spent handle was
      // still shared with them after the outer spend.
      check: async ({ guard }) => {
        assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], auditor), 40n * USD);
      },
    },
    {
      name: 'grantBalanceView',
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'grantBalanceView', args: [] }),
    },
    {
      name: 'refreshAuditorView',
      prepare: async ({ guard, exec }) => {
        await exec(encodeFunctionData({
          abi: guard.abi, functionName: 'grantAuditor',
          args: [auditor.account.address, router.account.address, BigInt(now() + 86400)],
        }));
      },
      data: async ({ guard }) => encodeFunctionData({ abi: guard.abi, functionName: 'refreshAuditorView', args: [auditor.account.address] }),
    },
  ];

  async function policyArgs(guard: any, spender: any) {
    const a = await encFor(guard.address, guard.ownerExecAddr, 50n * USD);
    const b = await encFor(guard.address, guard.ownerExecAddr, 120n * USD);
    return [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, BigInt(now() + 86400)];
  }

  for (const c of mgmtCases) {
    void it(`P9-2 management reentrancy: ${c.name} mid-spend reverts, spend settles once`, async function () {
      const token: any = await viem.deployContract('MaliciousERC7984');
      const ownerExec: any = await viem.deployContract('OwnerExecutor');
      await ownerExec.write.createGuard([token.address], { account: owner.account });
      const guardAddr = await ownerExec.read.guard();
      const guard: any = await viem.getContractAt('BlindGuard', guardAddr);
      guard.ownerExecAddr = ownerExec.address;
      const exec = (data: string) =>
        ownerExec.write.execute([guardAddr, data], { account: owner.account });
      const dep = await enc(token, owner, 1000n * USD);
      await token.write.mint([guardAddr, dep.externalEuint64, dep.inputProof], { account: owner.account });
      await exec(encodeFunctionData({ abi: guard.abi, functionName: 'setPolicy', args: await policyArgs(guard, router) }));
      // Owner is the executor contract; grant the EOA auditor view so the
      // test can decrypt caps/spent (read-only, does not affect the attack).
      await exec(encodeFunctionData({
        abi: guard.abi, functionName: 'grantAuditor',
        args: [owner.account.address, router.account.address, BigInt(now() + 86400)],
      }));
      const ctx = { token, guard, exec };
      if (c.prepare) await c.prepare(ctx);
      const attacker: any = await viem.deployContract('ManagementAttacker');
      await attacker.write.arm([ownerExec.address, guardAddr, await c.data(ctx)], { account: owner.account });
      await token.write.setCallback([attacker.address], { account: owner.account });
      await spend(guard, router, 40n * USD);
      assert.equal(await attacker.read.attackAttempted(), true);
      assert.equal(await attacker.read.attackSucceeded(), false, `${c.name} must revert mid-spend`);
      // Refresh auditor view (normal flow, post-spend) then decrypt spent.
      // v14: lastTransferred is owner-contract-only, so neither the
      // auditor EOA nor the spender can decrypt it; spent proves the
      // single settlement.
      await exec(encodeFunctionData({
        abi: guard.abi, functionName: 'refreshAuditorView', args: [owner.account.address],
      }));
      assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
      await assert.rejects(dec64(guard, await guard.read.lastTransferred([router.account.address]), owner));
      await assert.rejects(dec64(guard, await guard.read.lastTransferred([router.account.address]), router));
      if (c.check) await c.check(ctx);
    });
  }

  void it('P9-2 normal management flows unaffected outside spend', async function () {
    const { guard } = await setup();
    await spend(guard, router, 40n * USD);
    await guard.write.grantBalanceView({ account: owner.account });
    await guard.write.grantAuditor(
      [auditor.account.address, router.account.address, BigInt(now() + 86400)],
      { account: owner.account },
    );
    await guard.write.refreshAuditorView([auditor.account.address], { account: auditor.account });
    await guard.write.revokeAuditor([auditor.account.address], { account: owner.account });
    await guard.write.freeze([router.account.address], { account: owner.account });
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    await guard.write.freezeAll({ account: owner.account });
    await guard.write.unfreezeAll({ account: owner.account });
    await setPolicy(guard, router);
    await spend(guard, router, 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 10n * USD);
    await guard.write.revoke([router.account.address], { account: owner.account });
    assert.equal(await frozenOf(guard), true);
    await assert.rejects(spend(guard, router, 1n * USD)); // NoPolicy after revoke
  });
});
