// Pure, DOM-free helpers shared by demo mode (main.ts), live mode (live.ts)
// and config defaults (config.ts). Kept free of import.meta / window /
// document so the node:test suite in ../test can import this file directly
// (Node >= 22.6 type-stripping; no test framework dependency).

/** BNB Smart Chain testnet. Live mode must never run on any other chain. */
export const CHAIN_ID = 97;
export const DEFAULT_RPC_URL = 'https://bsc-testnet-rpc.publicnode.com';

/** Deployed BlindGuard v12 on BSC testnet (contracts/deployment-v12.json). */
export const DEFAULT_BLINDGUARD_ADDRESS =
  '0x107f59483Dd816CFa36797527704c74c22373F61';
/** v13 factory (contracts/deployment-v13.json) + v12 bound-spend router. */
export const DEFAULT_FACTORY_ADDRESS =
  '0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542';
export const BOUND_SPEND_ROUTER_ADDRESS =
  '0x229ed252d54412139d37bc2ecc106c94acbdf4e9';
/** The shared v12 vault is owned by this multisig (timelock 3600s enabled):
 *  inspect-only for judges — owner actions there revert for everyone else. */
export const SHARED_VAULT_OWNER_MULTISIG =
  '0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c';
/** Guardian (freeze-only) of the shared v12 vault. */
export const SHARED_VAULT_GUARDIAN =
  '0xEA3b9aeFb4B682C0b875BDeE97D08628A1a6A05e';
/** Live policy terms: $50/tx, $120 per 1-day period, 7-day expiry. The
 *  period MUST go through setPolicyWithPeriod/queueSetPolicyWithPeriod —
 *  plain setPolicy has periodDuration=0 (cap never resets). */
export const POLICY_PERIOD_SECONDS = 86400;

export const TOKEN_WHITELIST = [
  '0xbD875FBC6048461f703691793049Da082CeF9e78', // cUSDCMock only
] as const;
export function assertTokenWhitelisted(token: unknown): void {
  if (typeof token !== 'string' || !TOKEN_WHITELIST.some((t)=>t.toLowerCase()===token.toLowerCase())) {
    throw new Error(`Token ${String(token)} is not whitelisted. Only cUSDCMock is offered.`);
  }
}
export const MIN_PERIOD_SECONDS = 3600;
export const MAX_CAP_USD = 1_000_000n;
/** v8 sanity: plaintext caps checked BEFORE encryption. */
export function assertPolicySanity(capPerTx: bigint, capPeriod: bigint, periodSeconds?: number): void {
  if (capPerTx <= 0n || capPeriod <= 0n) throw new Error('Caps must be > 0.');
  if (capPerTx > capPeriod) throw new Error('Per-tx cap cannot exceed period cap.');
  if (capPeriod > MAX_CAP_USD * USD) throw new Error('Period cap unreasonably large.');
  if (periodSeconds !== undefined && periodSeconds !== 0 && periodSeconds < MIN_PERIOD_SECONDS) {
    throw new Error('Period must be at least 1 hour (3600s).');
  }
}
export function maxLossUsd(globalCap: bigint, periodCaps: bigint[]): bigint {
  const sum = periodCaps.reduce((a,b)=>a+b,0n);
  return globalCap < sum ? globalCap : sum;
}
export const CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78';
export const USDC_MOCK = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
export const CONFIDENTIAL_TOKEN_REGISTRY =
  '0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43';
export const EXPLORER = 'https://testnet.bscscan.com';

/** cUSDCMock base units per dollar (6 decimals). */
export const USD = 1_000_000n;

export const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export function isAddress(value: unknown): boolean {
  return typeof value === 'string' && ADDRESS_RE.test(value);
}

/** Live mode is configured iff the guard address is a well-formed address. */
export function isLiveConfiguredFor(address: unknown): boolean {
  return isAddress(address);
}

/** Trim + validate an address typed into a form field. Throws with the
 *  user-facing message live.ts has always shown. */
export function parseAddress(value: string, label: string): string {
  const a = value.trim();
  if (!isAddress(a)) throw new Error(`Enter the ${label} address.`);
  return a;
}

/** 97 -> '0x61' (wallet_switchEthereumChain parameter form). */
export function chainIdToHex(chainId: number): string {
  return `0x${chainId.toString(16)}`;
}

