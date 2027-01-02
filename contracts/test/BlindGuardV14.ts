import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { keccak256, toHex } from 'viem';

const USD = 1_000_000n;
const NORMAL_CODE = 111111n;
const DURESS_CODE = 999999n;
const WRONG_CODE = 424242n;
const ACTIVITY_TOPIC = keccak256(toHex('Activity(uint256)'));

void describe('BlindGuard v14 silent duress', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, guardian, outsider] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();

  async function enc(contract: any, userAddress: string, value: bigint) {
    return fhevm.helpers.encryptUint64({
      value, contractAddress: contract.address, userAddress,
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

  async function setup(opts: { duress?: boolean; expirySeconds?: bigint } = {}) {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [
      token.address, '0x0000000000000000000000000000000000000000',
      guardian.account.address, false,
    ]);
    const dep = await enc(token, owner.account.address, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    const capTx = await enc(guard, owner.account.address, 50n * USD);
    const capPeriod = await enc(guard, owner.account.address, 120n * USD);
    const now = (await publicClient.getBlock()).timestamp;
    const expiry = now + (opts.expirySeconds ?? 86400n);
    await guard.write.setPolicy(
      [router.account.address, capTx.externalEuint64, capTx.inputProof,
       capPeriod.externalEuint64, capPeriod.inputProof, expiry],
      { account: owner.account },
    );
    if (opts.duress !== false) await setDuress(guard, router.account.address);
    return { token, guard };
  }

  async function setDuress(
    guard: any, spender: string,
    normal = NORMAL_CODE, duress = DURESS_CODE, budget = 40n * USD,
  ) {
    const n = await enc(guard, owner.account.address, normal);
    const d = await enc(guard, owner.account.address, duress);
    const b = await enc(guard, owner.account.address, budget);
    await guard.write.setDuressPolicy(
      [spender, n.externalEuint64, n.inputProof, d.externalEuint64, d.inputProof,
       b.externalEuint64, b.inputProof],
      { account: owner.account },
    );
  }

  async function spendWithCode(guard: any, amount: bigint, code: bigint, spender = router) {
    const e = await enc(guard, spender.account.address, amount);
    const c = await enc(guard, spender.account.address, code);
    const hash = await guard.write.requestSpendWithCode(
      [e.externalEuint64, e.inputProof, c.externalEuint64, c.inputProof],
      { account: spender.account },
    );
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const result = await decBool(guard, await guard.read.lastResult([spender.account.address]), owner);
    const moved = await dec64(guard, await guard.read.lastTransferred([spender.account.address]), owner);
    return { result, moved, gasUsed: receipt.gasUsed, receipt };
  }

  async function alert(guard: any, who = guardian, spender = router.account.address) {
    const h = await guard.read.duressHandles([spender]);
    return dec64(guard, h[4], who);
  }

  void it('normal code: $40 passes through the same spend function', async function () {
    const { guard } = await setup();
    const r = await spendWithCode(guard, 40n * USD, NORMAL_CODE);
    assert.equal(r.result, true);
    assert.equal(r.moved, 40n * USD);
    assert.equal(await alert(guard), 0n);
  });

  void it('duress code: forced $900 settles only the $40 decoy', async function () {
    const { guard } = await setup();
    const r = await spendWithCode(guard, 900n * USD, DURESS_CODE);
    assert.equal(r.moved, 40n * USD);
    assert.equal(await alert(guard), 1n);
    const h = await guard.read.duressHandles([router.account.address]);
    assert.equal(await dec64(guard, h[3], owner), 40n * USD); // decoy spent
    assert.equal(await dec64(guard, h[2], owner), 40n * USD); // decoy budget
  });

  void it('wrong code: blocked at $0, no alert, no freeze', async function () {
    const { guard } = await setup();
    const r = await spendWithCode(guard, 40n * USD, WRONG_CODE);
    assert.equal(r.result, false);
    assert.equal(r.moved, 0n);
    assert.equal(await alert(guard), 0n);
    const after = await spendWithCode(guard, 10n * USD, NORMAL_CODE);
    assert.equal(after.moved, 10n * USD);
  });

  void it('legacy no-code spend settles $0 once duress is configured', async function () {
    const { guard } = await setup();
    const e = await enc(guard, router.account.address, 40n * USD);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account });
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
  });

  void it('before configuration: legacy passes, code path settles $0', async function () {
    const { guard } = await setup({ duress: false });
    const r = await spendWithCode(guard, 40n * USD, NORMAL_CODE);
    assert.equal(r.moved, 0n);
    const e = await enc(guard, router.account.address, 40n * USD);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account });
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner),
      40n * USD);
  });

  void it('repeat duress: total decoy budget is $40, second forced $900 gets $0', async function () {
    const { guard } = await setup();
    assert.equal((await spendWithCode(guard, 900n * USD, DURESS_CODE)).moved, 40n * USD);
    assert.equal((await spendWithCode(guard, 900n * USD, DURESS_CODE)).moved, 0n);
    const h = await guard.read.duressHandles([router.account.address]);
    assert.equal(await dec64(guard, h[3], owner), 40n * USD);
    assert.equal(await alert(guard), 2n);
  });

  void it('partial decoy draws share one total budget across unfreezes', async function () {
    const { guard } = await setup();
    assert.equal((await spendWithCode(guard, 25n * USD, DURESS_CODE)).moved, 25n * USD);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal((await spendWithCode(guard, 25n * USD, DURESS_CODE)).moved, 15n * USD);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal((await spendWithCode(guard, 10n * USD, DURESS_CODE)).moved, 0n);
    assert.equal(await alert(guard), 3n);
  });

  void it('duress auto sealed-freezes main funds: next normal $10 blocked at $0', async function () {
    const { guard } = await setup();
    await spendWithCode(guard, 900n * USD, DURESS_CODE);
    const r = await spendWithCode(guard, 10n * USD, NORMAL_CODE);
    assert.equal(r.result, false);
    assert.equal(r.moved, 0n);
    const state = await guard.read.policyStateHandles([router.account.address]);
    assert.equal(await dec64(guard, state[2], owner), 14n); // sealed reason
    assert.equal(await dec64(guard, state[3], owner), 0n); // no auto-unfreeze
    await assert.rejects(dec64(guard, state[2], outsider));
  });

  void it('owner unfreeze after duress restores normal spends', async function () {
    const { guard } = await setup();
    await spendWithCode(guard, 900n * USD, DURESS_CODE);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    const r = await spendWithCode(guard, 10n * USD, NORMAL_CODE);
    assert.equal(r.moved, 10n * USD);
  });

  void it('guardian and owner decrypt the alert; outsider and spender cannot', async function () {
    const { guard } = await setup();
    await spendWithCode(guard, 900n * USD, DURESS_CODE);
    assert.equal(await alert(guard, guardian), 1n);
    assert.equal(await alert(guard, owner), 1n);
    await assert.rejects(alert(guard, outsider));
    await assert.rejects(alert(guard, router));
  });

  void it('nobody can decrypt either code; guardian cannot read budget/spent', async function () {
    const { guard } = await setup();
    const h = await guard.read.duressHandles([router.account.address]);
    for (const who of [owner, guardian, router, outsider]) {
      await assert.rejects(dec64(guard, h[0], who));
      await assert.rejects(dec64(guard, h[1], who));
    }
    await assert.rejects(dec64(guard, h[2], guardian));
    await assert.rejects(dec64(guard, h[3], guardian));
    await assert.rejects(dec64(guard, h[2], outsider));
  });

  void it('spender cannot decrypt result or actual amount; owner can', async function () {
    const { guard } = await setup();
    await spendWithCode(guard, 900n * USD, DURESS_CODE);
    const resH = await guard.read.lastResult([router.account.address]);
    const movedH = await guard.read.lastTransferred([router.account.address]);
    await assert.rejects(decBool(guard, resH, router));
    await assert.rejects(dec64(guard, movedH, router));
    await assert.rejects(decBool(guard, resH, outsider));
    assert.equal(await dec64(guard, movedH, owner), 40n * USD);
  });

  void it('equal normal and duress codes: duress path wins (fail-safe)', async function () {
    const { guard } = await setup({ duress: false });
    await setDuress(guard, router.account.address, 555555n, 555555n);
    const r = await spendWithCode(guard, 900n * USD, 555555n);
    assert.equal(r.moved, 40n * USD);
    assert.equal(await alert(guard), 1n);
    assert.equal((await spendWithCode(guard, 10n * USD, 555555n)).moved, 0n);
  });

  void it('normal, wrong and duress spends emit only the generic Activity event', async function () {
    const { guard } = await setup();
    for (const [amount, code] of [
      [40n * USD, NORMAL_CODE], [40n * USD, WRONG_CODE], [900n * USD, DURESS_CODE],
    ] as const) {
      const r = await spendWithCode(guard, amount, code);
      const own = r.receipt.logs.filter(
        (l: any) => l.address.toLowerCase() === guard.address.toLowerCase());
      assert.equal(own.length, 1);
      assert.equal(own[0].topics[0], ACTIVITY_TOPIC);
      assert.equal(own[0].topics.length, 1);
    }
  });

  void it('gas shape: normal vs wrong vs duress within 10 percent', async function () {
    const { guard } = await setup();
    const normal = await spendWithCode(guard, 40n * USD, NORMAL_CODE);
    const wrong = await spendWithCode(guard, 40n * USD, WRONG_CODE);
    const duress = await spendWithCode(guard, 900n * USD, DURESS_CODE);
    const gases = [normal.gasUsed, wrong.gasUsed, duress.gasUsed];
    console.log(`v14 gas normal=${normal.gasUsed} wrong=${wrong.gasUsed} duress=${duress.gasUsed}`);
    const max = gases.reduce((a, b) => (a > b ? a : b));
    const min = gases.reduce((a, b) => (a < b ? a : b));
    assert.ok(max * 100n <= min * 110n, `gas spread too wide: ${gases.join('/')}`);
  });

  void it('bound router: duress $900 settles $40 decoy to recipient, then frozen', async function () {
    const { token, guard } = await setup({ duress: false });
    const bound: any = await viem.deployContract('BoundSpendRouter', [
      guard.address, router.account.address, outsider.account.address,
    ]);
    const capTx = await enc(guard, owner.account.address, 50n * USD);
    const capPeriod = await enc(guard, owner.account.address, 120n * USD);
    const expiry = (await publicClient.getBlock()).timestamp + 86400n;
    await guard.write.setPolicy(
      [bound.address, capTx.externalEuint64, capTx.inputProof,
       capPeriod.externalEuint64, capPeriod.inputProof, expiry],
      { account: owner.account },
    );
    await guard.write.setBoundPolicy(
      [bound.address, router.account.address, outsider.account.address],
      { account: owner.account },
    );
    await setDuress(guard, bound.address);
    const amount = await enc(guard, bound.address, 900n * USD);
    const code = await enc(guard, bound.address, DURESS_CODE);
    await bound.write.executeWithCode(
      [amount.externalEuint64, amount.inputProof, code.externalEuint64, code.inputProof,
       expiry, 0n],
      { account: router.account },
    );
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([bound.address]), owner), 40n * USD);
    assert.equal(await alert(guard, guardian, bound.address), 1n);
    const amount2 = await enc(guard, bound.address, 10n * USD);
    const code2 = await enc(guard, bound.address, NORMAL_CODE);
    await bound.write.executeWithCode(
      [amount2.externalEuint64, amount2.inputProof, code2.externalEuint64, code2.inputProof,
       expiry, 1n],
      { account: router.account },
    );
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([bound.address]), owner), 0n);
    void token;
  });

  void it('duress after policy expiry settles $0 but still alerts', async function () {
    const { guard } = await setup({ expirySeconds: 60n });
    await publicClient.request({ method: 'evm_increaseTime' as any, params: [120] as any });
    await publicClient.request({ method: 'evm_mine' as any, params: [] as any });
    const r = await spendWithCode(guard, 900n * USD, DURESS_CODE);
    assert.equal(r.moved, 0n);
    assert.equal(await alert(guard), 1n);
  });

  void it('re-configuring budget preserves decoy spent and alert count', async function () {
    const { guard } = await setup();
    await spendWithCode(guard, 900n * USD, DURESS_CODE);
    await setDuress(guard, router.account.address, NORMAL_CODE, DURESS_CODE, 100n * USD);
    const r = await spendWithCode(guard, 900n * USD, DURESS_CODE);
    assert.equal(r.moved, 60n * USD); // 100 total budget - 40 already settled
    assert.equal(await alert(guard), 2n);
  });

  void it('setDuressPolicy is owner-only and needs an active policy', async function () {
    const { guard } = await setup({ duress: false });
    const n = await enc(guard, outsider.account.address, NORMAL_CODE);
    const d = await enc(guard, outsider.account.address, DURESS_CODE);
    const b = await enc(guard, outsider.account.address, 40n * USD);
    await assert.rejects(guard.write.setDuressPolicy(
      [router.account.address, n.externalEuint64, n.inputProof,
       d.externalEuint64, d.inputProof, b.externalEuint64, b.inputProof],
      { account: outsider.account },
    ));
    const n2 = await enc(guard, owner.account.address, NORMAL_CODE);
    const d2 = await enc(guard, owner.account.address, DURESS_CODE);
    const b2 = await enc(guard, owner.account.address, 40n * USD);
    await assert.rejects(guard.write.setDuressPolicy(
      [outsider.account.address, n2.externalEuint64, n2.inputProof,
       d2.externalEuint64, d2.inputProof, b2.externalEuint64, b2.inputProof],
      { account: owner.account },
    ));
  });
});
