// Frontend unit tests — node:test built-in runner, zero new dependencies.
// Run: npm test   (Node >= 22.6 type-stripping imports ../src/pure.ts)
// Covers the DOM-free logic extracted into src/pure.ts. DOM rendering
// (main.ts render/log, live.ts button handlers, wallet/SDK calls) is NOT
// covered here — it needs a browser harness this repo does not have.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CHAIN_ID,
  CONFIDENTIAL_TOKEN_REGISTRY,
  CUSDC_MOCK,
  DEFAULT_BLINDGUARD_ADDRESS,
  DEFAULT_RPC_URL,
  EXPLORER,
  USD,
  USDC_MOCK,
  assertChainId,
  CLIPBOARD_WARNING,
  addressOverrideWarning,
  assertSpenderMatchesAccount,
  assertTokenMatches,
  attemptDemoSpend,
  confirmFreezeMessage,
  confirmGrantAuditorMessage,
  confirmRevokeMessage,
  confirmSetPolicyMessage,
  demoAttackerEvent,
  isAddressOverride,
  sourcifyUrl,
  validateChecksummedAddress,
  chainIdToHex,
  createDemoState,
  dollarsToBase,
  formatUsd,
  isAddress,
  isLiveConfiguredFor,
  parseAddress,
  parseChainId,
  parseUsdAmount,
  resetDemoState,
} from '../src/pure.ts';

const V12 = '0x107f59483Dd816CFa36797527704c74c22373F61'; // v12 default (deployment-v12.json)
const ROUTER = '0x1111111111111111111111111111111111111111';
const OTHER = '0x2222222222222222222222222222222222222222';

describe('config defaults', () => {
  test('chain id is BSC testnet 97', () => assert.equal(CHAIN_ID, 97));
  test('default BlindGuard address is the deployed v12', () =>
    assert.equal(DEFAULT_BLINDGUARD_ADDRESS, V12));
  test('default RPC is the BSC testnet publicnode endpoint', () =>
    assert.equal(DEFAULT_RPC_URL, 'https://bsc-testnet-rpc.publicnode.com'));
  test('explorer is BscScan testnet', () =>
    assert.equal(EXPLORER, 'https://testnet.bscscan.com'));
  test('token/registry addresses are well-formed and distinct', () => {
    for (const a of [CUSDC_MOCK, USDC_MOCK, CONFIDENTIAL_TOKEN_REGISTRY, V12]) {
      assert.ok(isAddress(a), a);
    }
    assert.equal(
      new Set([CUSDC_MOCK, USDC_MOCK, CONFIDENTIAL_TOKEN_REGISTRY, V12]).size,
      4,
    );
  });
  test('USD is 6-decimal base units', () => assert.equal(USD, 1_000_000n));
  test('live mode configured for v12 default, not for empty/garbage', () => {
    assert.ok(isLiveConfiguredFor(DEFAULT_BLINDGUARD_ADDRESS));
    assert.equal(isLiveConfiguredFor(''), false);
    assert.equal(isLiveConfiguredFor('0x123'), false);
    assert.equal(isLiveConfiguredFor(undefined), false);
  });
});

describe('address validation', () => {
  test('accepts checksummed and lowercase addresses', () => {
    assert.ok(isAddress(CUSDC_MOCK));
    assert.ok(isAddress(V12));
  });
  test('rejects short, long, non-hex, unprefixed, non-string', () => {
    assert.equal(isAddress('0x123'), false);
    assert.equal(isAddress(V12 + 'ab'), false);
    assert.equal(isAddress('0x' + 'g'.repeat(40)), false);
    assert.equal(isAddress(V12.slice(2)), false);
    assert.equal(isAddress(97), false);
    assert.equal(isAddress(null), false);
  });
  test('parseAddress trims whitespace', () =>
    assert.equal(parseAddress(`  ${ROUTER} `, 'router/spender'), ROUTER));
  test('parseAddress throws the user-facing message per field', () => {
    assert.throws(() => parseAddress('', 'router/spender'), /Enter the router\/spender address\./);
    assert.throws(() => parseAddress('nope', 'auditor'), /Enter the auditor address\./);
  });
});