/** eth_chainId returns hex; accept a number too. NaN for anything else. */
export function parseChainId(value: string | number): number {
  return typeof value === 'number' ? value : parseInt(value, 16);
}

/** Hard guard: refuse to operate unless the wallet is on BSC testnet. */
export function assertChainId(
  actual: string | number,
  expected: number = CHAIN_ID,
): void {
  const id = parseChainId(actual);
  if (id !== expected) {
    throw new Error(`Wallet is on chain ${id}, need BSC testnet (${expected}).`);
  }
}

/**
 * requestSpend is checked onchain against msg.sender's policy, so a spend
 * submitted while the spender field names someone else would silently test
 * the wrong policy. Refuse that mismatch. An empty/invalid field is not a
 * mismatch (the field is only needed for policy/freeze/decrypt actions).
 */
export function assertSpenderMatchesAccount(
  declared: string,
  account: string,
): void {
  const d = declared.trim();
  if (isAddress(d) && d.toLowerCase() !== account.toLowerCase()) {
    throw new Error(
      `Spend is checked against the CONNECTED wallet's policy (${account}), ` +
        `not the spender field (${d}). Connect as the spender/router.`,
    );
  }
}

/** Whole dollars -> cUSDCMock base units (6 decimals). */
export function dollarsToBase(dollars: bigint): bigint {
  return dollars * USD;
}

/**
 * Parse a user-typed dollar amount ("40", "40.5", "$40.50") into base
 * units. Rejects empty/non-numeric/negative input and >6 decimal places
 * (more precision than the token has). UI amounts are currently fixed
 * buttons; this is the parser for any future amount field, tested now so
 * it cannot silently mis-scale money later.
 */
export function parseUsdAmount(input: string): bigint {
  const s = input.trim().replace(/^\$/, '').trim();
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(s);
  if (!m) throw new Error(`Invalid amount: ${JSON.stringify(input)}`);
  const frac = (m[2] ?? '').padEnd(6, '0');
  return BigInt(m[1]) * USD + BigInt(frac || '0');
}

/** Base units -> "$40.00" (rounded to cents, exact bigint arithmetic). */
export function formatUsd(base: bigint): string {
  const neg = base < 0n;
  const abs = neg ? -base : base;
  const cents = (abs + 5_000n) / 10_000n; // round half up to cents
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}$${whole}.${frac}`;
}

// ---------------------------------------------------------------------------
// Demo-mode simulation. Mirrors BlindGuard.sol semantics: per-tx cap, period
// cap, balance, freeze. The public event is identical for pass and block;
// `blockedBy` is internal-only detail for the demo log/tests and must never
// be presented as something an attacker could observe onchain.
// ---------------------------------------------------------------------------

export interface DemoState {
  balance: number;
  capTx: number;
  capPeriod: number;
  spent: number;
  frozen: boolean;
  decrypted: boolean;
  auditor: boolean;
}

export function createDemoState(): DemoState {
  return {
    balance: 1000,
    capTx: 50,
    capPeriod: 120,
    spent: 0,
    frozen: false,
    decrypted: false,
    auditor: false,
  };
}

/** Reset keeps the slider-chosen caps, matching the original demo button. */
export function resetDemoState(state: DemoState): DemoState {
  Object.assign(state, {
    balance: 1000,
    spent: 0,
    frozen: false,
    decrypted: false,
    auditor: false,
  });
  return state;
}

export type DemoSpendResult =
  | { ok: true }
  | { ok: false; blockedBy: 'frozen' | 'limits' | 'invalid-amount' };

export function attemptDemoSpend(
  state: DemoState,
  amount: number,
): DemoSpendResult {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, blockedBy: 'invalid-amount' };
  }
  if (state.frozen) return { ok: false, blockedBy: 'frozen' };
  const ok =
    amount <= state.capTx &&
    state.spent + amount <= state.capPeriod &&
    amount <= state.balance;
  if (!ok) return { ok: false, blockedBy: 'limits' };
  state.spent += amount;
  state.balance -= amount;
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Phase-10 clean-room/UX red-team guards: env-override warning, onchain
// token() verification, EIP-55 checksum validation, confirm-dialog copy.
// Checksum computation itself is done by the caller (viem getAddress in
// live.ts — same EIP-55 semantics as ethers getAddress); the comparison and
// message logic here is pure and unit-tested.
// ---------------------------------------------------------------------------

/** True iff a configured address differs from the shipped v12 default. */
export function isAddressOverride(address: unknown): boolean {
  return (
    isAddress(address) &&
    (address as string).toLowerCase() !== DEFAULT_BLINDGUARD_ADDRESS.toLowerCase()
  );
}

/** Red-banner copy when VITE_BLINDGUARD_ADDRESS overrides the v12 default. */
export function addressOverrideWarning(address: unknown): string | null {
  if (!isAddressOverride(address)) return null;
  return (
    `OVERRIDE: VITE_BLINDGUARD_ADDRESS points at ${address}, NOT the ` +
    `shipped BlindGuard v12 (${DEFAULT_BLINDGUARD_ADDRESS}). Every write is ` +
    `blocked unless that contract's token() is the expected cUSDCMock ` +
    `(${CUSDC_MOCK}). Unset the env var to use v12.`
  );
}

