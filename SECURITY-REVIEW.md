# BlindGuard — Security Review

> **Historical review (2026-12-27, pre-v11) + v11/v12 supersession note
> (2026-12-29):** findings below describe the versions reviewed at the
> time (public `policyMeta`/`auditorList` getters, address-bearing
> management/auditor events, `SpendAttempted`, frozen/expired distinct
> reverts, expiry valid through the expiry second, no period
> auto-reset). Since v11 (kept in current v12) those are superseded: one generic
> `Activity(timestamp)` event, no plaintext relationship getters,
> encrypted expiry/period/freeze, frozen/frozen-all/expired settle
> exactly zero in the same shape (a spend at the expiry second is
> already expired), and period `spent` auto-resets lazily when
> `periodDuration` ≥ 3600s is set (legacy `periodDuration = 0` resets
> only on re-policy). Relationships still leak via calldata,
> `msg.sender`, timing, plaintext storage slots and ERC-7984 token
> `from`/`to` events — metadata-minimised, not anonymous. Measured
> spend gas by version: v4 ~1.12M, v6 ~1.26M, v9 ~1.5M, v12 bound spend
> 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas
> not measured from receipts. Test history: v9 181+76, v10 186+77,
> v11 192+78, v12 202+96. Sourcify exact_match documented for all 4 v12
> contracts (matchIds 64254559/64254624/64254633/64254642); BscScan
> verification confirmed for all 4 via the official Etherscan keyless MCP
> (evidence: `evidence/bscscan-v12-verification.md`). Live v12 vault `0x107f59483Dd816CFa36797527704c74c22373F61`. Privacy: metadata-minimized, not
> anonymous — wallet relationships, timing/block, calldata and token
> events remain public. See the v12 addendum at the end of this file.

Date: 2026-12-27. Scope: `contracts/contracts/BlindGuard.sol`,
`contracts/contracts/interfaces/IERC7984.sol`, frontend live mode
(`frontend/src/live.ts`, `config.ts`, `abi.ts`). Method: manual review +
26 local FHEVM tests (incl. edge/access-control suite) + extended onchain
smoke on BSC testnet. This is a hackathon self-review, **not** a formal
audit; residual risk remains (see Limitations).

## Findings fixed during review

### F1 (Medium) — euint64 overflow in period-cap check
`spent + amount` wraps modulo 2^64. An amount near 2^64−1 could wrap the
sum below the period cap. It was additionally gated by the per-tx cap and
vault-balance checks, so exploitation required owner-set caps/balance near
2^64 — unrealistic for a 6-decimal stablecoin, but the pattern was wrong.
**Fix:** overflow-safe check — require `spent <= capPeriod`, then
`amount <= capPeriod - spent`. Covered by test
"huge amount near euint64 max cannot wrap spent check".

### F2 (Low) — freeze(spender) had no unfreeze
Only recovery was re-setting the policy, which silently resets `spent`
(new period). **Fix:** added `unfreeze(spender)` (owner-only) that restores
spending without resetting spent. Covered by test
"freeze blocks, unfreeze restores without resetting spent".

### F3 (Low) — setPolicy accepted zero spender / past expiry
**Fix:** `ZeroSpender` / `InvalidExpiry` reverts. Covered by tests.

## Reviewed, no hole found

- **Access control.** `setPolicy`, `freeze`, `unfreeze`, `freezeAll`,
  `unfreezeAll`, `revoke`, `withdraw`, `grantBalanceView` are `onlyOwner`;
  owner is immutable, set to deployer. Spender cannot change policy,
  withdraw, or grant views (tested). Non-whitelisted `requestSpend`
  reverts `NoPolicy` (tested).
- **Owner/spender isolation.** Policies are per-spender mappings; revoking
  or exhausting one spender does not affect another (tested). One vault =
  one owner; there is no multi-owner path to confuse.
- **FHE ACL / decryption leaks.** Caps and `spent` are `FHE.allow`-ed only
  to owner (spender/attacker decrypt attempts revert in tests).
  `lastResult`/`lastTransferred` are shared with the spender who made the
  attempt — they learn only their own pass/fail and amount moved, never
  caps, spent, or vault balance. Nothing is `makePubliclyDecryptable`.
  `grantBalanceView` forwards vault-balance decrypt to owner only.
  Settlement amount uses `FHE.allowTransient(settle, token)` — scoped to
  the token contract for that call.
- **Input proof binding.** Encrypted inputs are imported via
  `FHE.fromExternal`, which binds ciphertext+proof to sender and contract;
  replaying another user's or another contract's encrypted input does not
  verify. Replaying one's own identical spend input is just a second spend
  request and is still policy-checked and counted in `spent`.
- **Settlement correctness.** Settled amount is `FHE.select(ok, amount, 0)`;
  blocked attempts settle a real confidential transfer of exactly zero.
  `spent` is increased by the token-returned `transferred`, not the
  requested amount, so partial settlement (ERC-7984 safe-transfer clamp)
  cannot inflate or deflate accounting. `lastResult` requires
  `transferred == amount`.