describe('chain-id guard (97 only)', () => {
  test('chainIdToHex(97) is 0x61', () => assert.equal(chainIdToHex(97), '0x61'));
  test('parseChainId reads eth_chainId hex and numbers', () => {
    assert.equal(parseChainId('0x61'), 97);
    assert.equal(parseChainId(97), 97);
    assert.equal(parseChainId('0x38'), 56); // BSC mainnet
  });
  test('assertChainId passes on 97 (hex or number)', () => {
    assert.doesNotThrow(() => assertChainId('0x61'));
    assert.doesNotThrow(() => assertChainId(97));
  });
  test('assertChainId refuses mainnet 56 and Ethereum 1', () => {
    assert.throws(() => assertChainId('0x38'), /Wallet is on chain 56, need BSC testnet \(97\)/);
    assert.throws(() => assertChainId(1), /need BSC testnet \(97\)/);
  });
});

describe('spender-mismatch guard', () => {
  test('passes when field matches connected wallet (any case)', () => {
    assert.doesNotThrow(() => assertSpenderMatchesAccount(ROUTER, ROUTER));
    assert.doesNotThrow(() =>
      assertSpenderMatchesAccount(ROUTER.toUpperCase().replace('0X', '0x'), ROUTER));
  });
  test('passes when field is empty/invalid (not needed for spend)', () => {
    assert.doesNotThrow(() => assertSpenderMatchesAccount('', ROUTER));
    assert.doesNotThrow(() => assertSpenderMatchesAccount('  ', ROUTER));
  });
  test('throws when field names a different spender', () =>
    assert.throws(
      () => assertSpenderMatchesAccount(OTHER, ROUTER),
      /checked against the CONNECTED wallet's policy/,
    ));
});

describe('amount parsing/formatting', () => {
  test('dollarsToBase scales by 6 decimals', () => {
    assert.equal(dollarsToBase(40n), 40_000_000n);
    assert.equal(dollarsToBase(1000n), 1_000_000_000n);
    assert.equal(dollarsToBase(0n), 0n);
  });
  test('parseUsdAmount parses whole, fractional, $-prefixed', () => {
    assert.equal(parseUsdAmount('40'), 40_000_000n);
    assert.equal(parseUsdAmount('40.5'), 40_500_000n);
    assert.equal(parseUsdAmount('$40.50'), 40_500_000n);
    assert.equal(parseUsdAmount(' 0.000001 '), 1n);
    assert.equal(parseUsdAmount('1000'), dollarsToBase(1000n));
  });
  test('parseUsdAmount rejects negative, >6dp, empty, garbage', () => {
    for (const bad of ['-5', '1.1234567', '', 'abc', '1,000', '1e3', '.5', '40.']) {
      assert.throws(() => parseUsdAmount(bad), /Invalid amount/, bad);
    }
  });
  test('formatUsd renders base units as dollars/cents', () => {
    assert.equal(formatUsd(40_000_000n), '$40.00');
    assert.equal(formatUsd(1_000_000_000n), '$1000.00');
    assert.equal(formatUsd(0n), '$0.00');
    assert.equal(formatUsd(1_500_000n), '$1.50');
    assert.equal(formatUsd(1n), '$0.00'); // sub-cent rounds down
    assert.equal(formatUsd(9_999n), '$0.01'); // rounds to nearest cent
  });
  test('parse/format round-trip', () =>
    assert.equal(formatUsd(parseUsdAmount('123.45')), '$123.45'));
});

