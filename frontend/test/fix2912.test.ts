import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { blindGuardAbi } from '../src/abi.ts';
import {
  BOUND_SPEND_ROUTER_ADDRESS,
  CUSDC_MOCK,
  DEFAULT_BLINDGUARD_ADDRESS,
  DEFAULT_FACTORY_ADDRESS,
  POLICY_PERIOD_SECONDS,
  assertOwnVaultForAction,
  assertReceiptSuccess,
  confirmGrantAuditorMessage,
  confirmSetPolicyMessage,
  extractTxHashes,
  storedVaultProblem,
} from '../src/pure.ts';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const live = readFileSync(new URL('../src/live.ts', import.meta.url), 'utf8');
const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const names = new Set(blindGuardAbi.filter((x: any) => x.type === 'function').map((x: any) => x.name));

describe('fix 2912 frontend', () => {
  it('(1) own vault is REQUIRED, shared vault inspect-only', () => {
    assert.match(html, /Step 2 \(REQUIRED\)/);
    assert.doesNotMatch(html, /Step 0 \(optional\)/);
    assert.throws(() => assertOwnVaultForAction('shared', 'setPolicyWithPeriod'), /REQUIRED/);
    assert.throws(() => assertOwnVaultForAction('shared', 'shield'), /trap/);
    assertOwnVaultForAction('mine', 'shield');
    assertOwnVaultForAction('shared', 'requestSpend');
  });
  it('(2) reverted receipts never pass as success', () => {
    assert.throws(() => assertReceiptSuccess({ status: 'reverted' }, 'freeze', '0xabc'), /REVERTED/);
    assert.throws(() => assertReceiptSuccess(null, 'freeze'), /REVERTED/);
    assertReceiptSuccess({ status: 'success' }, 'freeze');
    assert.deepEqual(extractTxHashes({ txHash: '0x' + 'ab'.repeat(32), nested: ['0x' + 'cd'.repeat(32)] }).length, 2);
    assert.deepEqual(extractTxHashes({ ok: true }), []);
    assert.doesNotMatch(live, /await publicClient\.waitForTransactionReceipt\(\{ hash \}\);\s*\n\s*logLive/);
  });
  it('(3) timelock execute/cancel UI + ABI', () => {
    for (const n of ['executeQueuedSetPolicy', 'executeQueuedWithdraw', 'executeQueuedGlobalCap', 'cancelQueuedActions', 'pendingPolicyEta', 'pendingWithdrawEta', 'pendingCapsEta'])
      assert.ok(names.has(n), n);
    for (const id of ['executePolicyBtn', 'executeWithdrawBtn', 'executeGlobalCapBtn', 'cancelQueuedBtn', 'queueStatusBtn']) {
      assert.ok(html.includes(`id="${id}"`), id);
      assert.ok(live.includes(`on('${id}'`), id);
    }
  });
  it('(4) auditor grant excludes balance everywhere', () => {
    const msg = confirmGrantAuditorMessage('0x1111111111111111111111111111111111111111', '0x2222222222222222222222222222222222222222', 2000000000n);
    assert.match(msg, /includeBalance=false/);
    assert.match(msg, /NO vault balance/);
    assert.match(live, /grantAuditorScoped', \[auditor, spender, expiry, false\]/);
    assert.doesNotMatch(live, /Auditor read-only view\\nVault balance/);
  });
  it('(5) no one-time key generation in UI', () => {
    assert.doesNotMatch(live, /generatePrivateKey|privateKeyToAccount/);
    assert.match(html, /no keys generated/);
  });
  it('(6) .env.example points at v12', () => {
    assert.ok(env.includes(DEFAULT_BLINDGUARD_ADDRESS));
    assert.ok(env.includes(DEFAULT_FACTORY_ADDRESS));
    assert.ok(env.includes(BOUND_SPEND_ROUTER_ADDRESS));
    assert.ok(env.includes(`VITE_FACTORY_ADDRESS=${DEFAULT_FACTORY_ADDRESS}`));
    assert.doesNotMatch(env, /0x13dc3aAF|0xc11d04f9|VaultCreated/);
  });
  it('(7) $120 cap uses period-aware functions', () => {
    assert.equal(POLICY_PERIOD_SECONDS, 86400);
    for (const n of ['setPolicyWithPeriod', 'queueSetPolicyWithPeriod']) assert.ok(names.has(n), n);
    assert.match(live, /writeGuard\('setPolicyWithPeriod'/);
    assert.match(live, /writeGuard\('queueSetPolicyWithPeriod'/);
    assert.doesNotMatch(live, /writeGuard\('setPolicy',|writeGuard\('queueSetPolicy',/);
    assert.match(confirmSetPolicyMessage('0x2222222222222222222222222222222222222222', 50_000000n, 120_000000n, 2000000000n), /86400s period/);
  });
  it('(8) stored vault re-verification', () => {
    const base = { code: '0x6000', token: CUSDC_MOCK, owner: '0x1111111111111111111111111111111111111111', storedOwner: '0x1111111111111111111111111111111111111111', factoryVaults: ['0x2222222222222222222222222222222222222222'], vault: '0x2222222222222222222222222222222222222222' };
    assert.equal(storedVaultProblem(base), null);
    assert.match(storedVaultProblem({ ...base, code: '0x' })!, /no contract code/);
    assert.match(storedVaultProblem({ ...base, token: base.vault })!, /token\(\)/);
    assert.match(storedVaultProblem({ ...base, owner: base.vault })!, /owner\(\)/);
    assert.match(storedVaultProblem({ ...base, factoryVaults: [] })!, /factory does not list/);
    assert.match(live, /verifyStoredVault/);
  });
});