- **Reentrancy / external calls.** The only external call is
  `token.confidentialTransfer` to the immutable, deployer-chosen ERC-7984
  token (live: verified cUSDCMock). No `transferAndCall` callback surface
  is used. State (`spent`, `lastResult`) updates after the call; with the
  trusted token this is not exploitable, but a malicious token chosen at
  deploy time could reenter — deployer must only wire audited tokens.
  This is a trust assumption, documented in README.
- **Policy lifecycle.** Expiry is plaintext by design (not secret) and
  enforced against `block.timestamp`; miner timestamp drift (seconds) is
  immaterial at day-scale expiries. Freeze/revoke take effect immediately
  for subsequent spends; an in-flight spend cannot be front-run into
  exceeding caps because checks read current policy state. Re-setting a
  policy resets `spent` — intended "new period" semantics, owner-only.
  Note: "period cap" is per policy period (until expiry/re-policy), not a
  rolling time window.
- **Zero/edge amounts.** Zero spend passes moving zero (harmless, counted
  as attempt). Exact-cap and exact-period-boundary spends pass; +1 base
  unit blocks (tested).
- **Frontend.** No private keys in frontend; live mode uses injected
  wallet + Zama SDK permit (EIP-712) flow. `innerHTML` uses are clearing
  containers / rendering the configured contract address from env, not
  user input. Demo mode is labelled simulation; live mode only activates
  with `VITE_BLINDGUARD_ADDRESS` set and shows the address. RPC is a
  public endpoint — a malicious RPC could misreport reads, but cannot
  forge FHE decryption permits or move funds; writes are wallet-signed.

## Known limitations (not holes, stated honestly)

1. BlindGuard protects funds **inside the vault** only. Approvals already
   granted to other contracts (the ButterSwap lesson) must still be
   revoked separately; no firewall can cancel them retroactively.
2. Spender, timing, and attempt count are public onchain; amounts, caps,
   spent, and balances are encrypted. This is confidentiality, not
   anonymity.
3. Pass/fail of an attempt is learnable by the spender (binary oracle).
   Caps cannot be probed efficiently because blocked attempts reveal
   nothing about which limit failed or by how much, and every pass counts
   against the period cap — but a patient spender can binary-search the
   per-tx cap over many periods. Mitigation in production: rate-limit
   attempts / alert owner on blocks (future work).
4. Owner key compromise = vault compromise (withdraw is owner-only by
   design). Production should use a multisig owner.
5. Token trust assumption above; cUSDCMock is a testnet mock.
6. No formal audit; invariant/fuzz campaign added in phase 6 (see below),
   beyond the 15 scenario
   tests; FHEVM coprocessor/relayer availability is an operational
   dependency for encrypt/decrypt (onchain checks themselves are
   homomorphic and do not need the relayer to settle).

## Phase 3 addendum — auditor selective disclosure (v3)

- `grantAuditor`/`revokeAuditor` owner-only; max 3 active auditors;
  zero/owner auditor and past expiry rejected; scope is one spender's
  caps/spent plus vault balance. Auditor cannot spend, withdraw, freeze,
  revoke, or grant (all tested).
- **ACL limitation (honest):** FHE `allow` grants on existing handles
  cannot be un-granted. Revocation/expiry stop *future* handles being
  shared (new spent/balance/caps handles are shared only with auditors
  active+unexpired at that moment); already-granted handles remain
  decryptable forever. Proven in local tests and onchain v3 smoke
  (post-revoke new handle denied, old handle still decrypts).
  Mitigation: short expiries; re-policy after revoking to rotate handles.
- Auditor loop is bounded (MAX_AUDITORS=3) so spend gas cannot be
  griefed by auditor count. Probing bound: see PROBING-ANALYSIS.md.

## Phase 5 — adversarial audit (2026-12-27, v4)

