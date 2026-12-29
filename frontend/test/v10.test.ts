import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blindGuardAbi } from '../src/abi.ts';
describe('v10 frontend abi', () => {
  it('abi has v10 queued policy/withdraw/cooldown functions', () => {
    const names = new Set(blindGuardAbi.filter((x: any) => x.type === 'function').map((x: any) => x.name));
    for (const n of ['queueSetPolicy','executeQueuedSetPolicy','pendingPolicyEta','queueWithdraw','executeQueuedWithdraw','pendingWithdrawEta','queueProbeCooldown','executeQueuedProbeCooldown','MAX_PROBE_COOLDOWN']) {
      assert.ok(names.has(n), n);
    }
  });
});
