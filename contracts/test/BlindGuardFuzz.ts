import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

// ---------------------------------------------------------------------------
// BlindGuard property / sequence fuzzing (phase 6).
//
// A seeded PRNG drives random interleavings of setPolicy / requestSpend /
// freeze / unfreeze / freezeAll / revoke / withdraw / top-up mint /
// auditor grant+revoke+refresh / time jumps / attacker calls against a
// plaintext model of the vault. After EVERY operation the model is checked
// against decrypted onchain state:
//
//   I1  spent[spender] <= capPeriod[spender]            (per policy epoch)
//   I2  vault == shielded + topUps - passedSpends - withdrawals
//   I3  a blocked spend (cap, frozen, frozenAll — v11: encrypted state,
//       settles exactly 0, never a distinct revert) moves exactly 0 and
//       changes neither spent nor vault
//   I4  lastTransferred == model transferred amount for the last spend,
//       and lastResult == model pass/fail
//   I5  an auditor can decrypt the CURRENT spent/balance handle iff that
//       handle was shared while the auditor was active+unexpired in scope
//       (ACL grants on old handles persist — documented limitation)
//   I6  encrypted-value paths never revert: an active spend always lands
//       (settling full amount or exactly zero, frozen/frozenAll included);
//       only NoPolicy (inactive/revoked/unknown) reverts in this model
//
// Reproduce:  FUZZ_SEED=<n> FUZZ_OPS=<n> npx hardhat test test/BlindGuardFuzz.ts
// Defaults are sized for the normal suite; evidence runs raise FUZZ_OPS.
// ---------------------------------------------------------------------------

const USD = 1_000_000n;
const U64MAX = (1n << 64n) - 1n;
const BASE_SEED = Number(process.env.FUZZ_SEED ?? 20261227);
const OPS = Number(process.env.FUZZ_OPS ?? 150);
const SEEDS = Number(process.env.FUZZ_SEEDS ?? 3);

// mulberry32 — tiny deterministic PRNG, seed recorded in test names/output.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