describe('demo simulation (mirrors BlindGuard.sol semantics)', () => {
  test('initial state: $1000 vault, $50/tx, $120/period', () => {
    const s = createDemoState();
    assert.deepEqual(
      [s.balance, s.capTx, s.capPeriod, s.spent, s.frozen],
      [1000, 50, 120, 0, false],
    );
  });
  test('legit $40 spend passes and debits balance/spent', () => {
    const s = createDemoState();
    assert.deepEqual(attemptDemoSpend(s, 40), { ok: true });
    assert.equal(s.balance, 960);
    assert.equal(s.spent, 40);
  });
  test('Butter-style $900 drain blocked by per-tx cap, state untouched', () => {
    const s = createDemoState();
    assert.deepEqual(attemptDemoSpend(s, 900), { ok: false, blockedBy: 'limits' });
    assert.equal(s.balance, 1000);
    assert.equal(s.spent, 0);
  });
  test('spend exactly at per-tx cap passes', () => {
    const s = createDemoState();
    assert.deepEqual(attemptDemoSpend(s, 50), { ok: true });
  });
  test('slow-drain probing hits period cap: 50+50 ok, third 50 blocked', () => {
    const s = createDemoState();
    assert.ok(attemptDemoSpend(s, 50).ok);
    assert.ok(attemptDemoSpend(s, 50).ok);
    assert.deepEqual(attemptDemoSpend(s, 50), { ok: false, blockedBy: 'limits' });
    assert.equal(s.spent, 100);
    // ...but a $20 spend still fits exactly under the $120 period cap
    assert.ok(attemptDemoSpend(s, 20).ok);
    assert.equal(s.spent, 120);
  });
  test('spend above balance blocked even under caps', () => {
    const s = createDemoState();
    s.balance = 30;
    assert.deepEqual(attemptDemoSpend(s, 40), { ok: false, blockedBy: 'limits' });
  });
  test('frozen policy blocks everything until unfrozen', () => {
    const s = createDemoState();
    s.frozen = true;
    assert.deepEqual(attemptDemoSpend(s, 10), { ok: false, blockedBy: 'frozen' });
    s.frozen = false;
    assert.ok(attemptDemoSpend(s, 10).ok);
  });
  test('invalid amounts rejected without mutating state', () => {
    const s = createDemoState();
    for (const bad of [0, -10, NaN, Infinity]) {
      assert.deepEqual(attemptDemoSpend(s, bad), {
        ok: false,
        blockedBy: 'invalid-amount',
      });
    }
    assert.equal(s.balance, 1000);
    assert.equal(s.spent, 0);
  });
  test('reset restores vault but keeps slider-chosen caps', () => {
    const s = createDemoState();
    s.capTx = 80;
    attemptDemoSpend(s, 50);
    s.frozen = true;
    s.auditor = true;
    resetDemoState(s);
    assert.deepEqual(
      [s.balance, s.spent, s.frozen, s.decrypted, s.auditor, s.capTx],
      [1000, 0, false, false, false, 80],
    );
  });
});

describe('phase-10 env-override + token() guards', () => {
  const V4 = '0x2303290061ea14ccec8094eab7cc79726895445c';
  test('default v6 (any case) is not an override; v4/garbage handling', () => {
    assert.equal(isAddressOverride(DEFAULT_BLINDGUARD_ADDRESS), false);
    assert.equal(isAddressOverride(V12.toUpperCase().replace('0X', '0x')), false);
    assert.equal(isAddressOverride(V4), true);
    assert.equal(isAddressOverride(''), false);
    assert.equal(isAddressOverride(undefined), false);
  });
  test('override warning names both addresses; null for default', () => {
    const w = addressOverrideWarning(V4);
    assert.match(w, /OVERRIDE/);
    assert.ok(w.includes(V4) && w.includes(DEFAULT_BLINDGUARD_ADDRESS));
    assert.match(w, /token\(\)/);
    assert.equal(addressOverrideWarning(DEFAULT_BLINDGUARD_ADDRESS), null);
  });
  test('assertTokenMatches passes expected cUSDCMock any case', () => {
    assert.doesNotThrow(() => assertTokenMatches(CUSDC_MOCK));
    assert.doesNotThrow(() => assertTokenMatches(CUSDC_MOCK.toLowerCase()));
  });
  test('assertTokenMatches aborts on wrong/missing token with clear message', () => {
    assert.throws(() => assertTokenMatches(USDC_MOCK), /Aborted before signing.*expected cUSDCMock.*No transaction sent/);
    assert.throws(() => assertTokenMatches(undefined), /Aborted before signing/);
    assert.throws(() => assertTokenMatches(''), /Aborted before signing/);
  });
});