/**
 * Before any write, the guard contract's onchain token() must be the
 * expected cUSDCMock. An env override (or a lookalike contract) pointing at
 * a different token aborts the write instead of shielding/spending against
 * the wrong asset.
 */
export function assertTokenMatches(
  actual: unknown,
  expected: string = CUSDC_MOCK,
): void {
  if (
    typeof actual !== 'string' ||
    actual.toLowerCase() !== expected.toLowerCase()
  ) {
    throw new Error(
      `Aborted before signing: BlindGuard token() is ${String(actual)}, ` +
        `expected cUSDCMock ${expected}. This is not the expected ` +
        `deployment — check VITE_BLINDGUARD_ADDRESS. No transaction sent.`,
    );
  }
}

export const CLIPBOARD_WARNING =
  'Clipboard-paste risk: malware can swap a copied address. Compare the ' +
  'FULL address character-by-character against a trusted source before ' +
  'confirming — never trust just the first/last characters.';

/**
 * Validate a typed address against its EIP-55 checksummed form (computed by
 * the caller via getAddress). Mixed-case input must match the checksum
 * exactly; all-lower/all-upper input carries no checksum, so it is accepted
 * but returned checksummed for the confirm dialog to echo. Throws on a bad
 * checksum instead of silently "fixing" a possibly-swapped address.
 */
export function validateChecksummedAddress(
  input: string,
  checksummed: string,
  label: string,
): string {
  const a = input.trim();
  if (!isAddress(a)) throw new Error(`Enter the ${label} address.`);
  const hex = a.slice(2);
  const mixedCase = /[a-f]/.test(hex) && /[A-F]/.test(hex);
  if (mixedCase && a !== checksummed) {
    throw new Error(
      `Invalid EIP-55 checksum for the ${label} address — it may have ` +
        `been corrupted or swapped in the clipboard. Re-copy it from a ` +
        `trusted source. Expected checksummed form: ${checksummed}`,
    );
  }
  return checksummed;
}

const iso = (expirySeconds: bigint) =>
  new Date(Number(expirySeconds) * 1000).toISOString();

/** Confirm-dialog copy: full address + caps/expiry + consequence. */
export function confirmSetPolicyMessage(
  spender: string,
  capPerTx: bigint,
  capPeriod: bigint,
  expirySeconds: bigint,
  periodSeconds: number = POLICY_PERIOD_SECONDS,
): string {
  return (
    `Set encrypted policy for spender:\n${spender}\n\n` +
    `Per-tx cap: ${formatUsd(capPerTx)} · Period cap: ${formatUsd(capPeriod)} ` +
    `per ${periodSeconds}s period (spent resets after the period; ` +
    `setPolicyWithPeriod)\n` +
    `Expiry: ${iso(expirySeconds)} (7 days, no auto-renewal)\n\n` +
    `Consequence: this spender can pull up to the period cap from the ` +
    `vault until expiry/freeze/revoke. Re-setting a policy resets spent ` +
    `and does NOT unfreeze a frozen/revoked spender.\n\n${CLIPBOARD_WARNING}\n\n` +
    `Send 1 transaction?`
  );
}

