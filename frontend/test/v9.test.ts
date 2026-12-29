import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blindGuardAbi } from '../src/abi.ts';
describe('v9 frontend abi', () => {
  it('abi has v9 timelock/cooldown/rotate functions', () => {
    const names = new Set(blindGuardAbi.filter((x: any) => x.type === 'function').map((x: any) => x.name));
    for (const n of ['enableTimelock','queueGlobalCap','executeQueuedGlobalCap','queueResetGlobalSpent','executeQueuedReset','queueUpdateCaps','executeQueuedUpdateCaps','setProbeCooldown','revokeAuditorAndRotate','rotatePolicyHandles','timelockDelay','probeCooldown']) {
      assert.ok(names.has(n), n);
    }
  });
});
