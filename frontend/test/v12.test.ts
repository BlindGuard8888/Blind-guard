import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { blindGuardAbi, blindGuardFactoryAbi } from '../src/abi.ts';
import {
  BOUND_SPEND_ROUTER_ADDRESS,
  DEFAULT_BLINDGUARD_ADDRESS,
  DEFAULT_FACTORY_ADDRESS,
  SHARED_VAULT_GUARDIAN,
  SHARED_VAULT_OWNER_MULTISIG,
  ZERO_ADDRESS,
  assertOwnVaultForAction,
  buildSensitiveAction,
  confirmSensitiveActionMessage,
  parseSensitiveAction,
  sensitiveActionLabel,
  serializeSensitiveAction,
} from '../src/pure.ts';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const live = readFileSync(new URL('../src/live.ts', import.meta.url), 'utf8');
const config = readFileSync(new URL('../src/config.ts', import.meta.url), 'utf8');
const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const gitignore = readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8');
const SPENDER = '0x1111111111111111111111111111111111111111';
const AUDITOR = '0x2222222222222222222222222222222222222222';
const TARGET = '0x3333333333333333333333333333333333333333';

describe('v12 defaults (deployment-v12.json)', () => {
  it('vault/factory/router/multisig/guardian are the v12 addresses', () => {
    assert.equal(DEFAULT_BLINDGUARD_ADDRESS, '0x107f59483Dd816CFa36797527704c74c22373F61');
    assert.equal(DEFAULT_FACTORY_ADDRESS, '0x11c5fabe3f31b3549d8a90a857c90986b712f096');
    assert.equal(BOUND_SPEND_ROUTER_ADDRESS, '0x229ed252d54412139d37bc2ecc106c94acbdf4e9');
    assert.equal(SHARED_VAULT_OWNER_MULTISIG, '0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c');
    assert.equal(SHARED_VAULT_GUARDIAN, '0xEA3b9aeFb4B682C0b875BDeE97D08628A1a6A05e');
  });
  it('no v11 default address remains in src/env/index', () => {
    for (const s of [html, live, config, env])
      assert.doesNotMatch(s, /c6D85CF770e5b375195424330973A3DeD1e503A5|7caa0de012b60c36b1469467f8658f32ded56bea|fe5cd866ef7b6020320115786e486a32e651062f|2cb12284d238b6ae3f29d91a7baa2c19ec83c1a9/i);
    for (const a of [DEFAULT_BLINDGUARD_ADDRESS, DEFAULT_FACTORY_ADDRESS,
      BOUND_SPEND_ROUTER_ADDRESS, SHARED_VAULT_OWNER_MULTISIG, SHARED_VAULT_GUARDIAN])
      assert.ok(env.includes(a), a);
    assert.ok(config.includes('DEFAULT_BLINDGUARD_V12_ADDRESS'));
  });
  it('.gitignore excludes .v12/ and wallets.json', () => {
    assert.match(gitignore, /^\.v12\/$/m);
    assert.match(gitignore, /wallets\.json/);
  });
});

describe('v12 sensitive-action queue', () => {
  it('ABI has queue/execute + factory allowedToken', () => {
    const names = blindGuardAbi.filter((x: any) => x.type === 'function').map((x: any) => x.name);
    assert.ok(names.includes('queueSensitiveAction' as never));
    assert.ok(names.includes('executeQueuedSensitiveAction' as never));
    const fac = blindGuardFactoryAbi.filter((x: any) => x.type === 'function').map((x: any) => x.name);
    assert.deepEqual([...fac].sort(), ['allowedToken', 'createVault', 'createVaultWithGuardian', 'vaultsOfPage']);
  });
  it('buildSensitiveAction zeroes unused fields per kind', () => {
    assert.deepEqual(buildSensitiveAction(3, { spender: SPENDER }),
      { kind: 3, a: SPENDER, b: ZERO_ADDRESS, c: ZERO_ADDRESS, expiry: 0n, flag: false });
    assert.deepEqual(buildSensitiveAction(4, {}),
      { kind: 4, a: ZERO_ADDRESS, b: ZERO_ADDRESS, c: ZERO_ADDRESS, expiry: 0n, flag: false });
    assert.deepEqual(buildSensitiveAction(5, { auditor: AUDITOR, spender: SPENDER, expiry: 2000000000n }),
      { kind: 5, a: AUDITOR, b: SPENDER, c: ZERO_ADDRESS, expiry: 2000000000n, flag: false });
    assert.equal(buildSensitiveAction(6, {}).a, ZERO_ADDRESS); // remove guardian
    assert.equal(buildSensitiveAction(7, { target: TARGET }).a, TARGET);
    assert.throws(() => buildSensitiveAction(2, { spender: SPENDER }), /Invalid sensitive/);
    assert.throws(() => buildSensitiveAction(5, { auditor: AUDITOR, spender: SPENDER }), /expiry/);
    assert.throws(() => buildSensitiveAction(7, { target: ZERO_ADDRESS }), /zero address/);
    assert.equal(sensitiveActionLabel(1), 'clearBoundPolicy');
  });
  it('confirm copy is honest: queue changes nothing, no true cancel', () => {
    const p = buildSensitiveAction(3, { spender: SPENDER });
    assert.match(confirmSensitiveActionMessage(p, 'queue', 3600n), /NOTHING changes yet/);
    assert.match(confirmSensitiveActionMessage(p, 'cancel'), /NO onchain cancel/);
    assert.match(confirmSensitiveActionMessage(p, 'cancel'), /cancelQueuedActions does not clear/);
  });
  it('stored queue params round-trip only for same vault+kind', () => {
    const p = buildSensitiveAction(5, { auditor: AUDITOR, spender: SPENDER, expiry: 2000000000n });
    const raw = serializeSensitiveAction(DEFAULT_BLINDGUARD_ADDRESS, p, '2026-12-29T00:00:00.000Z');
    assert.deepEqual(parseSensitiveAction(raw, DEFAULT_BLINDGUARD_ADDRESS, 5), p);
    assert.equal(parseSensitiveAction(raw, TARGET, 5), null);
    assert.equal(parseSensitiveAction(raw, DEFAULT_BLINDGUARD_ADDRESS, 3), null);
    assert.equal(parseSensitiveAction('nope', DEFAULT_BLINDGUARD_ADDRESS, 5), null);
  });
  it('UI buttons exist and are wired; owner-only on shared vault', () => {
    for (const id of ['sensitiveKind', 'sensitiveTargetInput', 'queueSensitiveBtn',
      'executeSensitiveBtn', 'cancelSensitiveBtn']) {
      assert.ok(html.includes(`id="${id}"`), id);
    }
    for (const id of ['queueSensitiveBtn', 'executeSensitiveBtn', 'cancelSensitiveBtn'])
      assert.ok(live.includes(`on('${id}'`), id);
    assert.match(html, /no onchain cancel/i);
    assert.throws(() => assertOwnVaultForAction('shared', 'queueSensitiveAction'), /inspect-only/);
    assert.throws(() => assertOwnVaultForAction('shared', 'executeQueuedSensitiveAction'), /inspect-only/);
    assertOwnVaultForAction('mine', 'queueSensitiveAction');
  });
  it('unfreeze/grant route through the queue under a timelock', () => {
    assert.match(live, /buildSensitiveAction\(3, \{ spender \}\)/);
    assert.match(live, /buildSensitiveAction\(5, \{ auditor, spender, expiry \}\)/);
    assert.match(live, /keccak256\(encodeAbiParameters/);
  });
});