export function confirmGrantAuditorMessage(
  auditor: string,
  spender: string,
  expirySeconds: bigint,
): string {
  return (
    `Grant READ-ONLY auditor disclosure to:\n${auditor}\n` +
    `Scope: spender ${spender} caps/spent ONLY — grantAuditorScoped ` +
    `with includeBalance=false, so NO vault balance is shared\n` +
    `Expiry: ${iso(expirySeconds)} (7 days)\n\n` +
    `Consequence: the auditor can decrypt that spender's caps/spent but ` +
    `cannot move funds and cannot decrypt the vault balance. Handles ` +
    `already shared CANNOT be un-granted — revoke/expiry only stop ` +
    `future handles (revoke also rotates the scoped handles).\n\n` +
    `${CLIPBOARD_WARNING}\n\nSend 1 transaction?`
  );
}

export function confirmFreezeMessage(spender: string): string {
  return (
    `Panic-freeze spender:\n${spender}\n\n` +
    `Consequence: all spends by this spender revert until you explicitly ` +
    `unfreeze. Freeze can be front-run in a public mempool — a spender ` +
    `may batch-drain remaining period headroom first.\n\n${CLIPBOARD_WARNING}\n\n` +
    `Send 1 transaction?`
  );
}

export function confirmRevokeMessage(spender: string): string {
  return (
    `Revoke policy for spender:\n${spender}\n\n` +
    `Consequence: the policy is removed (effective after inclusion); ` +
    `spends revert until you set a new policy AND explicitly unfreeze. ` +
    `Revoke can be front-run like freeze.\n\n${CLIPBOARD_WARNING}\n\n` +
    `Send 1 transaction?`
  );
}

/** Sourcify verification page for a contract on BSC testnet (chain 97). */
export function sourcifyUrl(address: string): string {
  return `https://sourcify.dev/server/v2/contract/${CHAIN_ID}/${address}`;
}

/**
 * The ONLY thing an attacker/public observer sees for a demo spend attempt:
 * the identical generic event, pass or block. Kept separate from the demo
 * result log so the UI never implies the result is public.
 */
export function demoAttackerEvent(who: string): string {
  return `Activity(timestamp)  ← identical generic event for pass, block, freeze, policy and auditor actions; no spender, amount or result in logs`;
}

// ---------------------------------------------------------------------------
// "Deploy my BlindGuard" (judge self-service vault via factory).
//
// There is NO BlindGuard creation bytecode bundled in this frontend, so a
// direct deploy from the browser is deliberately NOT offered: shipping a
// placeholder bytecode would deploy the wrong (or an empty) contract. The
// only supported path is a factory contract deployed by the operator that
// implements exactly this interface:
//
//   function createVaultWithGuardian(address token, address guardian) external returns (address vault);
//   generic Activity(timestamp) event only; vault rediscovery
//   via vaultsOfPage(owner, offset, limit).
//
// with msg.sender becoming the new vault's owner. The factory address comes
// from VITE_FACTORY_ADDRESS (default: unset/blank = feature disabled, the
// button stays disabled with setup instructions). After creation the app
// verifies onchain that the new vault's token() is cUSDCMock and owner() is
// the connected account before switching live actions to it.
// ---------------------------------------------------------------------------

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export function isZeroAddress(value: unknown): boolean {
  return typeof value === 'string' && value.toLowerCase() === ZERO_ADDRESS;
}

export interface FactoryConfig {
  /** Trimmed factory address, or null when unset/invalid. */
  address: string | null;
  configured: boolean;
  /** User-facing config error, or null when unset or valid. */
  error: string | null;
}

/**
 * Validate VITE_FACTORY_ADDRESS. Blank/unset is a legitimate state (feature
 * off, no error). A non-blank malformed or zero address is a config error
 * that must surface loudly instead of silently disabling the button.
 */
export function resolveFactoryAddress(
  envValue: string | undefined | null,
): FactoryConfig {
  const raw = (envValue ?? '').trim();
  if (!raw) return { address: null, configured: false, error: null };
  if (!isAddress(raw)) {
    return {
      address: null,
      configured: false,
      error:
        `VITE_FACTORY_ADDRESS is set to ${JSON.stringify(raw)}, which is not ` +
        `a valid address. Fix it or unset it; "Deploy my BlindGuard" stays disabled.`,
    };
  }
  if (isZeroAddress(raw)) {
    return {
      address: null,
      configured: false,
      error:
        'VITE_FACTORY_ADDRESS is the zero address. Set the deployed factory ' +
        'address or unset it; "Deploy my BlindGuard" stays disabled.',
    };
  }
  return { address: raw, configured: true, error: null };
}

