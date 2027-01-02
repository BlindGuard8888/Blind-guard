// "Deploy my BlindGuard" pure logic: factory config validation,
// vault rediscovery via vaultsOfPage, persisted my-vault record, active-vault choice.
// DOM/wallet handling in live.ts is not covered (no browser harness).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CHAIN_ID,
  CUSDC_MOCK,
  DEFAULT_BLINDGUARD_ADDRESS,
  FACTORY_NOT_CONFIGURED_HELP,
  MY_VAULT_STORAGE_KEY,
  ZERO_ADDRESS,
  confirmCreateVaultMessage,
  isZeroAddress,
  parseMyVault,
  pickLatestVault,
  ephemeralIdentityWarning,
  resolveFactoryAddress,
  selectActiveVault,
  serializeMyVault,
  type MyVaultRecord,
} from '../src/pure.ts';
import { blindGuardFactoryAbi } from '../src/abi.ts';

const FACTORY = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const VAULT = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const OWNER = '0xcccccccccccccccccccccccccccccccccccccccc';
const OTHER = '0xdddddddddddddddddddddddddddddddddddddddd';

describe('resolveFactoryAddress (VITE_FACTORY_ADDRESS)', () => {
  test('unset/blank = disabled, no error (the shipped default)', () => {
    for (const v of [undefined, null, '', '   ']) {
      assert.deepEqual(resolveFactoryAddress(v), {
        address: null, configured: false, error: null,
      });
    }
  });
  test('valid address (trimmed) = configured', () => {
    assert.deepEqual(resolveFactoryAddress(`  ${FACTORY} `), {
      address: FACTORY, configured: true, error: null,
    });
  });
  test('malformed non-blank = loud config error, still disabled', () => {
    const r = resolveFactoryAddress('0x1234');
    assert.equal(r.configured, false);
    assert.equal(r.address, null);
    assert.match(r.error!, /VITE_FACTORY_ADDRESS/);
    assert.match(r.error!, /not a valid address/);
  });
  test('zero address = config error, still disabled', () => {
    const r = resolveFactoryAddress(ZERO_ADDRESS);
    assert.equal(r.configured, false);
    assert.match(r.error!, /zero address/);
  });
  test('help text states no bytecode + operator setup steps', () => {
    assert.match(FACTORY_NOT_CONFIGURED_HELP, /no BlindGuard bytecode/);
    assert.match(FACTORY_NOT_CONFIGURED_HELP, /createVaultWithGuardian\(address token, address guardian\)/);
    assert.match(FACTORY_NOT_CONFIGURED_HELP, /VITE_FACTORY_ADDRESS=0x/);
  });
});

describe('blindGuardFactoryAbi', () => {
  test('createVaultWithGuardian(address,address) returns address, nonpayable', () => {
    const fn = blindGuardFactoryAbi.find((x: any) => x.type === 'function' && x.name === 'createVaultWithGuardian') as any;
    assert.equal(fn.name, 'createVaultWithGuardian');
    assert.equal(fn.stateMutability, 'nonpayable');
    assert.deepEqual(fn.inputs.map((i: any) => `${i.name}:${i.type}`), ['token:address', 'guardian:address']);
    assert.deepEqual(fn.outputs.map((o: any) => o.type), ['address']);
  });
  test('factory event is generic Activity(timestamp), no addresses', () => {
    const ev = blindGuardFactoryAbi.find((x) => x.type === 'event') as any;
    assert.equal(ev.name, 'Activity');
    assert.deepEqual(ev.inputs.map((i: any) => `${i.name}:${i.type}`), ['timestamp:uint256']);
  });
});

describe('pickLatestVault (v11 rediscovery)', () => {
  test('newest vault in page wins', () => {
    assert.equal(pickLatestVault([OTHER, VAULT]), VAULT);
    assert.equal(pickLatestVault([VAULT]), VAULT);
  });
  test('empty/malformed/zero -> null', () => {
    assert.equal(pickLatestVault([]), null);
    assert.equal(pickLatestVault(null), null);
    assert.equal(pickLatestVault([ZERO_ADDRESS]), null);
    assert.equal(pickLatestVault(['0x123']), null);
  });
});

describe('ephemeralIdentityWarning (v11 one-time identity)', () => {
  test('distinct spender/recipient produces honest warning', () => {
    const w = ephemeralIdentityWarning(OWNER, VAULT);
    assert.match(w, /minimized, not erased/);
    assert.match(w, /no longer generates one-time keys/);
    assert.match(w, /unrecoverable/);
  });
  test('same address rejected', () => {
    assert.throws(() => ephemeralIdentityWarning(OWNER, OWNER.toUpperCase().replace('0X','0x')));
  });
});

describe('my-vault persistence + active selection', () => {
  const record: MyVaultRecord = {
    vault: VAULT, owner: OWNER, factory: FACTORY, chainId: CHAIN_ID,
    txHash: '0x' + 'ab'.repeat(32), createdAt: '2026-12-27T00:00:00.000Z',
  };
  test('storage key is versioned', () =>
    assert.equal(MY_VAULT_STORAGE_KEY, 'blindguard.myVault.v1'));
  test('serialize/parse round-trip', () =>
    assert.deepEqual(parseMyVault(serializeMyVault(record)), record));
  test('garbage / wrong chain / zero vault -> null (shared fallback)', () => {
    assert.equal(parseMyVault(null), null);
    assert.equal(parseMyVault(''), null);
    assert.equal(parseMyVault('not json'), null);
    assert.equal(parseMyVault('42'), null);
    assert.equal(parseMyVault(JSON.stringify({ ...record, chainId: 56 })), null);
    assert.equal(parseMyVault(JSON.stringify({ ...record, vault: ZERO_ADDRESS })), null);
    assert.equal(parseMyVault(JSON.stringify({ ...record, owner: 'x' })), null);
    assert.equal(parseMyVault(JSON.stringify({ vault: VAULT })), null);
  });
  test('my vault wins by default, shared when preferMine=false or no record', () => {
    assert.deepEqual(selectActiveVault(record, DEFAULT_BLINDGUARD_ADDRESS),
      { address: VAULT, source: 'mine' });
    assert.deepEqual(selectActiveVault(record, DEFAULT_BLINDGUARD_ADDRESS, false),
      { address: DEFAULT_BLINDGUARD_ADDRESS, source: 'shared' });
    assert.deepEqual(selectActiveVault(null, DEFAULT_BLINDGUARD_ADDRESS),
      { address: DEFAULT_BLINDGUARD_ADDRESS, source: 'shared' });
  });
});

describe('confirmCreateVaultMessage', () => {
  test('echoes factory/token/owner + consequence + clipboard warning', () => {
    const msg = confirmCreateVaultMessage(FACTORY, CUSDC_MOCK, OWNER);
    assert.match(msg, new RegExp(FACTORY));
    assert.match(msg, new RegExp(CUSDC_MOCK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(msg, new RegExp(OWNER));
    assert.match(msg, /no funds move/);
    assert.match(msg, /Clipboard-paste risk/);
  });
  test('isZeroAddress', () => {
    assert.ok(isZeroAddress(ZERO_ADDRESS));
    assert.ok(!isZeroAddress(VAULT));
    assert.ok(!isZeroAddress(undefined));
  });
});