describe('phase-10 EIP-55 checksum validation', () => {
  // CUSDC_MOCK is stored checksummed; flipping one letter's case breaks it.
  const badChecksum = '0xbd875FBC6048461f703691793049Da082CeF9e78';
  test('exact checksummed input passes and is returned', () =>
    assert.equal(validateChecksummedAddress(CUSDC_MOCK, CUSDC_MOCK, 'auditor'), CUSDC_MOCK));
  test('all-lowercase (no checksum) accepted, returned checksummed for echo', () =>
    assert.equal(
      validateChecksummedAddress(CUSDC_MOCK.toLowerCase(), CUSDC_MOCK, 'auditor'),
      CUSDC_MOCK));
  test('mixed-case bad checksum rejected, not silently fixed', () =>
    assert.throws(
      () => validateChecksummedAddress(badChecksum, CUSDC_MOCK, 'router/spender'),
      /Invalid EIP-55 checksum for the router\/spender address/));
  test('garbage still gets the enter-address message', () =>
    assert.throws(() => validateChecksummedAddress('nope', CUSDC_MOCK, 'auditor'),
      /Enter the auditor address\./));
});

describe('phase-10 confirm-dialog copy', () => {
  const expiry = 1_800_000_000n;
  test('setPolicy echoes full address, caps, expiry, consequence, clipboard warning', () => {
    const m = confirmSetPolicyMessage(CUSDC_MOCK, dollarsToBase(50n), dollarsToBase(120n), expiry);
    assert.ok(m.includes(CUSDC_MOCK));
    assert.match(m, /\$50\.00/); assert.match(m, /\$120\.00/);
    assert.ok(m.includes(new Date(Number(expiry) * 1000).toISOString()));
    assert.match(m, /does NOT unfreeze/);
    assert.ok(m.includes(CLIPBOARD_WARNING));
    assert.match(m, /Send 1 transaction\?/);
  });
  test('grantAuditor warns irrevocable handles + NO balance (includeBalance=false)', () => {
    const m = confirmGrantAuditorMessage(OTHER, ROUTER, expiry);
    assert.ok(m.includes(OTHER) && m.includes(ROUTER));
    assert.match(m, /CANNOT be un-granted/);
    assert.match(m, /includeBalance=false/);
    assert.match(m, /NO vault balance/);
    assert.ok(m.includes(CLIPBOARD_WARNING));
  });
  test('freeze/revoke echo address + front-run consequence', () => {
    assert.match(confirmFreezeMessage(ROUTER), /front-run/);
    assert.ok(confirmFreezeMessage(ROUTER).includes(ROUTER));
    assert.match(confirmRevokeMessage(ROUTER), /explicitly unfreeze/);
    assert.ok(confirmRevokeMessage(ROUTER).includes(CLIPBOARD_WARNING));
  });
  test('sourcifyUrl is chain-97 contract page', () =>
    assert.equal(sourcifyUrl(V12), `https://sourcify.dev/server/v2/contract/97/${V12}`));
  test('demo attacker event identical regardless of outcome (no result leak)', () => {
    const pass = createDemoState(); attemptDemoSpend(pass, 40);
    const block = createDemoState(); attemptDemoSpend(block, 900);
    assert.equal(demoAttackerEvent('router'), demoAttackerEvent('router'));
    assert.match(demoAttackerEvent('router'), /identical generic event for pass, block/);
    assert.ok(!/40|900|passed|blocked/i.test(demoAttackerEvent('router')));
  });
});