/** Setup instructions shown while no factory is configured. */
export const FACTORY_NOT_CONFIGURED_HELP =
  'Not configured yet: this frontend bundles no BlindGuard bytecode, so it ' +
  'cannot deploy a vault directly. Operator setup: (1) deploy a ' +
  'BlindGuardFactory implementing createVaultWithGuardian(address token, address guardian) returns ' +
  '(address vault), vaultsOfPage(user, offset, limit) and a generic ' +
  'Activity(timestamp) event, where msg.sender becomes the vault ' +
  'owner; (2) set ' +
  'VITE_FACTORY_ADDRESS=0x… in frontend/.env; (3) rebuild/redeploy the ' +
  'frontend. Until then the shared vault below is inspect-only ' +
  '(multisig-owned, timelocked): owner actions and shielding are blocked.';

/** Confirm-dialog copy before the createVault transaction. */
export function confirmCreateVaultMessage(
  factory: string,
  token: string,
  account: string,
): string {
  return (
    `Deploy YOUR OWN BlindGuard vault via factory:\n${factory}\n\n` +
    `Token: cUSDCMock ${token}\n` +
    `Owner: your connected wallet ${account}\n\n` +
    `Consequence: 1 transaction (BSC testnet gas only, no funds move). ` +
    `The new vault starts empty; every live step below then acts on YOUR ` +
    `vault instead of the shared inspect-only vault. The app checks onchain that ` +
    `the new vault's token() is cUSDCMock and owner() is you before ` +
    `switching. You can switch back to the shared vault at any time.\n\n` +
    `${CLIPBOARD_WARNING}\n\nSend 1 transaction?`
  );
}

/** Factory emits no address-bearing event. The creating user
 * rediscovers their vaults via vaultsOfPage(owner); the newest entry
 * is the just-created vault. Caller MUST still verify owner()/token()
 * onchain before switching (live.ts does). */
export function pickLatestVault(page: readonly string[] | null | undefined): string | null {
  if (!page || page.length === 0) return null;
  const last = page[page.length - 1];
  return typeof last === 'string' && /^0x[0-9a-fA-F]{40}$/.test(last) && !isZeroAddress(last)
    ? last
    : null;
}

/** One-time identity helper (pure validation; key generation lives
 * in live.ts via viem/accounts and keys never leave browser memory).
 * A fresh spender + recipient per epoch breaks long-term address-graph
 * linkage; it does NOT erase tx existence/timing/gas payer, and
 * funding an ephemeral spender with gas can re-link it — prefer a
 * bound router whose one-time initiator is the relayer. */
export function ephemeralIdentityWarning(spender: string, recipient: string): string {
  parseAddress(spender, 'one-time spender');
  parseAddress(recipient, 'one-time recipient');
  if (spender.toLowerCase() === recipient.toLowerCase()) {
    throw new Error('One-time spender and recipient must differ.');
  }
  return (
    `One-time spender ${spender} -> one-time recipient ${recipient}. ` +
    'WARNING: this UI no longer generates one-time keys — a generated ' +
    'key that is not exported is lost forever and any funds sent to ' +
    'that address are unrecoverable. Paste addresses of wallets you ' +
    'already control instead. Metadata is minimized, not erased: ' +
    'tx timing, contract and gas payer remain public.'
  );
}

/** Receipt gate: a mined-but-reverted tx must NEVER be reported as
 *  success. Every live write funnels through this check. */
export function assertReceiptSuccess(
  receipt: { status?: unknown } | null | undefined,
  label: string,
  hash?: string,
): void {
  if (!receipt || receipt.status !== 'success') {
    throw new Error(
      `${label} transaction REVERTED onchain${hash ? ` (${hash})` : ''} — ` +
      `nothing was applied. Do not treat this step as done.`);
  }
}

/** Collect every tx hash an SDK result may carry (hash / txHash, nested),
 *  so shield/unshield receipts can be verified before logging success. */
