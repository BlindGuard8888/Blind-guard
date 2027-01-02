import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

const USD = 1_000_000n;
const MAX64 = (1n << 64n) - 1n;

void describe('BlindGuard amount boundaries + invariants', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker] = await viem.getWalletClients();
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
  async function setPolicy(guard: any, spender: any, capTx: bigint, capPeriod: bigint) {
    const a = await enc(guard, owner, capTx);
    const b = await enc(guard, owner, capPeriod);
    return guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof,
       b.externalEuint64, b.inputProof, BigInt((await chainNow()) + 86400)],
      { account: owner.account },
    );
  }
  async function setup(capTx = 50n * USD, capPeriod = 120n * USD, vault = 1000n * USD) {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    if (vault > 0n) {
      const dep = await enc(token, owner, vault);
      await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    }
    await setPolicy(guard, router, capTx, capPeriod);
    return { token, guard };
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return fhevm.helpers.decryptBool({
      ebool: await guard.read.lastResult([who.account.address]),
      contractAddress: guard.address, userAddress: owner.account.address,
    });
  }
  async function bal(token: any, who: any) {
    return dec64(token, await token.read.confidentialBalanceOf([who.account.address]), who);
  }
  async function spentOf(guard: any, who: any = router) {
    return dec64(guard, (await guard.read.policyCapHandles([who.account.address]))[2], owner);
  }
  async function vaultBal(guard: any) {
    await guard.write.grantBalanceView({ account: owner.account });
    return dec64(guard, await guard.read.vaultBalance(), owner);
  }
  async function withdraw(guard: any, amount: bigint) {
    const w = await enc(guard, owner, amount);
    return guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
  }

  void it('one base unit (0.000001) passes and is accounted exactly', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 1n), true);
    assert.equal(await bal(token, router), 1n);
    assert.equal(await spentOf(guard), 1n);
    assert.equal(await vaultBal(guard), 1000n * USD - 1n);
  });

  void it('cap minus one base unit passes', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 50n * USD - 1n), true);
    assert.equal(await bal(token, router), 50n * USD - 1n);
  });

  void it('twice the per-tx cap blocked; spent, balances, lastTransferred invariant', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 100n * USD), false);
    assert.equal(await bal(token, router), 0n);
    assert.equal(await spentOf(guard), 0n);
    assert.equal(await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n);
    assert.equal(await vaultBal(guard), 1000n * USD);
  });

  void it('amount equal to whole vault but over cap moves zero, never partial', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 1000n * USD), false);
    assert.equal(await bal(token, router), 0n);
    assert.equal(await vaultBal(guard), 1000n * USD);
  });

  void it('caps above vault: spend exactly the vault passes, next base unit blocks', async function () {
    const { token, guard } = await setup(2000n * USD, 2000n * USD);
    assert.equal(await spend(guard, router, 1000n * USD), true);
    assert.equal(await bal(token, router), 1000n * USD);
    assert.equal(await spend(guard, router, 1n), false);
    assert.equal(await spentOf(guard), 1000n * USD);
  });

  void it('spend above vault within caps settles zero, not a partial fill', async function () {
    const { token, guard } = await setup(2000n * USD, 2000n * USD);
    assert.equal(await spend(guard, router, 1001n * USD), false);
    assert.equal(await bal(token, router), 0n);
    assert.equal(await vaultBal(guard), 1000n * USD);
  });

  void it('zero per-tx cap: one base unit blocked, zero amount passes', async function () {
    const { token, guard } = await setup(0n, 120n * USD);
    assert.equal(await spend(guard, router, 1n), false);
    assert.equal(await spend(guard, router, 0n), true);
    assert.equal(await bal(token, router), 0n);
  });

  void it('zero period cap: one base unit blocked, zero amount passes', async function () {
    const { token, guard } = await setup(50n * USD, 0n);
    assert.equal(await spend(guard, router, 1n), false);
    assert.equal(await spend(guard, router, 0n), true);
    assert.equal(await bal(token, router), 0n);
  });

  void it('both caps zero: policy exists but nothing can move', async function () {
    const { guard } = await setup(0n, 0n);
    // Policy exists (spend below settles zero instead of reverting
    // NoPolicy) with both caps encrypted-zero; owner decrypts the
    // v11 encrypted policy state.
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], owner), 0n);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[1], owner), 0n);
    assert.equal(
      await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), false,
    );
    assert.equal(
      await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[4], owner), 0n,
    );
    assert.ok(
      (await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[0], owner))
        > BigInt(await chainNow()),
    );
    const periodStart = await dec64(
      guard, (await guard.read.policyStateHandles([router.account.address]))[5], owner,
    );
    assert.ok(periodStart > 0n && periodStart <= BigInt(await chainNow()));
    assert.equal(await spend(guard, router, 1n), false);
    assert.equal(await spentOf(guard), 0n);
  });

  void it('per-tx cap above period cap: period cap is the binding limit', async function () {
    const { token, guard } = await setup(100n * USD, 50n * USD);
    assert.equal(await spend(guard, router, 80n * USD), false); // under per-tx, over period
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 1n), false);
    assert.equal(await bal(token, router), 50n * USD);
  });

  void it('uneven accumulation 49+49+22 lands exactly on period cap', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 49n * USD), true);
    assert.equal(await spend(guard, router, 49n * USD), true);
    assert.equal(await spend(guard, router, 23n * USD), false);
    assert.equal(await spend(guard, router, 22n * USD), true);
    assert.equal(await bal(token, router), 120n * USD);
  });

  void it('blocked overshoot does not consume period headroom', async function () {
    const { guard } = await setup();
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 21n * USD), false);
    assert.equal(await spentOf(guard), 100n * USD);
    assert.equal(await spend(guard, router, 20n * USD), true);
  });

  void it('blocked per-tx attempt does not consume period headroom', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 51n * USD), false);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 20n * USD), true);
    assert.equal(await bal(token, router), 120n * USD);
  });

  void it('blocked huge attempt does not poison later legitimate spends', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, MAX64), false);
    assert.equal(await spend(guard, router, 40n * USD), true);
    assert.equal(await bal(token, router), 40n * USD);
    assert.equal(await spentOf(guard), 40n * USD);
  });

  void it('deterministic 20-spend sequence matches a plaintext policy model exactly', async function () {
    const { token, guard } = await setup();
    // Fixed pseudo-random amounts in whole dollars; model applies the same
    // three checks (per-tx, period, balance) in plaintext.
    const amounts = [17, 63, 5, 50, 51, 29, 12, 44, 8, 37, 50, 1, 26, 49, 3, 50, 20, 11, 50, 2];
    let modelSpent = 0n;
    let modelBal = 1000n * USD;
    for (const a of amounts) {
      const amt = BigInt(a) * USD;
      const expect = amt <= 50n * USD && modelSpent + amt <= 120n * USD && amt <= modelBal;
      assert.equal(await spend(guard, router, amt), expect, `amount ${a}`);
      if (expect) { modelSpent += amt; modelBal -= amt; }
      assert.equal(await spentOf(guard), modelSpent, `spent after ${a}`);
    }
    assert.equal(await bal(token, router), modelSpent);
    assert.equal(await vaultBal(guard), modelBal);
  });

  void it('caps at euint64 max: full-vault spend passes without wraparound', async function () {
    const { token, guard } = await setup(MAX64, MAX64);
    assert.equal(await spend(guard, router, 1000n * USD), true);
    assert.equal(await bal(token, router), 1000n * USD);
    assert.equal(await spentOf(guard), 1000n * USD);
  });

  void it('period cap at euint64 max with normal per-tx cap accumulates safely', async function () {
    const { guard } = await setup(50n * USD, MAX64);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spentOf(guard), 100n * USD);
  });

  void it('amount 2^63 blocked under normal caps', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 1n << 63n), false);
    assert.equal(await bal(token, router), 0n);
  });

  void it('amount max-1 after prior spend cannot wrap the period check', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 10n * USD), true);
    assert.equal(await spend(guard, router, MAX64 - 1n), false);
    assert.equal(await spentOf(guard), 10n * USD);
    assert.equal(await bal(token, router), 10n * USD);
  });

  void it('withdraw zero moves nothing and keeps vault intact', async function () {
    const { token, guard } = await setup();
    await withdraw(guard, 0n);
    assert.equal(await bal(token, owner), 0n);
    assert.equal(await vaultBal(guard), 1000n * USD);
  });

  void it('withdraw exactly the whole vault empties it', async function () {
    const { token, guard } = await setup();
    await withdraw(guard, 1000n * USD);
    assert.equal(await bal(token, owner), 1000n * USD);
    assert.equal(await vaultBal(guard), 0n);
  });

  void it('withdraw from never-shielded vault is graceful zero without reverting (phase 9)', async function () {
    const { token, guard } = await setup(50n * USD, 120n * USD, 0n);
    await withdraw(guard, 10n * USD);
    // No token transfer happened: both balances stay uninitialized
    // (zero handle) instead of an OZ ERC7984ZeroBalance revert.
    const zero = `0x${'0'.repeat(64)}`;
    assert.equal(await token.read.confidentialBalanceOf([owner.account.address]), zero);
    assert.equal(await guard.read.vaultBalance(), zero);
  });

  void it('withdraw vault plus one base unit clamps to the vault balance', async function () {
    const { token, guard } = await setup();
    await withdraw(guard, 1000n * USD + 1n);
    assert.equal(await bal(token, owner), 1000n * USD);
    assert.equal(await vaultBal(guard), 0n);
  });

  void it('topping up the vault after depletion re-enables in-policy spends', async function () {
    const { token, guard } = await setup(50n * USD, 120n * USD, 30n * USD);
    assert.equal(await spend(guard, router, 50n * USD), false); // balance check
    const dep = await enc(token, owner, 100n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await bal(token, router), 50n * USD);
    void attacker;
  });
});
