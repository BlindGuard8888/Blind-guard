// ABI surface tests: the frontend ABI must expose exactly the functions
// live.ts calls, and the v11 generic Activity event must carry no address/amount
// (that absence is the privacy property the demo advertises).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { blindGuardAbi, erc20Abi } from '../src/abi.ts';

const fns = blindGuardAbi.filter((x) => x.type === 'function');
const byName = new Map(fns.map((x) => [x.name, x]));

describe('blindGuardAbi', () => {
  test('exposes every function live.ts calls', () => {
    for (const name of [
      'owner', 'token', 'setPolicy', 'requestSpend', 'withdraw',
      'grantBalanceView', 'grantAuditor', 'revokeAuditor',
      'refreshAuditorView', 'freeze', 'freezeAll', 'unfreeze',
      'unfreezeAll', 'revoke', 'vaultBalance', 'capPerTx',
      'policyExpiry', 'policyFrozen', 'frozenAllHandle',
      'capPeriod', 'spent', 'lastResult', 'lastTransferred',
    ]) {
      assert.ok(byName.has(name as never), `missing ${name}`);
    }
  });
  test('no duplicate function names', () =>
    assert.equal(byName.size, fns.length));
  test('encrypted inputs are bytes32 handle + bytes proof', () => {
    const spend = byName.get('requestSpend' as never) as any;
    assert.deepEqual(
      spend.inputs.map((i: any) => i.type),
      ['bytes32', 'bytes'],
    );
    const policy = byName.get('setPolicy' as never) as any;
    assert.deepEqual(
      policy.inputs.map((i: any) => i.type),
      ['address', 'bytes32', 'bytes', 'bytes32', 'bytes', 'uint256'],
    );
  });
  test('encrypted state getters return bytes32 handles, views are view', () => {
    for (const name of ['vaultBalance', 'capPerTx', 'capPeriod', 'spent', 'lastResult', 'lastTransferred']) {
      const f = byName.get(name as never) as any;
      assert.equal(f.stateMutability, 'view', name);
      assert.deepEqual(f.outputs.map((o: any) => o.type), ['bytes32'], name);
    }
  });
  test('all v12 custom errors are in the ABI for readable reverts', () => {
    const errors = blindGuardAbi.filter((x) => x.type === 'error').map((x) => x.name);
    // Synced from contracts/artifacts BlindGuard.json (39 errors).
    assert.equal(errors.length, 39);
    for (const n of ['EmptyProof', 'Reentrant', 'TimelockRequired',
      'TimelockNotReady', 'NoQueuedAction', 'QueuedActionExpired',
      'InvalidActionKind', 'StaleQueuedAction'])
      assert.ok(errors.includes(n as never), n);
  });
  test('v12 sensitive-action queue functions have exact signatures', () => {
    const q = byName.get('queueSensitiveAction' as never) as any;
    assert.deepEqual(q.inputs.map((i: any) => `${i.name}:${i.type}`), ['actionHash:bytes32']);
    const e = byName.get('executeQueuedSensitiveAction' as never) as any;
    assert.deepEqual(e.inputs.map((i: any) => `${i.name}:${i.type}`),
      ['kind:uint8', 'a:address', 'b:address', 'c:address', 'expiry:uint256', 'flag:bool']);
    for (const n of ['clearBoundPolicy', 'setGuardian', 'transferOwnership',
      'acceptOwnership', 'boundNonce', 'globalCap', 'globalSpent',
      'pendingResetEta', 'pendingProbeCooldownEta', 'resetGlobalSpent',
      'MAX_AUDITORS', 'confidentialProtocolId'])
      assert.ok(byName.has(n as never), n);
  });
  test('Activity event leaks timestamp only, no address/amount', () => {
    const events = blindGuardAbi.filter((x) => x.type === 'event') as any[];
    assert.equal(events.length, 1);
    assert.equal(events[0].name, 'Activity');
    assert.deepEqual(events[0].inputs.map((i: any) => `${i.name}:${i.type}`), ['timestamp:uint256']);
  });
  test('removed relationship getters are absent', () => {
    for (const n of ['policyMeta','auditorMeta','frozenAll','spenders','auditorList','boundPolicy'])
      assert.ok(!byName.has(n as never), n);
  });
});

describe('erc20Abi (USDCMock)', () => {
  test('has mint + balanceOf only', () =>
    assert.deepEqual(
      erc20Abi.map((x) => x.name).sort(),
      ['approve', 'balanceOf', 'mint'],
    ));
});