export function extractTxHashes(result: unknown): string[] {
  const found: string[] = [];
  const seen = new Set<unknown>();
  const walk = (v: unknown): void => {
    if (typeof v === 'string') {
      if (/^0x[0-9a-fA-F]{64}$/.test(v) && !found.includes(v)) found.push(v);
      return;
    }
    if (typeof v !== 'object' || v === null || seen.has(v)) return;
    seen.add(v);
    for (const val of Object.values(v as Record<string, unknown>)) walk(val);
  };
  walk(result);
  return found;
}

/** Owner-only actions must not be attempted on the shared multisig vault:
 *  they would revert (and shielding into it would trap funds). Judges
 *  MUST create their own vault first; the shared vault is inspect-only. */
export const OWNER_ONLY_ACTIONS = [
  'setPolicy', 'setPolicyWithPeriod', 'queueSetPolicy',
  'queueSetPolicyWithPeriod', 'executeQueuedSetPolicy', 'setGlobalCap',
  'queueGlobalCap', 'executeQueuedGlobalCap', 'queueWithdraw',
  'executeQueuedWithdraw', 'withdraw', 'grantBalanceView',
  'grantAuditor', 'grantAuditorScoped', 'revokeAuditor',
  'revokeAuditorAndRotate', 'freeze', 'unfreeze', 'revoke',
  'cancelQueuedActions', 'shield', 'unshield',
  'queueSensitiveAction', 'executeQueuedSensitiveAction',
  'clearBoundPolicy', 'setGuardian', 'transferOwnership',
  'unfreezeAll', 'freezeAll',
] as const;
export function assertOwnVaultForAction(
  source: ActiveVaultSource,
  action: string,
): void {
  if (source === 'shared' && (OWNER_ONLY_ACTIONS as readonly string[]).includes(action)) {
    throw new Error(
      `Blocked before signing: "${action}" is owner-only, and the shared ` +
      `v12 vault is owned by a multisig (${SHARED_VAULT_OWNER_MULTISIG}) ` +
      `with a timelock — it is inspect-only and this would revert (or ` +
      `trap shielded funds). REQUIRED first: Step 1 connect, Step 2 ` +
      `"Deploy my BlindGuard" to create YOUR OWN vault, then retry. ` +
      `No transaction sent.`);
  }
}

/** A vault restored from localStorage is untrusted until re-verified
 *  onchain: contract code must exist, token() must be cUSDCMock,
 *  owner() must equal the stored owner, and the factory must still list
 *  it under that owner. Returns a reason string, or null when verified. */
export function storedVaultProblem(checks: {
  code?: string | null;
  token?: unknown;
  owner?: unknown;
  storedOwner: string;
  factoryVaults?: readonly string[] | null;
  vault: string;
}): string | null {
  if (!checks.code || checks.code === '0x')
    return `no contract code at stored vault ${checks.vault}`;
  if (typeof checks.token !== 'string' ||
      checks.token.toLowerCase() !== CUSDC_MOCK.toLowerCase())
    return `stored vault token() is ${String(checks.token)}, expected cUSDCMock ${CUSDC_MOCK}`;
  if (typeof checks.owner !== 'string' ||
      checks.owner.toLowerCase() !== checks.storedOwner.toLowerCase())
    return `stored vault owner() is ${String(checks.owner)}, expected stored owner ${checks.storedOwner}`;
  if (!checks.factoryVaults ||
      !checks.factoryVaults.some((v) => v.toLowerCase() === checks.vault.toLowerCase()))
    return `factory does not list ${checks.vault} under ${checks.storedOwner}`;
  return null;
}

// --- Persisted "my vault" record (localStorage) ---------------------------

export const MY_VAULT_STORAGE_KEY = 'blindguard.myVault.v1';

export interface MyVaultRecord {
  vault: string;
  owner: string;
  factory: string;
  chainId: number;
  txHash?: string;
  createdAt?: string;
}

export function serializeMyVault(record: MyVaultRecord): string {
  return JSON.stringify(record);
}

/**
 * Parse + validate a stored record. Anything malformed, zero-address, or
 * from another chain returns null (fall back to the shared vault) instead
 * of pointing live writes at an unverifiable address.
 */
