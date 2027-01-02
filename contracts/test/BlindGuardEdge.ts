import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

const USD = 1_000_000n;
const ZERO = '0x0000000000000000000000000000000000000000';

void describe('BlindGuard edge cases + access control', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, router, attacker, router2] = await viem.getWalletClients();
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
  async function setup(capTx = 50n * USD, capPeriod = 120n * USD, expiryOffset = 86400) {
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);
    const dep = await enc(token, owner, 1000n * USD);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof], { account: owner.account });
    await setPolicy(guard, router, capTx, capPeriod, expiryOffset);
    return { token, guard };
  }
  async function setPolicy(guard: any, spender: any, capTx: bigint, capPeriod: bigint, expiryOffset = 86400, who: any = owner) {
    const a = await enc(guard, who, capTx);
    const b = await enc(guard, who, capPeriod);
    const expiry = BigInt(Math.floor(Date.now() / 1000) + expiryOffset);
    return guard.write.setPolicy(
      [spender.account.address, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, expiry],
      { account: who.account },
    );
  }
  async function spend(guard: any, who: any, amount: bigint) {
    const e = await enc(guard, who, amount);
    await guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: who.account });
    return fhevm.helpers.decryptBool({
      ebool: await guard.read.lastResult([who.account.address]),
      contractAddress: guard.address, userAddress: owner.account.address,
    });
  }
  async function decBool(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function bal(token: any, who: any) {
    return dec64(token, await token.read.confidentialBalanceOf([who.account.address]), who);
  }

  void it('exact per-tx cap passes; cap + 1 base unit blocked', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 50n * USD + 1n), false);
    assert.equal(await bal(token, router), 0n);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await bal(token, router), 50n * USD);
  });

  void it('zero amount spend passes moving zero, spent unchanged', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 0n), true);
    assert.equal(await bal(token, router), 0n);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n);
  });

  void it('many small spends accumulate to period cap then block', async function () {
    const { token, guard } = await setup();
    for (let i = 0; i < 12; i++) assert.equal(await spend(guard, router, 10n * USD), true);
    assert.equal(await spend(guard, router, 1n), false);
    assert.equal(await bal(token, router), 120n * USD);
  });

  void it('huge amount near euint64 max cannot wrap spent check', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 10n * USD), true);
    const huge = (1n << 64n) - 1n;
    assert.equal(await spend(guard, router, huge), false);
    assert.equal(await bal(token, router), 10n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 10n * USD);
  });

  void it('setPolicy rejects zero spender and past expiry; non-owner cannot manage policy', async function () {
    const { guard } = await setup();
    const a = await enc(guard, owner, 1n);
    const b = await enc(guard, owner, 1n);
    const future = BigInt(Math.floor(Date.now() / 1000) + 3600);
    await assert.rejects(guard.write.setPolicy(
      [ZERO, a.externalEuint64, a.inputProof, b.externalEuint64, b.inputProof, future],
      { account: owner.account },
    ));
    await assert.rejects(setPolicy(guard, router, 1n, 1n, -10));
    await assert.rejects(setPolicy(guard, attacker, 50n * USD, 120n * USD, 86400, attacker));
    await assert.rejects(guard.write.freeze([router.account.address], { account: attacker.account }));
    await assert.rejects(guard.write.unfreeze([router.account.address], { account: attacker.account }));
    await assert.rejects(guard.write.revoke([router.account.address], { account: attacker.account }));
    await assert.rejects(guard.write.freezeAll({ account: attacker.account }));
    await assert.rejects(guard.write.grantBalanceView({ account: attacker.account }));
  });

  void it('freeze settles zero (no revert), unfreeze restores without resetting spent', async function () {
    const { token, guard } = await setup();
    assert.equal(await spend(guard, router, 40n * USD), true);
    await guard.write.freeze([router.account.address], { account: owner.account });
    assert.equal(
      await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), true,
    );
    // v11: frozen spend settles exactly zero, lastResult false.
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n,
    );
    assert.equal(await bal(token, router), 40n * USD);
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(
      await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), false,
    );
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 40n * USD);
    assert.equal(await spend(guard, router, 50n * USD), true); // 90 total
    assert.equal(await spend(guard, router, 31n * USD), false); // period cap intact
  });

  void it('freezeAll settles zero for everyone (no revert); unfreezeAll restores', async function () {
    const { token, guard } = await setup();
    await guard.write.freezeAll({ account: owner.account });
    assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], owner), true);
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n,
    );
    assert.equal(await bal(token, router), 0n);
    await guard.write.unfreezeAll({ account: owner.account });
    assert.equal(await decBool(guard, (await guard.read.globalHandles())[3], owner), false);
    assert.equal(await spend(guard, router, 1n * USD), true);
  });

  void it('revoke blocks; re-policy + explicit unfreeze reactivates with fresh spent (phase 9)', async function () {
    const { guard } = await setup();
    assert.equal(await spend(guard, router, 50n * USD), true);
    await guard.write.revoke([router.account.address], { account: owner.account });
    const e = await enc(guard, router, 1n * USD);
    await assert.rejects(guard.write.requestSpend([e.externalEuint64, e.inputProof], { account: router.account }));
    await setPolicy(guard, router, 50n * USD, 120n * USD);
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n);
    // Phase 9: re-policy does not clear the revoke freeze; v11 frozen
    // spend settles exactly zero instead of reverting.
    assert.equal(
      await decBool(guard, (await guard.read.policyStateHandles([router.account.address]))[1], owner), true,
    );
    assert.equal(await spend(guard, router, 50n * USD), false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n,
    );
    await guard.write.unfreeze([router.account.address], { account: owner.account });
    assert.equal(await spend(guard, router, 50n * USD), true);
  });

  void it('second spender policy is isolated from first', async function () {
    const { token, guard } = await setup();
    await setPolicy(guard, router2, 5n * USD, 5n * USD);
    assert.equal(await spend(guard, router, 50n * USD), true);
    assert.equal(await spend(guard, router2, 6n * USD), false);
    assert.equal(await spend(guard, router2, 5n * USD), true);
    assert.equal(await bal(token, router), 50n * USD);
    assert.equal(await bal(token, router2), 5n * USD);
    await guard.write.revoke([router.account.address], { account: owner.account });
    assert.equal(await spend(guard, router2, 1n), false); // own period cap, unaffected by revoke of router
  });

  void it('spender cannot decrypt caps; owner can', async function () {
    const { guard } = await setup();
    const cap = (await guard.read.policyCapHandles([router.account.address]))[0];
    assert.equal(await dec64(guard, cap, owner), 50n * USD);
    await assert.rejects(dec64(guard, cap, router));
    await assert.rejects(dec64(guard, cap, attacker));
  });

  void it('withdraw partial then over-balance clamps to remaining (token safe-transfer)', async function () {
    const { token, guard } = await setup();
    const w1 = await enc(guard, owner, 300n * USD);
    await guard.write.withdraw([w1.externalEuint64, w1.inputProof], { account: owner.account });
    assert.equal(await bal(token, owner), 300n * USD);
    const w2 = await enc(guard, owner, 5000n * USD);
    await guard.write.withdraw([w2.externalEuint64, w2.inputProof], { account: owner.account });
    assert.equal(await bal(token, owner), 1000n * USD);
    await guard.write.grantBalanceView({ account: owner.account });
    assert.equal(await dec64(guard, await guard.read.vaultBalance(), owner), 0n);
    // Vault empty: even in-policy spend now blocks on balance check.
    assert.equal(await spend(guard, router, 1n * USD), false);
  });

  // Last: advances chain time past the policy expiry.
  void it('expired policy settles zero (no revert); re-policy restores spends', async function () {
    const { token, guard } = await setup();
    await publicClient.request({ method: 'evm_increaseTime', params: [90000] });
    await publicClient.request({ method: 'evm_mine', params: [] });
    const expiry = await dec64(guard, (await guard.read.policyStateHandles([router.account.address]))[0], owner);
    assert.ok(expiry <= BigInt(Number((await publicClient.getBlock()).timestamp)));
    // v11: expired spend settles exactly zero, lastResult false.
    assert.equal(await spend(guard, router, 1n * USD), false);
    assert.equal(
      await dec64(guard, await guard.read.lastTransferred([router.account.address]), owner), 0n,
    );
    assert.equal(await dec64(guard, (await guard.read.policyCapHandles([router.account.address]))[2], owner), 0n);
    assert.equal(await bal(token, router), 0n);
    await setPolicy(guard, router, 50n * USD, 120n * USD, 200000);
    assert.equal(await spend(guard, router, 1n * USD), true);
  });
});
