import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

// Amounts are ERC-7984 token base units (cUSDCMock has 6 decimals).
const USD = 1_000_000n;

void describe('BlindGuard (ERC-7984 settlement)', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker] = await viem.getWalletClients();

  async function enc(contract: any, user: any, value: bigint) {
    return fhevm.helpers.encryptUint64({
      value,
      contractAddress: contract.address,
      userAddress: user.account.address,
    });
  }
  async function dec64(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress: contract.address,
      userAddress: user.account.address,
    });
  }

  async function setup() {
    // Local ERC-7984 test double; live deployment settles in the real
    // cUSDCMock on BSC testnet (see README for verified addresses).
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);

    // Shield $1,000 into the vault (mock mint stands in for wrap()).
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], {
      account: owner.account,
    });

    const capTx = await enc(guard, owner, 50n * USD); // $50 per tx, encrypted
    const capPeriod = await enc(guard, owner, 120n * USD); // $120 per period
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 86400);
    await guard.write.setPolicy(
      [
        router.account.address,
        capTx.externalEuint64,
        capTx.inputProof,
        capPeriod.externalEuint64,
        capPeriod.inputProof,
        expiry,
      ],
      { account: owner.account },
    );
    return { token, guard };
  }

  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return fhevm.helpers.decryptBool({
      ebool: await guard.read.lastResult([who.account.address]),
      contractAddress: guard.address,
      userAddress: owner.account.address,
    });
  }

  async function decBool(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function tokenBalance(token: any, who: any) {
    return dec64(token, await token.read.confidentialBalanceOf([who.account.address]), who);
  }

  void it('legit spend settles real ERC-7984 tokens; Butter drain moves zero', async function () {
    const { token, guard } = await setup();

    // Owner can decrypt own policy; caps are encrypted onchain.
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[0], owner), 50n * USD);
    await guard.write.grantBalanceView({ account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 1000n * USD);

    // Legitimate $40 swap under the encrypted cap: tokens actually move.
    assert.equal(await spend(guard, router, 40n * USD), true);
    assert.equal(await tokenBalance(token, router), 40n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner),
      40n * USD,
    );

    // Butter-style: compromised router tries to drain $900 in one pull.
    // Blocked: zero tokens move, spent/balance unchanged, nothing leaks.
    assert.equal(await spend(guard, router, 900n * USD), false);
    assert.equal(await tokenBalance(token, router), 40n * USD);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner),
      0n,
    );
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    await guard.write.grantBalanceView({ account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 960n * USD);
  });

  void it('period cap stops slow-drain probing under the per-tx cap', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router, 50n * USD), true);
    // $100 spent; another $50 would exceed the encrypted $120 period cap.
    assert.equal(await spend(guard, router, 50n * USD), false);
    assert.equal(await spend(guard, router, 20n * USD), true); // exactly at cap
    assert.equal(await spend(guard, router, 1n * USD), false); // period exhausted
    assert.equal(await tokenBalance(token, router), 120n * USD);
    await guard.write.grantBalanceView({ account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 880n * USD);
  });

  void it('non-whitelisted attacker reverts; freeze settles zero; revoke reverts (NoPolicy)', async function () {
    const { token, guard } = await setup();
    const e = await enc(guard, attacker, 1n * USD);
    await assert.rejects(
      guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: attacker.account }),
    );
    await guard.write.freeze([router.account.address], { account: owner.account });
    // v11: frozen spend does not revert; it settles exactly zero.
    assert.equal(
      await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), true,
    );
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n,
    );
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n);
    assert.equal(await tokenBalance(token, router), 0n);
    await guard.write.revoke([router.account.address], { account: owner.account });
    // Revoked = no active policy: spend reverts again (NoPolicy).
    const e3 = await enc(guard, router, 1n * USD);
    await assert.rejects(
      guard.write.requestSpend([e3.externalEuint64, e3.inputProof], { account: router.account }),
    );
  });

  void it('owner withdraw settles tokens back to owner; non-owner cannot', async function () {
    const { token, guard } = await setup();
    const e = await enc(guard, attacker, 10n * USD);
    await assert.rejects(
      guard.write.withdraw([e.externalEuint64, e.inputProof], { account: attacker.account }),
    );
    const w = await enc(guard, owner, 250n * USD);
    await guard.write.withdraw([w.externalEuint64, w.inputProof], { account: owner.account });
    assert.equal(await tokenBalance(token, owner), 250n * USD);
    await guard.write.grantBalanceView({ account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 750n * USD);
  });
});