export function parseMyVault(
  raw: string | null | undefined,
  expectedChainId: number = CHAIN_ID,
): MyVaultRecord | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const r = parsed as Record<string, unknown>;
  if (!isAddress(r.vault) || isZeroAddress(r.vault)) return null;
  if (!isAddress(r.owner) || isZeroAddress(r.owner)) return null;
  if (!isAddress(r.factory) || isZeroAddress(r.factory)) return null;
  if (r.chainId !== expectedChainId) return null;
  return {
    vault: r.vault as string,
    owner: r.owner as string,
    factory: r.factory as string,
    chainId: expectedChainId,
    ...(typeof r.txHash === 'string' ? { txHash: r.txHash } : {}),
    ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}),
  };
}

export type ActiveVaultSource = 'mine' | 'shared';

/**
 * Which vault live actions target. A stored personal vault stays active
 * even after reconnecting as the spender (Step 6) — gating on
 * owner === connected account would break the spend test — until the user
 * explicitly switches back to the shared inspect-only vault (preferMine=false;
 * the stored record is kept so they can switch back to their vault).
 */
export function selectActiveVault(
  myVault: MyVaultRecord | null,
  sharedAddress: string,
  preferMine: boolean = true,
): { address: string; source: ActiveVaultSource } {
  if (myVault && preferMine) return { address: myVault.vault, source: 'mine' };
  return { address: sharedAddress, source: 'shared' };
}

// ---------------------------------------------------------------------------
// v12 sensitive-action timelock queue (queueSensitiveAction /
// executeQueuedSensitiveAction). Direct clearBoundPolicy / unfreeze /
// unfreezeAll / grantAuditor / setGuardian(change) / transferOwnership
// revert TimelockRequired while a timelock is enabled; the owner queues
// keccak256(abi.encode(kind, a, b, c, expiry, flag)) and, after the delay
// (and within the 7-day execution window), resubmits the EXACT parameters.
// Unused fields must stay zero/false or the hash will not match. There is
// NO onchain cancel for these entries and cancelQueuedActions does NOT
// clear them: re-queueing the same hash only restarts its delay, otherwise
// the entry expires after ETA + 7 days. Freeze/freezeAll/revoke/
// revokeAuditor stay instant (panic path).
// ---------------------------------------------------------------------------

export const SENSITIVE_ACTION_KINDS = {
  1: 'clearBoundPolicy',
  3: 'unfreeze',
  4: 'unfreezeAll',
  5: 'grantAuditor',
  6: 'setGuardian',
  7: 'transferOwnership',
} as const;
export type SensitiveActionKind = keyof typeof SENSITIVE_ACTION_KINDS;

export interface SensitiveActionParams {
  kind: SensitiveActionKind;
  a: string;
  b: string;
  c: string;
  expiry: bigint;
  flag: boolean;
}

export function sensitiveActionLabel(kind: number): string {
  const label = (SENSITIVE_ACTION_KINDS as Record<number, string>)[kind];
  if (!label) throw new Error(`Invalid sensitive action kind ${kind} (valid: 1, 3, 4, 5, 6, 7).`);
  return label;
}

/**
 * Build the exact (kind, a, b, c, expiry, flag) tuple for a sensitive
 * action. kind 1/3: a=spender. kind 4: all zero. kind 5: a=auditor,
 * b=spender, expiry, flag=includeBalance (this UI always false — caps/
 * spent only, no vault balance). kind 6: a=new guardian (zero removes).
 * kind 7: a=new owner (must then call acceptOwnership).
 */
