import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blindGuardAbi, blindGuardFactoryAbi } from '../src/abi.ts';
import { ephemeralIdentityWarning, pickLatestVault } from '../src/pure.ts';

void describe('v11 metadata-minimized frontend', () => {
  void it('only generic Activity events, no relationship getters', () => {
    for (const abi of [blindGuardAbi, blindGuardFactoryAbi]) {
      const events = abi.filter((x: any) => x.type === 'event') as any[];
      assert.equal(events.length, 1);
      assert.equal(events[0].name, 'Activity');
      assert.deepEqual(events[0].inputs.map((i: any) => i.type), ['uint256']);
    }
    const names = blindGuardAbi.map((x: any) => x.name);
    for (const n of ['policyMeta', 'auditorMeta', 'frozenAll', 'boundPolicy'])
      assert.ok(!names.includes(n), n);
    for (const n of ['policyStateHandles', 'globalHandles', 'freezeSealed'])
      assert.ok(names.includes(n), n);
  });
  void it('one-time identity + vault rediscovery helpers', () => {
    assert.match(
      ephemeralIdentityWarning(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
      ),
      /minimized, not erased/,
    );
    assert.equal(
      pickLatestVault(['0x1111111111111111111111111111111111111111']),
      '0x1111111111111111111111111111111111111111',
    );
  });
});