Method: assume malicious spender/router, malicious auditor, outside
observer, malicious token, compromised frontend/relayer, owner-key
compromise. Every contract finding below was first proven by a failing
test (`contracts/test/BlindGuardAdversarial.ts`, A1–A15; 12 of 15 failed
against v3), then fixed, then redeployed as **v4
`0x2303290061ea14ccec8094eab7cc79726895445c`** (Sourcify creation+runtime
match, matchId 63870000) with full onchain smoke
(`contracts/deployment-v4.json`). Suite now **123 passing, BlindGuard.sol only
100% line/statement coverage (that phase's run; current v6 all-files total incl. test mocks: 80.80% line / 82.34% statement)**.

### Findings fixed in v4

| # | Severity | Finding (proven against v3) | Fix |
|---|---|---|---|
| A1/A2 | **Medium** | `auditorList` grew forever: revoked/expired auditors were never removed, yet the list is iterated on every spend/withdraw. Years of auditor churn → unbounded spend gas → eventual vault DoS. (Phase-3 note claiming the loop was "bounded by MAX_AUDITORS=3" was wrong: that bounds *active* auditors, not list length.) | Revoke removes entry (swap-pop); expired pruned on each grant. List ≤3 always. Proven onchain: list empty after revoke. |
| A7 | **Medium** (malicious-token assumption) | Reentrancy: token callback into a colluding router reentered `requestSpend` before `spent` updated; two $50 spends settled against a $60 period cap ($100 extracted). | `nonReentrant` mutex on `requestSpend`/`withdraw`. |
| A6 | **Medium** (malicious-token assumption) | Token returning a lying `transferred` handle (2^64−1) wrapped encrypted `spent`, resetting period accounting. | Account `min(transferred, settle)` via `FHE.select`; spent/lastTransferred clamped to authorised settle amount. |
| A3/A4/A5 | Low (owner footgun, defence in depth) | Role confusion: active spender could be granted auditor and decrypt the caps it spends against; active auditor could be made spender; token/guard addresses could be spender/auditor. | Role-separation reverts (`AuditorIsSpender`, `SpenderIsAuditor`, `InvalidSpender`, `InvalidAuditor`). Proven onchain: spender-as-auditor reverts. |
| A11 | Low | Constructor accepted any token address; wiring a non-ERC-7984 token would brick shielded funds. | ERC-165 check for ERC-7984 interface id `0x4958f2a4`, else `InvalidToken`. |
| A8 | Low | Re-policy left stale `lastResult`/`lastTransferred` from previous period (misleading decrypt). | Reset to false/0 with ACL on setPolicy. |
| A9 | Low (UX/ops) | Owner was not auto-shared fresh balance handle after spend/withdraw (auditors were); needed extra `grantBalanceView` tx. | Balance handle shared with owner on spend/withdraw/setPolicy. Proven onchain: owner decrypted $940 with no grant tx. |
| A10 | Info | `unfreezeAll` emitted no event (monitoring asymmetry). | `UnfrozenAll` event. |

### Attacks attempted that failed (no change needed)

- **A13** Withdraw over balance: token clamps, `spent` untouched, later
  spend blocked by balance check. Correct.
- **A14** Spender replaying owner's cap ciphertext as spend input:
  rejected (input proof binds sender+contract). Cross-user/cross-contract
  replay already covered in access suite.
- **A15** Freeze front-running: spends landing before a freeze are still
  bounded by per-tx + period caps; freeze then blocks. Inherent mempool
  race, bounded by design.
- **A12 gas/log classifier:** pass and block emit identical
  `SpendAttempted` log (same topic, same log count). Live-chain gas:
  v4 legit $40 = 1,124,732 vs blocked $900 = 1,124,756 — **24 gas
  (0.002%) apart**, not a usable public classifier. (Local mock-host
  pricing shows ~9% delta; that is a mock artifact, live receipts govern.
  First-ever spend to a fresh recipient costs ~34k extra cold-storage
  gas — a one-time, amount-independent effect.)
- Auditor scope leaks (other spender caps/spent, re-policy rotation,
  re-scope, expiry boundary, max-3 slot freeing): already covered,
  re-verified; balance disclosure is vault-wide by design and stated.
- Overflow/underflow: period check overflow-safe since F1; `spent +
  accounted` cannot exceed capPeriod by construction (accounted ≤ settle
  ≤ capPeriod − spent). Near-2^64 amounts/caps tested.
- Expiry boundaries: policy spend at expiry second passes, +1s reverts;
  auditor grant is already inactive at its expiry second (stricter,
  intentional asymmetry, documented).
- No proxy/upgrade/admin backdoor: owner+token immutable, no
  delegatecall/selfdestruct/upgrade function in source or bytecode
  surface. Constructor args immutable.

### Frontend / ops audit

- No private keys in frontend; wallet-signed writes only; SDK permit
  flow. `innerHTML` contract-link rendering replaced with DOM
  `textContent` (config value was already regex-validated; hygiene fix).
  Spender address now validated on every live action (freeze/revoke/
  auditor-decrypt previously relied on viem throwing). Activity feed
  renders via `textContent` only — no log-injection XSS. Demo vs live
  modes labelled; live address shown.
- Secrets scan: no key material in repo files; keys referenced only via
  env names; `contracts/.env.deploy` is mode 0600 and gitignored
  (`.env.*` + `**/.env.deploy`); `demo-accounts.json` contains addresses
  only; 64-hex strings in docs are tx hashes. No git repo exists yet, so
  nothing has been committed — when pushing public, verify `.env.deploy`
  is absent from the first commit.
- `npm audit` (phase 5): registry policy returned 403 for the audit
  endpoint in this environment. **Closed in phase 6** via yarnpkg
  registry mirror — see phase-6 section below.
- Deployer/owner key lives only in `.env.deploy` (testnet-only). Owner
  key compromise = vault compromise (unchanged); production = multisig.
- Relayer/RPC trust: malicious RPC can misreport reads but cannot forge
  decryption permits or move funds; relayer unavailability blocks
  encrypt/decrypt UX, onchain settlement checks are homomorphic and do
  not need it. Compromised frontend could mislead the owner into signing
  a wrong policy — verify spender/caps in wallet prompt; contract-side
  caps still bound any spender.
- Decimals: contract is base-unit agnostic; frontend assumes cUSDCMock
  6 decimals (verified onchain). Wiring a different-decimals token
  requires frontend config change, display-only risk.

### Residual risks (honest, unchanged unless noted)

1. Vault-only protection; pre-existing approvals elsewhere must be
   revoked separately.
2. Spender/timing/attempt-count public; binary pass/block oracle for the
   spender; patient binary search across periods (see
   PROBING-ANALYSIS.md). Block-spam costs attacker gas, no auto-freeze
   yet (future work: attempt counter + alert).
3. Auditor ACL grants cannot be un-granted on existing handles.
4. Re-policy resets `spent` and unfreezes that spender (new-period
   semantics, owner-only) — owner must treat re-policy as granting a
   fresh period budget.
5. Token trust reduced but not eliminated: mutex + accounting clamp
   neutralise callback/lying-return attacks; a token that simply steals
   balances is still trusted custody (use audited ERC-7984 only).
6. No formal third-party audit. Fuzz campaign done in phase 6 (3,600
   ops, 0 violations); 126 tests, 100% line/statement coverage of BlindGuard.sol only (that phase's run; current v6 all-files total incl. test mocks: 80.80% line / 82.34% statement).

## Phase 6 — fuzz, dependencies, frontend live-flow (2026-12-27)

### Fuzz / property campaign
`contracts/test/BlindGuardFuzz.ts`: seeded PRNG (mulberry32) drives
random interleavings of setPolicy, requestSpend, freeze/unfreeze/
freezeAll/unfreezeAll, revoke, owner withdraw, top-up shield, auditor
grant/revoke/refresh, auditor decrypt probes, attacker spend/management
attempts and time jumps, across 3 spenders and 3 auditors, against a
plaintext model. Caps/amounts drawn from adversarial pools (0, 1 base
unit, cap−1/cap/cap+1, remaining±1, vault±1, 2^63, 2^64−1, random
uint64). Invariants asserted after **every** operation: spent ≤ period
cap per policy epoch; vault balance = shielded + top-ups − passed
spends − withdrawals (decrypted); blocked spend moves exactly 0 and
changes neither spent nor vault; lastTransferred exact; auditor can
decrypt the current spent/balance handle iff it was shared while the
auditor was active, unexpired and in scope; encrypted-value spend paths
never revert (only plaintext conditions — inactive/frozen — revert).

Evidence run: seeds **20261227, 777001, 424242 × 1,200 ops = 3,600
ops** (1,548 spends — 151 passed, 567 blocked settling zero, 830
plaintext-reverted; 428 setPolicy; 307 withdraws; 215 top-ups; 397
auditor ops; 285 freeze-family; 165 auditor decrypt probes; 140
attacker attempts). **Zero invariant violations, no bug found — no
contract change, v4 stands, no redeploy.** Logs:
`evidence/fuzz-seed-*.log`. Reproduce any seed:
`FUZZ_SEED=<seed> FUZZ_SEEDS=1 FUZZ_OPS=1200 npx hardhat test test/BlindGuardFuzz.ts`
(in-suite default 3 seeds × 150 ops). One harness bug was found and
fixed during setup (amount pool could exceed euint64 when cap = 2^64−1;
pool now clamped) — test-code only. Note: parallel fuzz processes race
on Hardhat's compile cache; run seeds sequentially or accept one rerun.

### Dependency audit (alternative route)
`npm audit` vs registry.npmjs.org: 403 policy-denied in this
environment (both packages). OSV.dev `/v1/querybatch` over 345 unique
lockfile packages: timed out. `npm audit --registry
https://registry.yarnpkg.com`: **succeeded**.
- Frontend (91 deps): **0 vulnerabilities**.
- Contracts (283 deps): 13 high entries, **one root advisory** — zod
  3.25.76 (transitive, dev-only via Hardhat toolchain)
  GHSA-mrhx-c7xc-m3w5 (memory exhaustion validating oversized
  collections; affects zod <4.6.6, no 3.x backport). Production
  contract deps (@fhevm/solidity, encrypted-types) clean; zod never
  ships to users or touches the chain, but fixed anyway: npm override
  `zod: ^4.6.6` (resolved 4.6.7) in `contracts/package.json`.
  Re-audit: **0 vulnerabilities**; full suite (126) + coverage rerun
  green on the upgraded tree. Raw JSON:
  `evidence/npm-audit-contracts.json`,
  `evidence/npm-audit-frontend.json`.

### Frontend live-flow static verification
Every live action traced against the v4 ABI/address
(`0x2303290061ea14ccec8094eab7cc79726895445c`, frontend default in
`config.ts`): connect + chain switch, USDCMock mint, shield via
WrappedToken, setPolicy (multi-value encrypt, one input proof),
requestSpend, owner decrypt (grantBalanceView + permit), auditor
grant/revoke/decrypt, freeze/revoke, withdraw + unshield, activity
feed; all button ids present in `index.html`; ABI entries match the
compiled artifact. Fixes applied in `frontend/src/live.ts`:
1. Verify `eth_chainId` == 97 after switch/add (previously a rejected
   switch still marked the wallet connected); reset account/SDK state
   on `accountsChanged`/`chainChanged`.
2. Spend guard: spending checks the **connected** wallet's policy;
   if the spender field names a different address, explain and stop
   instead of a cryptic NoPolicy revert.
3. Auditor decrypt now calls `refreshAuditorView` first — a top-up
   shield creates a balance handle never shared with auditors, so
   decrypt would have failed until the next spend.
4. Activity feed `getLogs` bounded to the last 50,000 blocks
   (`fromBlock: 'earliest'` is rejected by public RPCs).
`npm run build` clean. **Real-wallet click-through remains user-only**
(no wallet in this environment); static trace + build is what is
claimed, nothing more.

### Residual gaps (genuinely remaining)
1. No formal third-party audit (self-audit + adversarial tests + fuzz).
2. Real-wallet frontend click test + public demo hosting (user steps).
3. Residual design risks 1–5 above unchanged (vault-only scope,
   probing oracle across periods, ACL no-clawback, re-policy semantics,
   token custody trust).

## Phase 7 (2026-12-27)

Mutation testing (20 targeted mutants) found no v4 vulnerability; the
2 surviving mutants exposed test gaps on correct code paths (expired
auditor + withdraw balance sharing; partial-transfer lastResult),
now covered by killer tests verified against both mutants. Long fuzz
15,000 ops (18,600 cumulative, historical pre-v6) with 0 invariant violations. Frontend
guards unit-tested (38 tests) incl. refusal of chain 56. Residual
risks unchanged: no third-party formal audit, real-wallet frontend
click test and public hosting remain user steps, mainnet blocked on
Zama BSC-mainnet launch (planned Q1 2027), not on this code.

## Phase 8 — independent re-audit (2026-12-27, v5)

Method: assume phases 5-7 missed something. Three parallel slices:
(A) exhaustive ACL matrix + contract misc + economic/griefing,
(B) claims audit of all judge-facing docs + timing/metadata leakage,
(C) frontend deep + deploy/ops + live RPC/Sourcify verification of v4.
Contract findings proven by failing tests first
(`contracts/test/BlindGuardPhase8.ts`, 6 of 7 failed on v4), fixed,
redeployed as **v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`**
(BSC testnet; smoke PASS: shield $1,000, $40 pass, $900 drain blocked 0,
freeze/unfreeze, auditor decrypt $950/$50/$120/$50, revoke semantics,
vault $940 decrypted; `contracts/deployment-v5.json`).
Sourcify verification of v5: exact_match creation+runtime, matchId 63876518, verified 2026-12-27T03:49:15Z.

### Findings fixed in v5
| # | Severity | Finding | Fix |
|---|---|---|---|
| F-A1 | Medium (fee-token conditional) | Fee-on-transfer token reporting net: gross vault outflow could exceed period cap (3x$50 gross vs $120 cap, spent counted $75) | Spent accounted by gross vault-balance delta, clamped to settle; debit-more-than-amount/rebasing tokens documented out of scope |
| F-A2 | Low-Medium (redeploy wiring) | Constructor did not check decimals; 2-decimals token = caps 10,000x intended (phase-5 "display-only" was wrong) | Constructor requires decimals()==6 |
| F-A5 | Low | spenders[] duplicates on revoke->setPolicy | Ever-seen mapping, push once |
| F-A6 | Low | Pre-emptive freeze of unknown spender silently undone by first setPolicy | Pre-freeze preserved; explicit unfreeze required |
| F-A7 | Low | Owner-as-spender broke who-decrypts table | setPolicy rejects owner |
| F-A8 | Low | Expired spender could never become auditor (asymmetry); naive fix would let self-scope decrypt own caps | Expired spender may audit other scope; scope==auditor rejected |
| F-A10 | Low (gas) | Every spend re-allowed unchanged caps to all auditors: +~83k gas/auditor/spend paid by spender | Spend shares only new handles (balance all auditors, spent in-scope) |

### Design limitations documented (not code-fixed)
- F-A3: auditor balance disclosure is vault-wide, scope-independent
  (caps/spent scoped). Now stated in README/frontend tables.
- F-A4: auditor infers exact amount/pass-block from spent/balance deltas.
- F-A9: ACL scope accumulation across re-scope/role change; ex-auditor
  becoming spender keeps old-handle decrypt. Mitigation: re-policy to
  rotate handles after any revoke/re-scope/role change, never reuse caps.
- Metadata leakage (slice B): shield/unshield plaintext amounts bound
  vault balance; public enumeration (spenders/auditorList/policyMeta/
  auditorMeta); auditor identity/scope/expiry events; handle-change
  tracking; full receipt log graph beyond SpendAttempted; relayer/KMS/RPC
  access graph (who decrypts which handle when); decrypt-intent txs
  (grantBalanceView/refreshAuditorView); downstream unshield linkage;
  revert-state distinguisher (frozen/expired/no-policy vs blocked check).
- Claims corrected: tagline "can't game" -> "can't read" (2026-12-27 docs pass further qualified it everywhere to "can't read at rest — probing gets only a binary pass/fail oracle"); "leaks
  nothing" removed; identical-event and blocked-reveals-nothing scoped;
  probing quantified (~1.12M gas/attempt, per spender per policy-period,
  no rollover); swap -> pull-to-spender; mainnet-ready -> chain-portable,
  new deployment required; live demo -> live contract, hosting pending;
  coverage always line/statement; counts 136+38.

### Frontend/ops (slice C)
- No unlimited approve reachable: shield approves exact amount (SDK
  default 'exact'); SDK approveUnderlying max-default never called.
  No Permit2/setApprovalForAll/personal_sign. Only EIP-712 decrypt permits.
- Fixed: wallet_addEthereumChain only on 4902 (not user rejection);
  button labels disclose tx/signature counts; who-decrypts table honesty.
- Open LOW: permit TTL not pinned (SDK default, IndexedDB persistence);
  address inputs regex-only (no EIP-55 checksum confirm); env override
  can repoint guard/RPC at build time (address shown in UI); no CSP;
  single public RPC + relayer telemetry; demo/live button lookalikes.
- Ops: only secret material contracts/.env.deploy (600, gitignored);
  demo-accounts.json addresses only; NO git repo yet — first-commit
  one-way doors (demo-accounts, deployment JSONs, pitch mp4) undecided.
- v4 live-verified (code 10,619B, owner/token match, Sourcify match);
  local artifact mismatch explained: coverage-instrumented artifact,
  clean compile deployedBytecode 11,364B for v5 source.

### Wrap-up status (completed 2026-12-27)
- Full contract suite rerun: **136 passing / 0 failing** (135 phase-8
  suite + 1 added constructor decimals-revert catch test,
  `RevertingDecimalsERC7984` mock); verbatim `evidence/test-output.txt`.
- Coverage rerun for v5 source: **100.00% line / 100.00% statement BlindGuard.sol only**
  (that v5 run; current v6 all-files total incl. test mocks is 80.80% line / 82.34% statement — evidence/coverage.txt) (`evidence/coverage.txt`). First rerun was
  99.43%/99.54% (line 120 decimals catch uncovered); added test above
  closed it.
- Sourcify v5: **exact_match creation+runtime**, matchId 63876518,
  verifiedAt 2026-12-27T03:49:15Z.
- Docs claims sweep completed: current counts 136 contract + 38
  frontend, v5 address as current (v4 labelled historical), corrected
  claims per slice B across README/EVIDENCE/TEST-REPORT/RULES-CHECKLIST/
  SUBMISSION-CHECKLIST/COMPETITOR-GAP/slides/project-description/x-thread.
- Frontend 38/38 + build pass (phase-8 slice C).

## Phase 9 — audit slices: empty-proof, management reentrancy, frozen re-policy, empty vault (2026-12-27, v6)

Method: three audit slices (composition/spec assumptions, probing
economics, crypto/liveness + code). Code findings proven failing-first
in `contracts/test/BlindGuardPhase9.ts` (20 tests; 18 failed on v5 code
after the mock was made to mirror OZ `ERC7984ZeroBalance`, 2 were
normal-flow guards), fixed, redeployed as **v6 `0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28`** (BSC
testnet; smoke in `contracts/deployment-v6.json`, Sourcify
exact_match creation+runtime, matchId 63877596, verified 2026-12-27T04:14:52Z). No fix was skipped; none proved unsafe/breaking.
Legitimate SDK flows always send non-empty input proofs (frontend
`live.ts` and deploy/smoke scripts pass the SDK `inputProof` for every
encrypted input, including the batched setPolicy proof shared by both
caps), so the EmptyProof requirement breaks no legitimate flow.

### Findings fixed in v6
| # | Severity | Finding | Fix |
|---|---|---|---|
| P9-1 | High (handle reuse) | `FHE.fromExternal` with an **empty proof** accepts any existing ACL-allowed handle (and the zero handle as 0). A spender could re-spend the `lastTransferred`/balance handle value with no fresh encryption, or overwrite `lastResult` with a zero-handle spend; owner inputs could likewise reuse cap/balance handles | Non-empty proof required in `requestSpend`, `setPolicy` (both caps) and `withdraw`; new `EmptyProof` error |
| P9-2 | Medium (composition) | `nonReentrant` covered only `requestSpend`/`withdraw`. A token callback could drive an owner-contract public `execute()` into `freeze`/`setPolicy`/… mid-spend; spent could land in a new epoch possibly above the new `capPeriod` | `nonReentrant` added to `setPolicy`, `freeze`, `unfreeze`, `freezeAll`, `unfreezeAll`, `revoke`, `grantAuditor`, `revokeAuditor`, `grantBalanceView`, `refreshAuditorView` (10 tests, one per function, via `OwnerExecutor`+`ManagementAttacker` mocks; normal flows unaffected) |
| P9-3 | Medium | Re-policy of a known spender cleared `frozen`: owner lowering caps while frozen silently unfroze, and a spender could back-run the re-policy tx | `setPolicy` never clears `frozen` (pre-emptive freeze, re-policy and post-revoke alike); spent still resets; owner unfreezes explicitly. `freezeAll` semantics unchanged. Lifecycle/edge/fuzz tests updated |
| P9-4 | Low (distinguisher) | OZ ERC-7984 reverts `ERC7984ZeroBalance` when the vault balance handle is uninitialized (never shielded) instead of settling zero — a plaintext distinguisher for "vault never funded" vs encrypted block | `requestSpend`: if `!FHE.isInitialized(balBefore)`, skip the token transfer, accounted/delta = 0, still update spent (unchanged)/`lastResult` (false for amount > 0, true for amount == 0 — exactly like an initialized zero-balance vault)/`lastTransferred` = 0, share handles, emit `SpendAttempted`. `withdraw` from a never-shielded vault is likewise graceful zero (emits `Withdrawn`). All token mocks now mirror the OZ revert so the tests prove the fix |

### Composition warnings (integration contract)
- **Whitelist only spender contracts that bind initiator + recipient.**
  NEVER whitelist a generic multicall / forwarder / public router:
  anyone can encrypt an input naming that router as spender and drain
  up to `capPeriod` to themselves. The policy authenticates
  `msg.sender` only; what that contract lets strangers make it do is
  part of your security perimeter.
- **The per-tx cap is per `requestSpend` call, not per transaction.**
  A spender contract can batch N calls in one tx; the binding bound is
  `capPeriod` (and balance). Size `capPeriod` as the real loss limit.
- **Freeze front-running:** a spender watching the mempool can batch
  spends draining the remaining `capPeriod` ahead of a public panic
  freeze/revoke tx. Submit panic txs via a private mempool / bundle
  relay where available; freeze is effective after inclusion, not at
  broadcast.

### Spec / trust assumptions (stated, not guaranteed by EIP-7984)
- EIP-7984 is **Draft**. ACL behaviour, clamp-to-balance (partial)
  transfer semantics and zero-amount transfer success are OpenZeppelin /
  Zama conventions, **not spec guarantees**. BlindGuard requires an
  OZ/Zama-style token (constructor checks interface id + 6 decimals;
  fee tokens accounted by gross debit; debit-more-than-amount and
  rebasing tokens out of scope).
- **Auditor ACL grants are transferable in effect:** an auditor who can
  decrypt a handle can re-grant/publicly disclose the caps — the trust
  is on the person, not just the key. Grants also cannot be clawed
  back for handles already shared (see phase 3/5/8 notes).
- The token can make the transient settle handle persistent
  (`FHE.allow` on it): amount privacy therefore trusts the token not
  to retain/disclose settle amounts. Use audited wrappers only.
- **Never `setOperator` for the vault or owner** on the token, and
  monitor `OperatorSet(holder = vault)` events: an operator could pull
  vault funds via `confidentialTransferFrom`, bypassing policy entirely.
  BlindGuard itself never sets an operator.
- **Dust-rotation griefing:** anyone can send 1 base unit to the vault,
  rotating the balance handle and forcing owner/auditor view refresh
  (`grantBalanceView`/`refreshAuditorView`) before decrypting the fresh
  handle. Cheap griefing, no fund risk; UIs should refresh-then-decrypt.

### Probing economics (correction — see PROBING-ANALYSIS.md)
Probing on BSC is cheap in dollar terms (~$0.1/probe at 0.1 gwei with
the v5 spend at 1.265M gas; v6 gas in `deployment-v6.json`). The defence
is not probe cost: it is that probes are public, a passing probe
consumes period budget, extraction is hard-capped by `capPeriod`, and
freeze (~40k gas on v6) is ~31x cheaper than a probe. The oracle is
`min(capPerTx, remaining period headroom, vault balance)`. Re-policying
to the **same** cap value leaves a learned cap valid — rotate the value,
not just the handle, if probing is suspected.

### Crypto / liveness assumptions
- **No plaintext emergency exit** if the coprocessor/KMS dies: encrypted
  balances/caps cannot be settled or decrypted without the FHE network.
  Funds are not stealable in that state, but they are frozen until the
  network recovers. This is inherent to FHE custody, stated plainly.
- Relayer censorship is a **liveness/metadata** risk only (encrypt/
  decrypt availability and access-graph leakage), not a fund-safety or
  cap-confidentiality break.
- KMS threshold compromise = **network-wide privacy** failure (all
  handles decryptable); funds remain capped by policy — caps still bind
  even if everyone can read them.
- Frontend compromise = blind-signing risk (wallet shows ciphertext
  calldata). Mitigation flow: `setPolicy` → decrypt-verify caps as
  owner → only then shield funds. Never shield into a policy you have
  not read back.

### Invariants I1–I6 — proof sketches
Model-checked by the seeded fuzz suite (`BlindGuardFuzz.ts`, plaintext
model vs decrypted onchain state after every op; 18,600 cumulative historical pre-v6 ops
through phase 7, model updated for phase-9 frozen semantics):
- **I1 `spent <= capPeriod` per epoch.** `ok` requires
  `spent <= capPeriod` and `amount <= capPeriod - spent` (no wrapping
  addition); accounted gross debit is clamped to `settle <= amount`, so
  `spent' = spent + gross <= spent + amount <= capPeriod`. Re-policy
  resets spent to 0 in the new epoch; management reentrancy (P9-2)
  cannot swap the epoch mid-spend.
- **I2 vault conservation.** Only shield/top-up credits and
  settle/withdraw debits move the token balance; BlindGuard keeps no
  internal ledger, so vault = shielded + top-ups − passed spends −
  withdrawals by token accounting (fee tokens: gross debit counted).
- **I3 blocked spend moves 0.** `settle = select(ok, amount, 0)`;
  accounted/gross clamp to settle, so spent and vault are unchanged;
  empty-vault path (P9-4) skips the transfer with accounted = 0.
- **I4 `lastTransferred` = actual moved.** It stores `accounted`
  (token-reported, clamped to settle), and `lastResult` additionally
  requires `accounted == amount`.
- **I5 auditor decrypt iff shared while active+unexpired in scope.**
  Sharing happens only in grant/refresh/setPolicy/spend/withdraw paths,
  each gated on active+unexpired (caps/spent scoped, balance
  vault-wide); ACL persistence on old handles is the documented
  exception, not a sharing-path leak.
- **I6 encrypted-value paths never revert.** Active, unfrozen,
  unexpired spends always land (full or zero): overflow-safe checks,
  clamp accounting, empty-vault skip (P9-4). Plaintext-state reverts
  (frozen/expired/no-policy/empty-proof) are public-state by design.

### Rules alignment (phase 9 verdict vs RULES-CHECKLIST.md)
Phase 9 is security hardening **inside** the existing confidential-
finance use case — no new use case, no drift from track direction.
Zama Protocol + ERC-7984 settlement + BSC testnet deployment (v6) +
encrypted limits / confidential stablecoin payments + selective
disclosure remain exactly the HackQuest/Zama-track ask. Ready:
code, docs, slides, project description, X thread draft, pitch script.
Pending user accounts/actions: public GitHub, hosted demo, video
upload, X post, HackQuest registration/submission. Known sync item:
the pitch video file and `evidence/proof-sheet.html` are stale (108
tests, old contract address) and must be regenerated against v6 —
**pending user go-ahead; not regenerated in phase 9.**

## Phase 10 slice C — frontend UX red-team hardening (2026-12-27)
Self-fixable clean-room/UX findings fixed in frontend only (no contract
change, v6 unchanged): env-override red banner + pre-write `token()` ===
cUSDCMock verification on every write (lookalike/override contract cannot
receive shield/spend signatures); EIP-55 checksum enforcement on
spender/auditor inputs with confirm dialogs echoing full address,
caps/expiry, consequence and clipboard-swap warning for
setPolicy/grantAuditor/freeze/revoke; in-flight button disabling prevents
double-submit; Unfreeze exposed in UI; safe order numbered
(setPolicy → decrypt-verify → shield); tx/signature counts on every button;
decrypt-permit scope (BlindGuard + cUSDCMock only, SDK-stored until expiry)
explained pre-click; DEMO/LIVE label prefixes; demo attacker-view log split
from result log; auditor irrevocable-handle + vault-wide-balance warning at
the grant button; Sourcify link + checksummed address. 52 frontend tests
(+13), build green. Residual: confirm dialogs are `window.confirm` (spoofable
only by a compromised page itself — same trust boundary as the rest of the
frontend; decrypt-verify-before-shield remains the mitigation), permit TTL
is SDK-managed and not pinned in UI copy beyond that, DOM/wallet flow still
has no browser harness.

## v12 fix-pass addendum (2026-12-29, current deployment)

Live: vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig
sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (BSC testnet 97; Sourcify exact_match all 4, matchIds
64254559/64254624/64254633/64254642; BscScan testnet verified for all 4,
evidence: `evidence/bscscan-v12-verification.md`). Smoke: legit $40 pass tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`
gasUsed 1,861,306; $900 blocked $0 tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605` gasUsed 1,784,605; frozen $10
blocked $0 tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109` gasUsed 1,784,605. Tests 202 contract + 96 frontend
(+10 contract in `BlindGuardFix2912.ts`; frontend 78 → 96, incl. 8 in `frontend/test/fix2912.test.ts` and the v12 default-address tests in `frontend/test/v12.test.ts`).
Coverage/fuzz/mutation were not re-run for v12 (last measured on v11 or earlier).

Fixes closed in v12 (each with a regression test):
- OwnerMultisig: confirm/execute/revoke on a nonexistent id revert; zero target
  reverts; `revokeConfirmation` can drop a tx below threshold and re-confirm
  restores it; owner rotation/threshold changes only via multisig self-call and a
  removed owner's confirmation stops counting; submitted txs expire after TX_TTL
  (confirm and execute revert).
- Timelock: queue+execute now also covers clearBound, unfreeze/unfreeze-all,
  grantAuditor, guardian removal and ownership transfer; freeze remains instant
  (panic path). First guardian set is instant, removal queues; a pre-timelock
  ownership nomination cannot accept after timelock is enabled. Queued actions
  expire after their execution window and are stale for a new owner (including
  after a queue reset).
- BoundSpendRouter: clear + re-bind of the same router resumes the nonce instead
  of wedging future bound spends.
- Policy bounds: expiry/period values above uint64 max revert instead of silently
  truncating (uint64 max itself works).
- Factory: immutable allowed token enforced for new vaults (zero = legacy
  unrestricted, stated honestly).
- Frontend: own vault required (shared vault inspect-only), reverted receipts
  never shown as success, timelock execute/cancel UI, auditor grant excludes
  balance, no one-time key generation in UI, period-aware cap functions,
  stored-vault re-verification. Frontend default addresses are synced to v12
  (vault/factory/router/multisig; 96/96 tests, build successful).

Residual / honest limits unchanged: metadata-minimized, **not anonymous** —
wallet relationships, calldata addresses, `msg.sender`, timing/block, gas payer
and ERC-7984 token-transfer `from`/`to` events remain public, plaintext storage
slots remain readable if the address is known, pass/fail is binary-visible to the
spender, probing is cooldown-rate-limited not eliminated, old auditor handles
stay decryptable, freeze can be front-run in a public mempool (private-relay
runbook), sample multisig is unaudited (production needs Safe + hardware keys),
no third-party audit, no real partner router yet, not mainnet-ready as-is.