void describe('BlindGuard fuzz (seeded sequence vs plaintext model)', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const wallets = await viem.getWalletClients();
  const [owner, s1, s2, s3, a1, a2, a3, attacker] = wallets;
  const spenders = [s1, s2, s3];
  const auditors = [a1, a2, a3];
  const publicClient: any = await viem.getPublicClient();

  async function enc(contract: any, user: any, value: bigint) {
    return fhevm.helpers.encryptUint64({
      value, contractAddress: contract.address, userAddress: user.account.address,
    });
  }
  async function dec64(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptUint64({
      euint64: handle, contractAddress: contract.address,
      userAddress: user.account.address,
    });
  }
  async function decBool(contract: any, handle: any, user: any) {
    return fhevm.helpers.decryptBool({
      ebool: handle, contractAddress: contract.address,
      userAddress: user.account.address,
    });
  }
  async function chainNow() {
    return Number((await publicClient.getBlock()).timestamp);
  }

  interface PolicyModel {
    active: boolean; frozen: boolean; capTx: bigint; capPeriod: bigint;
    spent: bigint; balance: bigint; spentVersion: number;
  }
  interface AuditorModel {
    active: boolean; expiry: number; scope: number; // spender index
    sharedSpentVersion: number; sharedBalanceVersion: number;
  }

  async function runFuzz(seed: number, ops: number) {
    const rand = rng(seed);
    const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
    const token: any = await viem.deployContract('MockERC7984');
    const guard: any = await viem.deployContract('BlindGuard', [token.address, '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000000', false]);

    let vault = 1000n * USD;
    let balanceVersion = 0;
    let frozenAll = false;
    let now = await chainNow();
    const dep = await enc(token, owner, vault);
    await token.write.mint([guard.address, dep.externalEuint64, dep.inputProof],
      { account: owner.account });
    balanceVersion++;

    const policies: PolicyModel[] = spenders.map(() => ({
      active: false, frozen: false, capTx: 0n, capPeriod: 0n,
      spent: 0n, balance: 0n, spentVersion: 0,
    }));
    const auds: AuditorModel[] = auditors.map(() => ({
      active: false, expiry: 0, scope: -1,
      sharedSpentVersion: -1, sharedBalanceVersion: -1,
    }));
    let ownerBalance = 0n;
    const stats = { spend: 0, passed: 0, blocked: 0, reverted: 0, policy: 0,
      withdraw: 0, topup: 0, auditor: 0, freeze: 0, probe: 0, attacker: 0 };

    const audLive = (a: AuditorModel) => a.active && a.expiry > now;
    // _shareWithAuditors / _shareBalanceWithAuditors: every live auditor
    // gets the fresh balance handle; caps/spent only within scope.
    function shareHandles(spenderIdx: number | null) {
      for (const a of auds) {
        if (!audLive(a)) continue;
        a.sharedBalanceVersion = balanceVersion;
        if (spenderIdx !== null && a.scope === spenderIdx) {
          a.sharedSpentVersion = policies[spenderIdx].spentVersion;
        }
      }
    }
    async function checkVault(where: string) {
      // Owner view of the current balance handle is only forwarded on
      // spend/setPolicy/withdraw; grant explicitly (owner-only, no state
      // change to balances/policies, does not share with auditors).
      await guard.write.grantBalanceView({ account: owner.account });
      const bal = await dec64(guard, await guard.read.vaultBalance(), owner);
      assert.equal(bal, vault, `I2 vault mismatch after ${where} (seed ${seed})`);
    }
    async function checkSpent(i: number, where: string) {
      const p = policies[i];
      if (!p.active) return;
      const spent = await dec64(guard,
        (await guard.read.policyCapHandles([spenders[i].account.address]))[2], owner);
      assert.equal(spent, p.spent, `spent[${i}] mismatch after ${where}`);
      assert.ok(spent <= p.capPeriod, `I1 spent>capPeriod after ${where}`);
    }

    function amountPool(i: number): bigint[] {
      const p = policies[i];
      const remaining = p.capPeriod > p.spent ? p.capPeriod - p.spent : 0n;
      return [
        0n, 1n, 2n, USD - 1n, USD, 7n * USD, 49n * USD, 50n * USD, 51n * USD,
        p.capTx, p.capTx + 1n, p.capTx > 0n ? p.capTx - 1n : 0n,
        remaining, remaining + 1n, vault, vault + 1n,
        900n * USD, 2000n * USD, 1n << 63n, U64MAX, U64MAX - 1n,
        BigInt(Math.floor(rand() * 300)) * USD + BigInt(Math.floor(rand() * 1_000_000)),
        BigInt(Math.floor(rand() * 2 ** 53)),
      ].map((v) => (v > U64MAX ? U64MAX : v));
    }
    function capPool(): bigint[] {
      return [0n, 1n, USD, 10n * USD, 50n * USD, 120n * USD, 500n * USD,
        100_000n * USD, 1n << 63n, U64MAX,
        BigInt(Math.floor(rand() * 200)) * USD];
    }

    async function doSetPolicy(i: number) {
      const capTx = pick(capPool());
      const capPeriod = pick(capPool());
      const a = await enc(guard, owner, capTx);
      const b = await enc(guard, owner, capPeriod);
      await guard.write.setPolicy(
        [spenders[i].account.address, a.externalEuint64, a.inputProof,
         b.externalEuint64, b.inputProof, BigInt(now + 10 * 365 * 86400)],
        { account: owner.account });
      const p = policies[i];
      p.active = true; /* phase 9: re-policy preserves frozen */ p.capTx = capTx;
      p.capPeriod = capPeriod; p.spent = 0n; p.spentVersion++;
      shareHandles(i); // balance handle unchanged, re-shared; spent in scope
      stats.policy++;
      await checkSpent(i, 'setPolicy');
    }

    async function doSpend(i: number) {
      const p = policies[i];
      const amt = pick(amountPool(i));
      const e = await enc(guard, spenders[i], amt);
      // v11: frozen/frozenAll are encrypted checks folded into the
      // settle amount — they land as exactly-zero blocks, not reverts.
      const expectRevert = !p.active;
      stats.spend++;
      if (expectRevert) {
        await assert.rejects(guard.write.requestSpend(
          [e.externalEuint64, e.inputProof], { account: spenders[i].account }));
        stats.reverted++;
        await checkVault('reverted spend');
        return;
      }
      const pass = !p.frozen && !frozenAll && amt <= p.capTx &&
        p.spent <= p.capPeriod && amt <= p.capPeriod - p.spent && amt <= vault;
      const vaultBefore = vault;
      const spentBefore = p.spent;
      // I6: must not revert whatever the encrypted amount is.
      await guard.write.requestSpend([e.externalEuint64, e.inputProof],
        { account: spenders[i].account });
      const moved = pass ? amt : 0n;
      if (pass) { p.spent += amt; p.balance += amt; vault -= amt; stats.passed++; }
      else stats.blocked++;
      p.spentVersion++; balanceVersion++;
      shareHandles(i);
      const last = await dec64(guard,
        await guard.read.lastTransferred([spenders[i].account.address]), owner);
      assert.equal(last, moved, `I4 lastTransferred seed ${seed}`);
      assert.equal(await decBool(guard,
        await guard.read.lastResult([spenders[i].account.address]), owner),
        pass, `I4 lastResult seed ${seed}`);
      if (!pass) {
        assert.equal(vault, vaultBefore, 'I3 blocked spend changed vault');
        assert.equal(p.spent, spentBefore, 'I3 blocked spend changed spent');
      }
      await checkSpent(i, 'spend');
      await checkVault('spend');
    }

    for (let step = 0; step < ops; step++) {
      const roll = rand();
      const i = Math.floor(rand() * spenders.length);
      if (roll < 0.42) {
        await doSpend(i);
      } else if (roll < 0.54) {
        await doSetPolicy(i);
      } else if (roll < 0.62) { // freeze family / revoke
        const kind = pick(['freeze', 'unfreeze', 'freezeAll', 'unfreezeAll', 'revoke']);
        stats.freeze++;
        if (kind === 'freeze') {
          await guard.write.freeze([spenders[i].account.address], { account: owner.account });
          policies[i].frozen = true;
        } else if (kind === 'unfreeze') {
          await guard.write.unfreeze([spenders[i].account.address], { account: owner.account });
          policies[i].frozen = false;
        } else if (kind === 'freezeAll') {
          await guard.write.freezeAll({ account: owner.account }); frozenAll = true;
        } else if (kind === 'unfreezeAll') {
          await guard.write.unfreezeAll({ account: owner.account }); frozenAll = false;
        } else {
          await guard.write.revoke([spenders[i].account.address], { account: owner.account });
          policies[i].active = false; policies[i].frozen = true;
        }
        await checkVault(kind);
      } else if (roll < 0.70) { // owner withdraw (partial-clamp semantics)
        const amt = pick(amountPool(i));
        const e = await enc(guard, owner, amt);
        await guard.write.withdraw([e.externalEuint64, e.inputProof],
          { account: owner.account });
        const moved = amt <= vault ? amt : vault;
        vault -= moved; ownerBalance += moved; balanceVersion++;
        shareHandles(null);
        stats.withdraw++;
        await checkVault('withdraw');
      } else if (roll < 0.76) { // top-up shield (mint mock; no auditor share)
        const amt = BigInt(Math.floor(rand() * 500)) * USD;
        const e = await enc(token, owner, amt);
        await token.write.mint([guard.address, e.externalEuint64, e.inputProof],
          { account: owner.account });
        vault += amt; balanceVersion++;
        stats.topup++;
        await checkVault('topup');
      } else if (roll < 0.88) { // auditor grant / revoke / refresh
        const j = Math.floor(rand() * auditors.length);
        const a = auds[j];
        const kind = pick(['grant', 'grant', 'revoke', 'refresh']);
        stats.auditor++;
        if (kind === 'grant') {
          const scope = Math.floor(rand() * spenders.length);
          const ttl = pick([3600, 86400, 7 * 86400]);
          await guard.write.grantAuditor(
            [auditors[j].account.address, spenders[scope].account.address,
             BigInt(now + ttl)], { account: owner.account });
          a.active = true; a.expiry = now + ttl; a.scope = scope;
          a.sharedBalanceVersion = balanceVersion;
          a.sharedSpentVersion = policies[scope].active
            ? policies[scope].spentVersion : -1;
        } else if (kind === 'revoke') {
          if (a.active) {
            await guard.write.revokeAuditor([auditors[j].account.address],
              { account: owner.account });
            a.active = false;
            // v10/v11: revoke auto-rotates the scoped policy handles;
            // remaining live in-scope auditors get the fresh spent
            // handle, the revoked auditor keeps only the old snapshot.
            if (a.scope >= 0 && policies[a.scope].active) {
              policies[a.scope].spentVersion++;
              shareHandles(a.scope);
            }
          } else {
            await assert.rejects(guard.write.revokeAuditor(
              [auditors[j].account.address], { account: owner.account }));
          }
        } else { // refresh
          if (audLive(a)) {
            await guard.write.refreshAuditorView([auditors[j].account.address],
              { account: auditors[j].account });
            a.sharedBalanceVersion = balanceVersion;
            if (policies[a.scope].active) {
              a.sharedSpentVersion = policies[a.scope].spentVersion;
            }
          } else {
            await assert.rejects(guard.write.refreshAuditorView(
              [auditors[j].account.address], { account: auditors[j].account }));
          }
        }
      } else if (roll < 0.93) { // auditor decrypt probe (I5)
        const j = Math.floor(rand() * auditors.length);
        const a = auds[j];
        stats.probe++;
        const balHandle = await guard.read.vaultBalance();
        if (a.sharedBalanceVersion === balanceVersion && balanceVersion > 0) {
          assert.equal(await dec64(guard, balHandle, auditors[j]), vault,
            `I5 auditor balance value seed ${seed}`);
        } else {
          await assert.rejects(dec64(guard, balHandle, auditors[j]),
            `I5 auditor must not decrypt unshared balance handle seed ${seed}`);
        }
        if (a.scope >= 0 && policies[a.scope].active) {
          const spentHandle = (await guard.read.policyCapHandles([spenders[a.scope].account.address]))[2];
          if (a.sharedSpentVersion === policies[a.scope].spentVersion) {
            assert.equal(await dec64(guard, spentHandle, auditors[j]),
              policies[a.scope].spent, `I5 auditor spent value seed ${seed}`);
          } else {
            await assert.rejects(dec64(guard, spentHandle, auditors[j]),
              `I5 auditor must not decrypt unshared spent handle seed ${seed}`);
          }
        }
      } else if (roll < 0.97) { // attacker: no policy, no management rights
        stats.attacker++;
        const e = await enc(guard, attacker, pick(amountPool(i)));
        await assert.rejects(guard.write.requestSpend(
          [e.externalEuint64, e.inputProof], { account: attacker.account }));
        await assert.rejects(guard.write.freeze(
          [spenders[i].account.address], { account: attacker.account }));
        await checkVault('attacker');
      } else { // time jump (auditor expiries may lapse)
        await publicClient.request({ method: 'evm_increaseTime', params: [3600] });
        await publicClient.request({ method: 'evm_mine', params: [] });
        now = await chainNow();
      }
      if (step % 50 === 49) { // periodic full reconciliation
        await checkVault('periodic');
        for (let k = 0; k < spenders.length; k++) {
          await checkSpent(k, 'periodic');
          if (policies[k].balance > 0n) {
            assert.equal(
              await dec64(token,
                await token.read.confidentialBalanceOf([spenders[k].account.address]),
                spenders[k]),
              policies[k].balance, `spender balance[${k}] seed ${seed}`);
          }
        }
        if (ownerBalance > 0n) {
          assert.equal(
            await dec64(token,
              await token.read.confidentialBalanceOf([owner.account.address]), owner),
            ownerBalance, `owner balance seed ${seed}`);
        }
      }
    }
    console.log(`fuzz seed=${seed} ops=${ops} stats=${JSON.stringify(stats)} ` +
      `finalVault=${vault} ownerBal=${ownerBalance}`);
    return stats;
  }

  for (let k = 0; k < SEEDS; k++) {
    const seed = BASE_SEED + k;
    void it(`seed ${seed}: ${OPS} random ops vs plaintext model`, async function () {
      await runFuzz(seed, OPS);
    });
  }
});
