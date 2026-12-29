import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertPolicySanity, assertTokenWhitelisted, maxLossUsd, CUSDC_MOCK, USD } from '../src/pure.ts';
import { blindGuardAbi, blindGuardFactoryAbi } from '../src/abi.ts';
void describe('v8 frontend guards', () => {
  void it('sanity rejects capPerTx>capPeriod, zero, short period', () => {
    assert.throws(() => assertPolicySanity(200n*USD, 120n*USD));
    assert.throws(() => assertPolicySanity(0n, 120n*USD));
    assert.throws(() => assertPolicySanity(50n*USD, 120n*USD, 60));
    assertPolicySanity(50n*USD, 120n*USD, 86400);
  });
  void it('token whitelist only cUSDCMock', () => {
    assertTokenWhitelisted(CUSDC_MOCK);
    assert.throws(() => assertTokenWhitelisted('0x0000000000000000000000000000000000000001'));
  });
  void it('max loss = min(global, sum period)', () => {
    assert.equal(maxLossUsd(200n, [120n, 120n]), 200n);
    assert.equal(maxLossUsd(500n, [120n, 120n]), 240n);
  });
  void it('abi has v8 functions and v11 generic factory Activity', () => {
    const names = blindGuardAbi.map((x:any)=>x.name);
    for (const n of ['setGlobalCap','updateCaps','setBoundPolicy','requestSpendBound','grantAuditorScoped','lastWithdrawn','refreshOwnershipHandles']) assert.ok(names.includes(n), n);
    const ev:any = blindGuardFactoryAbi.find((x:any)=>x.type==='event');
    assert.equal(ev.name,'Activity'); assert.deepEqual(ev.inputs.map((i:any)=>i.type),['uint256']);
    assert.ok(blindGuardFactoryAbi.some((x:any)=>x.name==='vaultsOfPage'));
  });
});