export function buildSensitiveAction(
  kind: number,
  fields: {
    spender?: string;
    auditor?: string;
    target?: string;
    expiry?: bigint;
  } = {},
): SensitiveActionParams {
  sensitiveActionLabel(kind); // throws on reserved/invalid kinds (e.g. 2)
  const zero = ZERO_ADDRESS;
  switch (kind as SensitiveActionKind) {
    case 1:
    case 3:
      return { kind: kind as SensitiveActionKind, a: parseAddress(fields.spender ?? '', 'router/spender'), b: zero, c: zero, expiry: 0n, flag: false };
    case 4:
      return { kind: 4, a: zero, b: zero, c: zero, expiry: 0n, flag: false };
    case 5: {
      if (!fields.expiry || fields.expiry <= 0n)
        throw new Error('grantAuditor queue needs a future expiry (pick one beyond delay + execution window).');
      return {
        kind: 5,
        a: parseAddress(fields.auditor ?? '', 'auditor'),
        b: parseAddress(fields.spender ?? '', 'router/spender'),
        c: zero, expiry: fields.expiry, flag: false,
      };
    }
    case 6: {
      const t = (fields.target ?? '').trim();
      // Zero target is meaningful here: it removes the guardian.
      return { kind: 6, a: t ? parseAddress(t, 'new guardian') : zero, b: zero, c: zero, expiry: 0n, flag: false };
    }
    case 7: {
      const a = parseAddress(fields.target ?? '', 'new owner');
      if (isZeroAddress(a)) throw new Error('New owner cannot be the zero address.');
      return { kind: 7, a, b: zero, c: zero, expiry: 0n, flag: false };
    }
  }
}

/** Confirm-dialog copy for queue/execute of a sensitive action. */
export function confirmSensitiveActionMessage(
  params: SensitiveActionParams,
  phase: 'queue' | 'execute' | 'cancel',
  timelockDelaySeconds?: bigint,
): string {
  const label = sensitiveActionLabel(params.kind);
  const lines = [
    `${phase === 'queue' ? 'Queue' : phase === 'execute' ? 'Execute queued' : 'Cancel (restart delay of)'} sensitive action: ${label} (kind ${params.kind})`,
    `a: ${params.a}`,
  ];
  if (!isZeroAddress(params.b)) lines.push(`b: ${params.b}`);
  if (params.expiry > 0n) lines.push(`expiry: ${iso(params.expiry)} · includeBalance=${params.flag} (no vault balance)`);
  if (phase === 'queue')
    lines.push(
      `Consequence: NOTHING changes yet. Only the action hash is stored; ` +
      `after the timelock delay${timelockDelaySeconds !== undefined ? ` (${timelockDelaySeconds}s)` : ''} ` +
      `you must execute with these EXACT parameters within 7 days of the ETA, or it expires.`);
  if (phase === 'execute')
    lines.push('Consequence: the action takes effect now if its ETA has passed and it has not expired.');
  if (phase === 'cancel')
    lines.push(
      'Consequence: there is NO onchain cancel for sensitive actions and ' +
      'cancelQueuedActions does not clear them. Re-queueing the same hash ' +
      'only restarts its delay; the entry otherwise expires after ETA + 7 days.');
  lines.push('', CLIPBOARD_WARNING, '', 'Send 1 transaction?');
  return lines.join('\n');
}

/** Persisted last-queued sensitive action (localStorage), so execute can
 *  resubmit the exact expiry chosen at queue time (kind 5). */
export const SENSITIVE_QUEUE_STORAGE_KEY = 'blindguard.sensitiveQueue.v1';
export interface StoredSensitiveAction {
  vault: string;
  kind: number;
  a: string;
  b: string;
  c: string;
  expiry: string; // bigint as decimal string
  flag: boolean;
  queuedAt: string;
}
export function serializeSensitiveAction(
  vault: string, params: SensitiveActionParams, queuedAt: string,
): string {
  return JSON.stringify({
    vault, kind: params.kind, a: params.a, b: params.b, c: params.c,
    expiry: params.expiry.toString(), flag: params.flag, queuedAt,
  } satisfies StoredSensitiveAction);
}
export function parseSensitiveAction(
  raw: string | null | undefined, vault: string, kind: number,
): SensitiveActionParams | null {
  if (!raw) return null;
  let r: any;
  try { r = JSON.parse(raw); } catch { return null; }
  if (!r || typeof r !== 'object') return null;
  if (typeof r.vault !== 'string' || r.vault.toLowerCase() !== vault.toLowerCase()) return null;
  if (r.kind !== kind) return null;
  if (![r.a, r.b, r.c].every((x: unknown) => isAddress(x))) return null;
  if (typeof r.flag !== 'boolean' || typeof r.expiry !== 'string' || !/^\d+$/.test(r.expiry)) return null;
  try { sensitiveActionLabel(kind); } catch { return null; }
  return { kind: kind as SensitiveActionKind, a: r.a, b: r.b, c: r.c, expiry: BigInt(r.expiry), flag: r.flag };
}
