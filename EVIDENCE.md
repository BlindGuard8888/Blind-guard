# BlindGuard — Evidence pack (judge-grade)

> **Current submission: BlindGuard v14 Silent Duress (BSC testnet 97).** Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Same wallet and spend function: normal code spends normally; duress code settles only a $40 decoy, auto sealed-freezes main funds, and increments an encrypted guardian alert. Tests: 224 contract + 96 frontend passing. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (evidence/coverage.txt). Judge mode creates fresh vaults through the unchanged v13 factory, then re-verifies the recorded v14 silent-duress vault code and three duress receipts live on-chain; a fresh v14 vault is not factory-created because a factory embedding the 24,488-byte v14 vault would exceed EIP-170. Sections below describing v12/v11 are historical milestones unless stated otherwise.


> **v14 silent duress (submission version, 2027-01-02, BSC testnet 97):** vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, BoundSpendRouter `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Normal $40 passed; forced $900 with the duress code settled only the $40 total decoy budget, auto sealed-froze main funds (next normal $10 blocked at $0), encrypted alert counter decryptable only by guardian and owner. Sourcify match vault 65125372 / router 65125388. Tests: 224 contract + 96 frontend passing; verbatim logs `evidence/test-output-v14.txt` and `evidence/frontend-test-output-v14.txt`. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol. v13/v12 sections below are historical milestones.

> **Historical v12 (2026-12-29, BSC testnet 97):** vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig; timelock 3600s + probe cooldown 3600s enabled). Smoke: legit $40 PASS (moved $40, tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, gasUsed 1,861,306), $900 drain BLOCKED (moved $0, tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, gasUsed 1,784,605), frozen $10 BLOCKED (moved $0, generic `Activity` event, tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, gasUsed 1,784,605). Tests: contract 202 passing, frontend 96 passing. Sourcify exact_match for all 4 v12 contracts (vault matchId 64254559, factory 64254624, BoundSpendRouter 64254633, OwnerMultisig 64254642). BscScan testnet verification is **confirmed for all 4 contracts** (verified source returned via the official Etherscan keyless MCP; evidence in `evidence/bscscan-v12-verification.md`). v12 keeps the v11 metadata minimization (one generic `Activity(timestamp)` event for every application action, no spender/auditor/recipient/expiry in BlindGuard logs, public relationship getters removed, expiry/period/freeze state FHE-encrypted, constant-shape spend settling exactly zero when frozen/frozen-all/expired) and adds the 2026-12-29 fix pass: multisig nonexistent-id/zero-target reverts, confirmation revoke, owner rotation/threshold only via multisig self-call, submitted-tx TTL expiry; timelock coverage extended to clearBound/unfreeze(-all)/grantAuditor/guardian-removal/ownership transfer (freeze stays instant), queued-action expiry and stale-owner invalidation; bound-router clear + re-bind resumes the nonce instead of wedging; expiry/period above uint64 max revert instead of truncating; factory immutable allowed-token enforcement. Honest privacy limit: metadata-minimized, **not anonymous** — wallet relationships, calldata addresses, `msg.sender`, timing/block, gas payer and ERC-7984 token-transfer `from`/`to` events remain public, and some plaintext state (auditor expiry/scope, bound initiator/recipient) remains readable via storage slots if the address is known. See `V12-HARDENING.md` (and `V11-HARDENING.md` for the metadata design). Coverage was last re-measured on v11 (87.16% line / 88.35% statement BlindGuard.sol; coverage run 181/192 passing, 11 KMS decrypt clock-skew failures; normal v11 suite 192/192) and has **not** been re-measured on v12. The v12 pitch video is rendered: `evidence/blindguard-pitch-v12.mp4` (144.5s, narration 202+96, script `VIDEO-SCRIPT-V12.md`); historical upload note superseded; the linked video is the v12 historical recording linked in README. The v11 cut `evidence/blindguard-pitch.mp4` (130.3s, 192+78) is historical only. Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (192+78 tests at that milestone), historical v10 vault `0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C` (186+77), historical v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`.


**Claim -> proof. Nothing in this file is asserted without a link, a tx hash,
or a verbatim output file in `evidence/`.**

## Current submission body — v14 Silent Duress

- Current version: **v14 Silent Duress** on BSC testnet 97. Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`; router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`; factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`.
- Story: $40 passes. Forced $900 with a duress code settles only the $40 decoy budget — and outsiders cannot see the limit. Silent Duress uses the same wallet and spend function: a normal code spends normally; a duress code settles only a $40 decoy, auto sealed-freezes main funds, and increments an encrypted guardian alert.
- Proof: normal $40 passed; forced $900 settled only $40 decoy; next normal $10 blocked at $0. Tests: **224 contract + 96 frontend passing** (`evidence/test-output-v14.txt`, `evidence/frontend-test-output-v14.txt`).
- Judge mode creates fresh vaults through the v13 factory, then re-verifies the recorded v14 duress vault and receipts live on-chain; a fresh v14 vault is not factory-created (EIP-170 size limit), stated plainly.
- Honest limits: testnet only, unaudited; wallet addresses, timing, transaction existence and token-transfer events remain public; metadata-minimized confidentiality, not full anonymity.
- Coverage: see `evidence/coverage.txt` for the measured version and log; do not read historical coverage as v14 coverage unless that file says v14.
- Fuzz logs in `evidence/` are historical unless named v14; current v14 proof is the 224+96 test logs and on-chain duress receipts above.

## Historical milestones (v13 / v12 / earlier)

Everything below this heading is historical context, not the current submission, unless a line explicitly says v14.


## 60-second judge path

1. Live contract **v14 silent duress (submission version)**: vault [0xffa0ea96500e6b51ead2e5c7a5e3927aee100362](https://testnet.bscscan.com/address/0xffa0ea96500e6b51ead2e5c7a5e3927aee100362) · BoundSpendRouter `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9` · factory unchanged **v13** `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542` (v14 vault deployed directly; judge mode creates vaults through the v13 factory, and the shared inspect-only vault on the demo is the historical v12 vault) — Sourcify match vault 65125372 / router 65125388; full record in `contracts/deployment-v14.json`, design in `V14-SILENT-DURESS.md`.
2. v14 smoke: normal $40 passed (tx `0x114a9bb116b9d87b14f0ec5841dc098ffcd283f872993118969631830bcf6087`), forced $900 with the duress code settled only the $40 total decoy budget and auto sealed-froze main funds (tx `0xd35cbd0345b83fa6f3916022db19c048515593b95757a16553155be996679c21`), next normal $10 blocked at $0 (tx `0x9831b2ff6a97b25ed09cb2e520bdbce0442f15132cce6cae8cddcc2e7cf1da48`); encrypted alert counter decryptable only by guardian and owner.
3. Tests: **224 contract + 96 frontend passing, 0 failing** (v14) — verbatim contract run in [`evidence/test-output-v14.txt`](evidence/test-output-v14.txt), verbatim frontend run in [`evidence/frontend-test-output-v14.txt`](evidence/frontend-test-output-v14.txt); **coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol; historical v11 coverage 87.16% / 88.35%** — [`evidence/coverage.txt`](evidence/coverage.txt). Historical milestones: v13 205+96, v12 202+96, v11 192+78 (sections below).
4. Demo: https://blindguard8888.github.io/Blind-guard/ (JUDGE MODE runs real testnet transactions; creates via the v13 factory, shared inspect-only vault is historical v12) · GitHub: https://github.com/BlindGuard8888/Blind-guard · pitch video is the historical v12 cut (144.5s, narration 202+96): `evidence/blindguard-pitch-v12.mp4`.
5. Rerun everything: reproduction commands at the bottom of this file.

## Test evidence (core)

| Metric | Value | Proof |
|---|---|---|
| Automated tests | **224 contract + 96 frontend passing / 0 failing** (current submission v14; historical milestones: v13 205+96, v12 202+96, v11 192+78, v10 186+77, v9 181+76) | `evidence/test-output-v14.txt` + `evidence/frontend-test-output-v14.txt` (verbatim) |
| BlindGuard.sol coverage | **coverage 89.11% line / 89.65% statement BlindGuard.sol re-measured on v14 (coverage run 185/224 passing; 39 KMS mock decrypt clock-skew failures under coverage instrumentation, normal v14 suite 224/224; historical v11 coverage 87.16% / 88.35%)** | `evidence/coverage.txt` + `evidence/coverage-v14-run.log` (`npm run test:coverage`) |
| All-files coverage total (v14 run) | **83.37% line / 84.74% statement** (incl. test mocks; historical v11 run 81.16% / 82.80%) | same file, stated honestly |
| Onchain smoke txs RPC-verified | **25 txs scoped to v2/v3** (14 v3 + 11 v2), all `status=1`, gas matches records; v4 smoke txs are recorded in `contracts/deployment-v4.json` (table below) but are **not** part of that 25-tx RPC-verification dump; historical v5 | `evidence/tx-verification.json` (hash, block, gas, from/to, log count per tx) |
| Model-based check | 20-spend deterministic sequence vs plaintext policy model, exact at every step | test `deterministic 20-spend sequence…` in Boundaries suite |
| Fuzz campaign (phase 6) | **3,600 random ops** (3 seeds × 1,200), 0 invariant violations, 0 bugs | `evidence/fuzz-seed-20261227.log`, `evidence/fuzz-seed-777001.log`, `evidence/fuzz-seed-424242.log` |
| Dependency audit (phase 6) | **0 vulnerabilities** contracts (283 deps) + frontend (91 deps) after zod override | `evidence/npm-audit-contracts.json`, `evidence/npm-audit-frontend.json` |

Test breakdown by suite (historical pre-phase-8 mapping: rows below name the old `SpendAttempted`/management/auditor events and `policyMeta`/`auditorList` getters of that version — superseded since v11 (kept in v12) by the single generic `Activity(timestamp)` event, no plaintext relationship getters, frozen/expired settle exactly zero, and expiry at the expiry second already expired; 128 pre-phase-8 tests mapped individually below; the 8 phase-8 tests are listed by title in the phase-8 note after the tables — not every one of the 136 is individually mapped in the tables below):


- **BlindGuard (ERC-7984 settlement)** — 4 tests
- **BlindGuard access control, ACL denials, proofs, events** — 23 tests
- **BlindGuard auditor selective disclosure** — 11 tests
- **BlindGuard auditor disclosure — extended** — 13 tests
- **BlindGuard amount boundaries + invariants** — 24 tests
- **BlindGuard edge cases + access control** — 11 tests
- **BlindGuard policy lifecycle + expiry** — 22 tests
- **BlindGuard adversarial audit (phase 5)** — 15 tests
- **BlindGuard fuzz (seeded sequence vs plaintext model)** — 3 tests (150 ops/seed in-suite; 1,200/seed in evidence campaign)

- **BlindGuard mutation killers (phase 7)** — 2 tests
- **BlindGuard phase-8 re-audit** — 7 tests (fee-token gross-debit accounting; constructor rejects non-6-decimals token; revoke + re-policy does not duplicate spenders entry; freeze before first policy preserved by setPolicy; setPolicy rejects owner as spender; expired spender can be auditor for other scope, not own; auditor balance disclosure is vault-wide, caps remain scoped)

Total: **136 contract tests** (128 pre-phase-8 + 8 phase-8; +38 frontend unit tests).

### Pre-phase-8 tests (128) -> what they prove -> judging criterion

(Phase-8's 7 tests are listed by title in the breakdown above; this heading is deliberately narrowed so it does not claim all 136 are mapped row-by-row.)


#### BlindGuard (ERC-7984 settlement) (4)

| # | Test | What it proves | Criterion |
|---|---|---|---|
| 1 | legit spend settles real ERC-7984 tokens; Butter drain moves zero | Legit spend settles real ERC-7984 tokens; Butter drain moves zero | Functionality · encrypted limits |
| 2 | period cap stops slow-drain probing under the per-tx cap | Period cap stops slow-drain probing under the per-tx cap | Functionality · encrypted limits |
| 3 | non-whitelisted attacker, freeze and revoke all block spends | Non-whitelisted attacker, freeze and revoke all block spends | Technical execution · access control |
| 4 | owner withdraw settles tokens back to owner; non-owner cannot | Owner withdraw settles tokens back to owner; non-owner cannot | Technical execution · access control |

#### BlindGuard access control, ACL denials, proofs, events (23)

| # | Test | What it proves | Criterion |
|---|---|---|---|
| 1 | non-owner cannot call setPolicy | Non-owner cannot call setPolicy | Technical execution · access control |
| 2 | non-owner cannot call freeze | Non-owner cannot call freeze | Technical execution · access control |
| 3 | non-owner cannot call unfreeze | Non-owner cannot call unfreeze | Technical execution · access control |
| 4 | non-owner cannot call revoke | Non-owner cannot call revoke | Technical execution · access control |
| 5 | non-owner cannot call freezeAll | Non-owner cannot call freezeAll | Technical execution · access control |
| 6 | non-owner cannot call unfreezeAll | Non-owner cannot call unfreezeAll | Technical execution · access control |
| 7 | non-owner cannot call withdraw | Non-owner cannot call withdraw | Technical execution · access control |
| 8 | non-owner cannot call grantBalanceView | Non-owner cannot call grantBalanceView | Technical execution · access control |
| 9 | non-owner cannot call grantAuditor | Non-owner cannot call grantAuditor | Confidentiality design · selective disclosure |
| 10 | non-owner cannot call revokeAuditor | Non-owner cannot call revokeAuditor | Confidentiality design · selective disclosure |
| 11 | refreshAuditorView for unknown auditor reverts even for owner | RefreshAuditorView for unknown auditor reverts even for owner | Confidentiality design · selective disclosure |
| 12 | spender cannot decrypt period cap | Spender cannot decrypt period cap | Confidentiality design |
| 13 | spender cannot decrypt cumulative spent | Spender cannot decrypt cumulative spent | Confidentiality design |
| 14 | spender cannot decrypt vault balance | Spender cannot decrypt vault balance | Confidentiality design |
| 15 | spender decrypts own lastResult; attacker cannot | Spender decrypts own lastResult; attacker cannot | Confidentiality design |
| 16 | spender decrypts own lastTransferred; attacker cannot | Spender decrypts own lastTransferred; attacker cannot | Confidentiality design |
| 17 | auditor is not shared lastResult/lastTransferred (caps/spent/balance only) | Auditor is not shared lastResult/lastTransferred (caps/spent/balance only) | Confidentiality design · selective disclosure |
| 18 | input proof bound to another user cannot be replayed by the spender | Input proof bound to another user cannot be replayed by the spender | Confidentiality design |
| 19 | input proof bound to another contract cannot be used on BlindGuard | Input proof bound to another contract cannot be used on BlindGuard | Confidentiality design |
| 20 | cap input proof bound to non-owner cannot set policy even via owner call | Cap input proof bound to non-owner cannot set policy even via owner call | Confidentiality design |
| 21 | pass and block emit identical SpendAttempted shape | Pass and encrypted-check block (active, unfrozen policy) emit identical BlindGuard `SpendAttempted` shape only — full receipt/token logs not claimed identical | Confidentiality design |
| 22 | management events emitted with correct args | Management events emitted with correct args | Confidentiality design |
| 23 | auditor grant/revoke events emitted with scope and expiry | Auditor grant/revoke events emitted with scope and expiry | Confidentiality design · selective disclosure |

#### BlindGuard auditor selective disclosure (11)

| # | Test | What it proves | Criterion |
|---|---|---|---|
| 1 | auditor decrypts granted caps/spent/balance, cannot move funds or manage | Auditor decrypts granted caps/spent/balance, cannot move funds or manage | Confidentiality design · selective disclosure |
| 2 | active auditor sees new spent/balance handles after later spends | Active auditor sees new spent/balance handles after later spends | Confidentiality design · selective disclosure |
| 3 | revoke stops future handles; already-granted handle stays decryptable (ACL limit) | Revoke stops future handles; already-granted handle stays decryptable (ACL limit) | Confidentiality design · selective disclosure |
| 4 | expiry stops future handles and refresh | Expiry stops future handles and refresh | Confidentiality design · selective disclosure |
| 5 | scope isolation: auditor of router cannot decrypt router2 caps | Scope isolation: auditor of router cannot decrypt router2 caps | Confidentiality design · selective disclosure |
| 6 | grant validation: zero/owner/past-expiry rejected, max 3 active auditors | Grant validation: zero/owner/past-expiry rejected, max 3 active auditors | Confidentiality design · selective disclosure |
| 7 | grant before policy exists; setPolicy shares new handles with active auditor | Grant before policy exists; setPolicy shares new handles with active auditor | Confidentiality design · selective disclosure |
| 8 | refreshAuditorView by auditor re-shares current handles | RefreshAuditorView by auditor re-shares current handles | Confidentiality design · selective disclosure |
| 9 | grantAuditor rejects zero spender; revoke unknown auditor rejects | GrantAuditor rejects zero spender; revoke unknown auditor rejects | Confidentiality design · selective disclosure |
| 10 | re-policy after auditor revoke rotates caps handles away from auditor | Re-policy after auditor revoke rotates caps handles away from auditor | Confidentiality design · selective disclosure |
| 11 | auditor sees withdraw balance change while grant active | Auditor sees withdraw balance change while grant active | Confidentiality design · selective disclosure |

#### BlindGuard auditor disclosure — extended (13)

| # | Test | What it proves | Criterion |
|---|---|---|---|
| 1 | re-grant updates expiry without duplicating auditorList entry | Re-grant updates expiry without duplicating auditorList entry | Confidentiality design · selective disclosure |
| 2 | re-grant after revoke restores access to future handles | Re-grant after revoke restores access to future handles | Confidentiality design · selective disclosure |
| 3 | re-grant after expiry restores access and active flag | Re-grant after expiry restores access and active flag | Confidentiality design · selective disclosure |
| 4 | auditor expiry boundary: at expiry timestamp grant is already inactive | Auditor expiry boundary: at expiry timestamp grant is already inactive | Confidentiality design · selective disclosure |
| 5 | max-3 slot is freed when an auditor grant expires | Max-3 slot is freed when an auditor grant expires | Confidentiality design · selective disclosure |
| 6 | re-scoping auditor to another spender cuts future handles of old scope | Re-scoping auditor to another spender cuts future handles of old scope | Confidentiality design · selective disclosure |
| 7 | auditor sees vault balance move from other spender, not their spent | Auditor sees vault balance move from other spender, not their spent | Confidentiality design · selective disclosure |
| 8 | scoped policy revoked: auditor keeps old caps view, balance still updates | Scoped policy revoked: auditor keeps old caps view, balance still updates | Confidentiality design · selective disclosure |
| 9 | two auditors with different scopes each see only their own policy | Two auditors with different scopes each see only their own policy | Confidentiality design · selective disclosure |
| 10 | auditor grant expiring does not affect owner or spender operation | Auditor grant expiring does not affect owner or spender operation | Confidentiality design · selective disclosure |
| 11 | revoking an already-revoked auditor reverts | Revoking an already-revoked auditor reverts | Confidentiality design · selective disclosure |
| 12 | before any grant, auditor decrypts nothing: period cap, spent, balance denied | Before any grant, auditor decrypts nothing: period cap, spent, balance denied | Confidentiality design · selective disclosure |
| 13 | grant scoped to spender with no policy yet: balance only, caps after setPolicy | Grant scoped to spender with no policy yet: balance only, caps after setPolicy | Confidentiality design · selective disclosure |

> Auditor scope note: caps/spent are scoped to the auditor's spender; balance disclosure is **vault-wide**, so balance deltas can reveal aggregate other-spender/withdrawal activity. Old handles remain decryptable forever; rotate via re-policy before relying on ex-auditor/re-scope changes.

#### BlindGuard amount boundaries + invariants (24)

| # | Test | What it proves | Criterion |
|---|---|---|---|
| 1 | one base unit (0.000001) passes and is accounted exactly | One base unit (0.000001) passes and is accounted exactly | Technical execution |
| 2 | cap minus one base unit passes | Cap minus one base unit passes | Functionality · encrypted limits |
| 3 | twice the per-tx cap blocked; spent, balances, lastTransferred invariant | Twice the per-tx cap blocked; spent, balances, lastTransferred invariant | Functionality · encrypted limits |
| 4 | amount equal to whole vault but over cap moves zero, never partial | Amount equal to whole vault but over cap moves zero, never partial | Functionality · encrypted limits |
| 5 | caps above vault: spend exactly the vault passes, next base unit blocks | Caps above vault: spend exactly the vault passes, next base unit blocks | Functionality · encrypted limits |
| 6 | spend above vault within caps settles zero, not a partial fill | Spend above vault within caps settles zero, not a partial fill | Functionality · encrypted limits |
| 7 | zero per-tx cap: one base unit blocked, zero amount passes | Zero per-tx cap: one base unit blocked, zero amount passes | Functionality · encrypted limits |
| 8 | zero period cap: one base unit blocked, zero amount passes | Zero period cap: one base unit blocked, zero amount passes | Functionality · encrypted limits |
| 9 | both caps zero: policy exists but nothing can move | Both caps zero: policy exists but nothing can move | Functionality · encrypted limits |
| 10 | per-tx cap above period cap: period cap is the binding limit | Per-tx cap above period cap: period cap is the binding limit | Functionality · encrypted limits |
| 11 | uneven accumulation 49+49+22 lands exactly on period cap | Uneven accumulation 49+49+22 lands exactly on period cap | Functionality · encrypted limits |
| 12 | blocked overshoot does not consume period headroom | Blocked overshoot does not consume period headroom | Functionality · encrypted limits |
| 13 | blocked per-tx attempt does not consume period headroom | Blocked per-tx attempt does not consume period headroom | Functionality · encrypted limits |
| 14 | blocked huge attempt does not poison later legitimate spends | Blocked huge attempt does not poison later legitimate spends | Functionality · encrypted limits |
| 15 | deterministic 20-spend sequence matches a plaintext policy model exactly | Deterministic 20-spend sequence matches a plaintext policy model exactly | Functionality · encrypted limits |
| 16 | caps at euint64 max: full-vault spend passes without wraparound | Caps at euint64 max: full-vault spend passes without wraparound | Functionality · encrypted limits |
| 17 | period cap at euint64 max with normal per-tx cap accumulates safely | Period cap at euint64 max with normal per-tx cap accumulates safely | Functionality · encrypted limits |
| 18 | amount 2^63 blocked under normal caps | Amount 2^63 blocked under normal caps | Functionality · encrypted limits |
| 19 | amount max-1 after prior spend cannot wrap the period check | Amount max-1 after prior spend cannot wrap the period check | Functionality · encrypted limits |
| 20 | withdraw zero moves nothing and keeps vault intact | Withdraw zero moves nothing and keeps vault intact | Functionality · encrypted limits |
| 21 | withdraw exactly the whole vault empties it | Withdraw exactly the whole vault empties it | Functionality · encrypted limits |
| 22 | withdraw from empty vault clamps to zero without reverting | Withdraw from empty vault clamps to zero without reverting | Functionality · encrypted limits |
| 23 | withdraw vault plus one base unit clamps to the vault balance | Withdraw vault plus one base unit clamps to the vault balance | Functionality · encrypted limits |
| 24 | topping up the vault after depletion re-enables in-policy spends | Topping up the vault after depletion re-enables in-policy spends | Functionality · encrypted limits |

#### BlindGuard edge cases + access control (11)

| # | Test | What it proves | Criterion |
|---|---|---|---|
| 1 | exact per-tx cap passes; cap + 1 base unit blocked | Exact per-tx cap passes; cap + 1 base unit blocked | Functionality · encrypted limits |
| 2 | zero amount spend passes moving zero, spent unchanged | Zero amount spend passes moving zero, spent unchanged | Functionality · encrypted limits |
| 3 | many small spends accumulate to period cap then block | Many small spends accumulate to period cap then block | Functionality · encrypted limits |
| 4 | huge amount near euint64 max cannot wrap spent check | Huge amount near euint64 max cannot wrap spent check | Technical execution |
| 5 | setPolicy rejects zero spender and past expiry; non-owner cannot manage policy | SetPolicy rejects zero spender and past expiry; non-owner cannot manage policy | Technical execution · access control |
| 6 | freeze blocks, unfreeze restores without resetting spent | Freeze blocks, unfreeze restores without resetting spent | Functionality · owner control |
| 7 | freezeAll blocks everyone; unfreezeAll restores | FreezeAll blocks everyone; unfreezeAll restores | Functionality · owner control |
| 8 | revoke blocks; re-policy reactivates with fresh spent | Revoke blocks; re-policy reactivates with fresh spent | Functionality · owner control |
| 9 | second spender policy is isolated from first | Second spender policy is isolated from first | Functionality · encrypted limits |
| 10 | spender cannot decrypt caps; owner can | Spender cannot decrypt caps; owner can | Confidentiality design |
| 11 | withdraw partial then over-balance clamps to remaining (token safe-transfer) | Withdraw partial then over-balance clamps to remaining (token safe-transfer) | Functionality · encrypted limits |

#### BlindGuard policy lifecycle + expiry (22)

| # | Test | What it proves | Criterion |
|---|---|---|---|
| 1 | constructor rejects zero token; owner/token/MAX_AUDITORS/frozenAll defaults | Constructor rejects zero token; owner/token/MAX_AUDITORS/frozenAll defaults | Confidentiality design · selective disclosure |
| 2 | policyMeta and auditorMeta default to inactive for unknown addresses | PolicyMeta and auditorMeta default to inactive for unknown addresses | Confidentiality design · selective disclosure |
| 3 | spenders list appends once per spender, re-policy does not duplicate | Spenders list appends once per spender, re-policy does not duplicate | Functionality · owner control |
| 4 | re-policy with lower caps replaces limits and resets spent | Re-policy with lower caps replaces limits and resets spent | Functionality · owner control |
| 5 | re-policy with higher caps and later expiry updates meta | Re-policy with higher caps and later expiry updates meta | Functionality · owner control |
| 6 | re-policy while individually frozen clears the freeze | Re-policy while individually frozen clears the freeze | Functionality · owner control |
| 7 | re-policy while freezeAll active stays blocked until unfreezeAll | Re-policy while freezeAll active stays blocked until unfreezeAll | Functionality · owner control |
| 8 | freeze on unknown spender is cleared by later setPolicy | Freeze on unknown spender is cleared by later setPolicy | Functionality · owner control |
| 9 | revoke on unknown spender leaves it inactive and unable to spend | Revoke on unknown spender leaves it inactive and unable to spend | Functionality · owner control |
| 10 | unfreeze does not reactivate a revoked policy | Unfreeze does not reactivate a revoked policy | Functionality · owner control |
| 11 | freezeAll + revoke + unfreezeAll: revoked stays revoked, others recover | FreezeAll + revoke + unfreezeAll: revoked stays revoked, others recover | Functionality · owner control |
| 12 | freezing one of three spenders leaves the other two working | Freezing one of three spenders leaves the other two working | Functionality · encrypted limits |
| 13 | spenders share one vault: caps isolated, balance is the shared constraint | Spenders share one vault: caps isolated, balance is the shared constraint | Functionality · encrypted limits |
| 14 | spend exactly at the expiry timestamp still passes | Spend exactly at the expiry timestamp still passes | Functionality · owner control |
| 15 | spend one second after expiry reverts PolicyExpired | Spend one second after expiry reverts PolicyExpired | Functionality · owner control |
| 16 | setPolicy with expiry equal to block timestamp reverts InvalidExpiry | SetPolicy with expiry equal to block timestamp reverts InvalidExpiry | Functionality · owner control |
| 17 | freeze/unfreeze cannot revive an expired policy | Freeze/unfreeze cannot revive an expired policy | Functionality · owner control |
| 18 | re-policy after expiry revives spender with fresh spent | Re-policy after expiry revives spender with fresh spent | Functionality · owner control |
| 19 | owner can also be a whitelisted spender under its own policy | Owner can also be a whitelisted spender under its own policy | Technical execution · access control |
| 20 | owner withdraw bypasses freezeAll and individual freeze | Owner withdraw bypasses freezeAll and individual freeze | Functionality · owner control |
| 21 | double freeze and double unfreeze are idempotent | Double freeze and double unfreeze are idempotent | Functionality · owner control |
| 22 | double freezeAll/unfreezeAll are idempotent and flag reads back | Double freezeAll/unfreezeAll are idempotent and flag reads back | Functionality · owner control |

## Onchain smoke evidence — v3 (historical deployment; v4 below, historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, Sourcify exact_match creation+runtime, matchId 63876518)

Network: BNB Smart Chain Testnet (chain 97). Token: ERC-7984 cUSDCMock
`0xbD875FBC6048461f703691793049Da082CeF9e78`. Policy: encrypted caps
$50/tx + $120/period, vault shielded $1,000. Amounts/caps are encrypted
onchain; decrypted values below were read by authorized parties (owner /
granted auditor) via the Zama SDK during the smoke run. The v2/v3 hashes in this section (25 txs total) were re-verified against a public BSC-testnet RPC on 2026-12-27
(receipt exists, `status=1`, gasUsed matches the smoke record exactly) —
raw verification dump: `evidence/tx-verification.json`. That verification claim is scoped to v2/v3; v4 txs below are recorded in `contracts/deployment-v4.json`, and v5 is pending.

| Step | Decrypted before -> after | Tx | Block | Gas |
|---|---|---|---|---|

| deployBlindGuardV3 | contract live, 9,144 bytes code onchain | [0x93d3699b…](https://testnet.bscscan.com/tx/0x93d3699b330a370ed99c5e1d0c4fd0cd13ac4350dff3d22028f8159479551100) | 150829400 | 2,110,454 |
| mintUSDCMock | owner minted 1,000 USDCMock (testnet mock) | [0x3326df81…](https://testnet.bscscan.com/tx/0x3326df81348e9abd6be4f2baaab4ae4a18f5724a193f5a5046f42488016b7c4f) | 150829402 | 52,563 |
| approveWrapper | wrapper approval for shield step only | [0xcc3b2d5e…](https://testnet.bscscan.com/tx/0xcc3b2d5e29c7fcba48c0d210bebf53f900294073ad1a4460292567a9c7a47582) | 150829404 | 46,892 |
| wrapIntoVault1000 | vault 0 -> $1,000 cUSDCMock (encrypted) | [0xd7e662de…](https://testnet.bscscan.com/tx/0xd7e662de47dc6a28807d1fd124f3e2398fbd4cd56d888eddd93e4baa172d3b9c) | 150829456 | 376,961 |
| setPolicy cap50/period120 | caps $50/$120 encrypted, spent $0, expiry set | [0xff54a2fa…](https://testnet.bscscan.com/tx/0xff54a2faeaa01a29e38ae92002c7caea328d6a9db27fa5ed14dd161823282404) | 150829509 | 620,157 |
| legitSpend40 ($40 pull to whitelisted spender; swap execution outside BlindGuard) | PASS moved $40; spent $0->$40; vault $1,000->$960 | [0x5effea5a…](https://testnet.bscscan.com/tx/0x5effea5a1d995442a66b9d6c45316b0cabf0f6e41c407f4fea4c027a12348426) | 150829546 | 1,049,344 |
| butterDrain900 | BLOCKED moved $0; spent stays $40; vault stays $960 | [0x58b50dca…](https://testnet.bscscan.com/tx/0x58b50dcab85b69c70c3925953123c818643392ec4ba1a67eed73d416369fa4d7) | 150829608 | 1,015,108 |
| freezeRouter | router frozen by owner | [0xc6f9ab11…](https://testnet.bscscan.com/tx/0xc6f9ab112c3afb3998ced470933af2c79d14bce69025884b6ca077a9b7b837ec) | 150829636 | 28,052 |
| unfreezeRouter | router unfrozen, spent NOT reset | [0x195dc42b…](https://testnet.bscscan.com/tx/0x195dc42b4a420f2ebb786de917f7dfa19034a275d5fba733ee4cc7e6c61aaf16) | 150829669 | 28,013 |
| spendAfterUnfreeze10 (spent 40->50, not reset) | PASS moved $10; spent $40->$50; vault $960->$950 | [0x81a83705…](https://testnet.bscscan.com/tx/0x81a8370567490d6b815fdfd125d8e1e5c7e2f0bb34d23fcb629f1337bf90d4dd) | 150829704 | 1,015,156 |
| grantAuditor7d | auditor granted read-only, 7-day expiry | [0xabfad1b5…](https://testnet.bscscan.com/tx/0xabfad1b5673eb1c06713646e1256eb68317a5b6bf014cde242e01a17685af097) | 150829738 | 298,376 |
| revokeAuditor | auditor revoked; future handles stop being shared | [0x6f806e7e…](https://testnet.bscscan.com/tx/0x6f806e7e95cc8aa840542f5472c5949cc4f4d06e1d9f76a74826ac5e85aa4597) | 150829748 | 23,442 |
| spendAfterAuditorRevoke10 (spent 50->60) | PASS moved $10; spent $50->$60; vault $950->$940; new spent handle DENIED to auditor | [0x638885e1…](https://testnet.bscscan.com/tx/0x638885e14c9bee66237b4dd2e88c01fecb74dd15a0da2e2216d3789ebb237205) | 150829780 | 1,019,867 |
| grantBalanceView | owner decrypts final vault $940 (=1000-40-10-10) | [0xb18dc021…](https://testnet.bscscan.com/tx/0xb18dc0214e949d74862f5fb2fc14938b9a5a7f81cba97e5975b72401fcf14587) | 150829815 | 84,130 |

Offchain decryption proofs inside the same smoke (no tx, by design):
auditor granted 7 days decrypted balance **$950**, capPerTx **$50**,
capPeriod **$120**, spent **$50** read-only; after revocation the next
spent handle was **denied** to the auditor while the previously granted
handle still decrypted $50 — the honest FHE ACL limitation (granted handles remain decryptable forever; revocation/re-scoping stops future handles only; rotate via re-policy before relying on an ex-auditor/re-scope role change; auditor balance is vault-wide while caps/spent are scoped, so balance deltas can reveal aggregate other activity). A spend while frozen reverted as expected (no tx broadcast
recorded for the revert paths).

### v2 (security-fix deployment, kept for audit trail)

Contract [0x6b98a14f4bdaac65d30ac51a6188ca0891373a7a](https://testnet.bscscan.com/address/0x6b98a14f4bdaac65d30ac51a6188ca0891373a7a),
6,919 bytes code onchain, 11/11 smoke txs RPC-verified `status=1`
(deploy, shield $1,000, policy, $40 pass, $900 blocked $0, freeze/unfreeze
without spent reset, final vault $950). Full table: TEST-REPORT.md +
`evidence/tx-verification.json`.

## Gas costs (measured by version, BSC testnet; v12 smoke gas measured from receipts, v11 spend gas not measured)

Historical v3: encrypted spend ≈ 1.01–1.05M gas; setPolicy ≈ 0.62M; grantAuditor ≈ 0.30M;
freeze/unfreeze ≈ 28k; revokeAuditor ≈ 23k; deploy v3 ≈ 2.11M.
Spend gas by version: measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed. Privacy cost is real and stated, not hidden.

## Screenshots / visuals — honest note (historical v6 cards)

Headless browser capture was unavailable in the build environment
(system Chromium blocked by policy), so `evidence/screenshots/` contains
**historical v6 rendered evidence cards** (they show the v6 contract
`0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28` and v6-era state, not v11/v12)
built from the real demo state, contract address and tx hashes of that
version — labelled as rendered historical v6 cards, not passed off as
browser screenshots and not evidence of the v11/v12 deployment. [`evidence/evidence.html`](evidence/evidence.html) is
the faithful HTML evidence page. Real browser screenshots can be captured
in ~2 minutes once the demo is hosted (hosted demo live at https://blindguard8888.github.io/Blind-guard/; open demo, click $40 pull, click
drain $900, grant auditor, decrypt — the exact states the cards show).

## Reproduce it yourself

```bash
git clone https://github.com/BlindGuard8888/Blind-guard blindguard && cd blindguard/contracts
npm install
npm test                    # 224 passing (current submission v14; history: v9 181+76, v10 186+77, v11 192+78, v12 202+96, v13 205+96)
npm run test:coverage       # coverage 89.11% line / 89.65% statement BlindGuard.sol re-measured on v14 (coverage run 185/224 passing; 39 KMS mock decrypt clock-skew failures, normal v14 suite 224/224)
cd ../frontend && npm install && npm run build   # demo + live SDK mode
```

Deploy your own to BSC testnet (needs a funded testnet deployer key in
`.env.deploy`, never committed):

```bash
cd contracts && npm run deploy:bscTestnet   # deploy + onchain smoke flow
```

Verify the live deployment without trusting us: open the BscScan and
Sourcify links above, or query any BSC-testnet RPC for the tx hashes in
`evidence/tx-verification.json`.



## Phase-5 adversarial audit evidence (v4)

15 adversarial tests (`BlindGuardAdversarial.ts` A1–A15) attack the
contract as malicious spender/auditor/observer/token. 12 failed against
v3 (unbounded auditor list, reentrancy double-spend, lying-token spent
wrap, role confusion, stale result, owner balance grant gap, missing
event, invalid-token constructor); all fixed in **v4
`0x2303290061ea14ccec8094eab7cc79726895445c`** (Sourcify creation+runtime
match, matchId 63870000), 123/123 tests at that historical phase-5 milestone, coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192). Full findings:
SECURITY-REVIEW.md phase 5. (Historical note, superseded: an early pitch video was recorded at the 108-test milestone; the current video file is the v12 cut `evidence/blindguard-pitch-v12.mp4`, 144.5s, narration 202+96, historical upload note superseded; the linked video is the v12 historical recording linked in README, see banner; the v11 cut is historical. Test history: v9 181+76, v10 186+77, v11 192+78, v12 202+96.)

v4 onchain smoke (`contracts/deployment-v4.json`): shield $1,000, policy
$50/$120, $40 pull PASS (1,124,732 gas; swap execution outside BlindGuard), $900 drain BLOCKED 0 moved
(1,124,756 gas — 24 gas apart), spender-as-auditor reverted, auditor
decrypted $950/$50/$120/$50 read-only, revoke removed auditor from list,
post-revoke $10 PASS with new spent handle denied to auditor, owner
decrypted final vault $940 with no grantBalanceView tx.

| Step | Status | Tx | Gas |
|---|---|---|---|
| deployBlindGuardV4 | success | [0x3366e752…](https://testnet.bscscan.com/tx/0x3366e7522908e536f35d31404dbac88ae9b85dea5a31205cea063c8ca8118a03) | 2439483 |
| mintUSDCMock | success | [0x072d94a2…](https://testnet.bscscan.com/tx/0x072d94a23e8928ae01ac677cbe52ead07003ac6e390a773e90042e20a60b7b78) | 52563 |
| approveWrapper | success | [0xb84ccefc…](https://testnet.bscscan.com/tx/0xb84ccefc075b5d19ba39fc450ddf7d616519d3627573b05866c04f31e2075d8c) | 46892 |
| wrapIntoVault1000 | success | [0xb93ab790…](https://testnet.bscscan.com/tx/0xb93ab79031aa91fe2e392fff67cd7f6bde3294267ec05b195a8182b7d7e2014d) | 376949 |
| setPolicy cap50/period120 | success | [0x32ec3f98…](https://testnet.bscscan.com/tx/0x32ec3f98e74771e944bc1549dc5a107770b138402a4a29f98e523b24f45f97c1) | 853047 |
| spenderAsAuditor (expect revert) | revert/error | — | — |
| legitSpend40 | success | [0x84f83fc7…](https://testnet.bscscan.com/tx/0x84f83fc71cec044e96798a77cff17ed793b0e714d7f8190c1db3a6b0022f5bec) | 1124732 |
| butterDrain900 | success | [0x57fb5647…](https://testnet.bscscan.com/tx/0x57fb56471792036f5fe3d6c273e0ec1f53f1b6aa809f05c3edd1a354da148213) | 1124756 |
| freezeRouter | success | [0xf00acac7…](https://testnet.bscscan.com/tx/0xf00acac78a00d311e859a9ad8d21f85250ce4ff9f1c252fe40bf014f5f2ef4b9) | 28052 |
| spendWhileFrozen (expect revert) | revert/error | — | — |
| unfreezeRouter | success | [0x5cbfa994…](https://testnet.bscscan.com/tx/0x5cbfa994e233d080e452bd558138ca876b00b0086ef758de3093e1bf0d259221) | 28013 |
| spendAfterUnfreeze10 (spent 40->50, not reset) | success | [0xb0b9ce85…](https://testnet.bscscan.com/tx/0xb0b9ce85d99a450004a1309728be981013285b331c980277a0572fdbcabc1999) | 1124756 |
| grantAuditor7d | success | [0xb6d1a309…](https://testnet.bscscan.com/tx/0xb6d1a309ee4f158ff7ad3b17bf0defe3d623f79a8822604d8d9b0cabedcdd7a5) | 300862 |
| auditorDecryptProof | success | — | — |
| revokeAuditor | success | [0xd4b489c4…](https://testnet.bscscan.com/tx/0xd4b489c47a6646cfdf81cdec205ea8eb4d27979eb181d07774082e7598eae86f) | 31884 |
| auditorListBoundedAfterRevoke | success | — | — |
| spendAfterAuditorRevoke10 (spent 50->60) | success | [0x76db8e0e…](https://testnet.bscscan.com/tx/0x76db8e0e9fd2af400335accfd0388e7ca65f078436feca0565245736211fb3d9) | 1124756 |
| auditorRevokeSemantics | success | — | — |

## Phase-6 fuzz + dependency + frontend evidence

Fuzz (`contracts/test/BlindGuardFuzz.ts`): seeded PRNG interleaves
setPolicy / spend / freeze family / revoke / withdraw / top-up / auditor
grant-revoke-refresh / auditor decrypt probes / attacker calls / time
jumps across 3 spenders + 3 auditors, checked after **every** op against
a plaintext model (spent ≤ period cap; vault = shielded + top-ups −
passed spends − withdrawals; blocked spend changes nothing;
lastTransferred exact; auditor decrypts current handle iff shared while
active in scope; encrypted-value paths never revert). Amount/cap pools
include 0, 1 base unit, cap±1, remaining±1, vault±1, 2^63, 2^64−1.
Evidence campaign 2026-12-27: seeds 20261227 / 777001 / 424242 × 1,200
ops = **3,600 ops** (1,548 spends: 151 passed, 567 blocked-settled-zero,
830 plaintext-reverted; 428 policies; 307 withdraws; 397 auditor ops;
165 auditor decrypt probes) — **zero invariant violations, no bug found,
no contract change at that historical phase-6 point, v4 stood then** (superseded by later versions; historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, Sourcify exact_match creation+runtime, matchId 63876518). Reproduce:
`FUZZ_SEED=20261227 FUZZ_SEEDS=1 FUZZ_OPS=1200 npx hardhat test test/BlindGuardFuzz.ts`.

Dependencies: `npm audit` against registry.npmjs.org is policy-blocked
(403) in the build environment and OSV.dev querybatch timed out;
audit via the yarnpkg registry mirror succeeded. Frontend: **0
vulnerabilities** (91 deps). Contracts: one root advisory — zod 3.25.76
(transitive, dev-only via Hardhat) GHSA-mrhx-c7xc-m3w5 high, no 3.x
backport — fixed with an npm override to zod ^4.6.6 (resolved 4.6.7);
re-audit **0 vulnerabilities** (283 deps), full suite + coverage rerun
green. Raw reports: `evidence/npm-audit-contracts.json`,
`evidence/npm-audit-frontend.json`.

Frontend live flow statically traced action-by-action against the v4 ABI
and address (connect/chain-switch, mint, shield, setPolicy, spend,
owner+auditor decrypt, freeze/revoke, withdraw/unshield, activity
feed); fixes applied: verify chain id after switch + reset state on
account/chain change, spend guard when connected wallet ≠ declared
spender, auditor refresh-before-decrypt (top-up balance handle),
bounded activity-feed block window. Frontend defaults to historical v4
`0x2303290061ea14ccec8094eab7cc79726895445c` (historical v5); `npm run build` clean. Hosted demo is live at https://blindguard8888.github.io/Blind-guard/ .
Real-wallet click-through remains a user-only step.

## Phase 7 — remaining test layers (2026-12-27)

1. **Mutation testing:** 20 hand-targeted mutants of BlindGuard.sol;
   existing suite killed 18/20. Two survivors were test gaps, not bugs in the then-current v4 code on those paths (historical): (M17) expired auditor
   receiving a fresh balance handle via the withdraw sharing path;
   (M19) `lastResult` reporting success on a partial token transfer.
   Two killer tests merged (`contracts/test/BlindGuardMutationKillers.ts`
   + `PartialTransferERC7984` mock), independently re-verified: pass on
   pristine then-current code, each fails on its mutant, contract restored byte-identical
   (sha256 bde72bcb…). Mutation score now **20/20** for the tried mutants.
   Full table: `evidence/mutation-report.md`. Honest limit: targeted
   mutants, not a full operator sweep.
2. **Long fuzz:** 5 fresh seeds × 3,000 ops = **15,000 ops**, 0 invariant
   violations (6,319 spends: 628 passed, 2,283 blocked-moved-zero,
   3,408 plaintext-reverted; 1,857 setPolicy; 1,168 withdraw; 1,784
   auditor ops; 747 auditor decrypt probes; 608 attacker calls).
   Logs: `evidence/fuzz-long-seed-900001.log, evidence/fuzz-long-seed-900002.log, evidence/fuzz-long-seed-900003.log, evidence/fuzz-long-seed-900004.log, evidence/fuzz-long-seed-900005.log`. Combined with phase 6:
   1,200-op v11 long fuzz (seed 900011, 0 violations) + 18,600 historical pre-v6 fuzz ops total (not rerun on final v6).
3. **Gas benchmarks (historical v5/v4):** `evidence/gas-benchmarks.md` (+ JSON). Onchain historical v4:
   spend pass 1,124,732–1,124,756 gas, blocked drain 1,124,756 — delta
   0–24 gas for those receipts (not a claim that full receipts/logs are identical). setPolicy 853,047; grantAuditor
   300,862; freeze 28,052. Local mock numbers included with honest caveat
   (mock pricing ≠ live coprocessor).
4. **Frontend tests:** 38/38 unit tests (`cd frontend && npm test`, node:test,
   zero new deps): config defaults (historical v4, chain 97; v11 defaults now in frontend/src/config.ts), address/chain/spender
   guards (refuses mainnet 56), amount parse/format, demo simulation,
   ABI surface incl. SpendAttempted carrying no amount. DOM rendering,
   real wallet/SDK flow and mobile viewport render are NOT covered
   (no browser harness in repo) — stated, not claimed.
5. **Link check:** `evidence/link-check.md` — 32 unique URLs, 0 dead
   (BscScan bot-blocks curl but the scoped v2/v3 25 tx + 2 addresses verified via RPC; v4 recorded separately, historical v5;
   Sourcify match confirmed). Demo/GitHub/video links are entered by the owner in the HackQuest form.
6. **Mainnet path (not mainnet-ready as-is):** `evidence/mainnet-readiness.md` — logic is chain-portable (ZamaMultiChainConfig routes chain 56), but mainnet needs a **new deployment** (token address immutable in constructor; 6-decimals token required), a production wrapper/SDK and an independent audit. Ecosystem is not live: no public BSC-mainnet ERC-7984 wrapper/registry yet, SDK has no bsc preset. No mainnet deploy attempted.

Final counts (phase 8): **136 contract tests (128 + 8 phase-8), coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192); 38/38 frontend tests; frontend build green; historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, Sourcify exact_match creation+runtime, matchId 63876518).**

## Phase 9 — audit-slice fixes + v6 (2026-12-27, historical; superseded — current submission is v14 = 224+96, see banner)
- **156 contract + 39 frontend tests, coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192)** (verbatim `evidence/test-output.txt` + `evidence/coverage.txt`). Phase-9 titles: empty-proof reuse reverts EmptyProof (spend lastTransferred / zero handle / setPolicy either cap / withdraw balance handle); re-policy while frozen and after revoke stays frozen until explicit unfreeze; mock mirrors ERC7984ZeroBalance; empty-vault spend settles zero + SpendAttempted, withdraw graceful zero; management reentrancy blocked for setPolicy/freeze/unfreeze/freezeAll/unfreezeAll/revoke/grantAuditor/revokeAuditor/grantBalanceView/refreshAuditorView; normal management flows unaffected.
- **v6 (historical, was live) `0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28`** (BSC testnet), Sourcify exact_match creation+runtime, matchId 63877596, verified 2026-12-27T04:14:52Z; smoke `contracts/deployment-v6.json` (shield $1,000 → $40 pass → $900 blocked 0 → empty-proof revert → freeze/re-policy-stays-frozen/unfreeze → auditor grant/decrypt/revoke → vault $940). Historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad` (matchId 63876518).
- Docs: SECURITY-REVIEW.md phase-9 section (composition/spec/economics/crypto-liveness/invariants I1–I6/rules verdict), README integration warnings, PROBING-ANALYSIS.md economics correction (~$0.1/probe; oracle min(capPerTx, remaining, balance)).
- Rules alignment verdict: on-track, no drift (see SECURITY-REVIEW.md). Submission items ready: code/docs/slides/description/X draft/pitch script; pending user accounts: GitHub/demo host/video upload/X post/HackQuest. Phase-10 sync at that time: pitch video regenerated 2:22 synced v6/156+39 (historical; superseded — current mp4 is the v12 video `evidence/blindguard-pitch-v12.mp4`, 144.5s, narration 202+96, historical upload note superseded; the linked video is the v12 historical recording linked in README (v11 cut historical)), proof sheet/evidence cards/slides/X/description/checklists synced to v6 at that time.

## Phase 10 slice C — clean-room/UX red-team fixes (2026-12-27)
- README reproduction completed (Node >= 22.23.4, npm >= 10, ~1 GB disk; contracts `npm ci && npm test` ~2 min; frontend `npm ci && npm test && npm run build && npm run dev`; live-mode prereqs incl. wallet/tBNB, spend-connects-as-spender, safe order setPolicy → decrypt-verify → shield). v6-current labelling verified (no v4/v5-current drift; stale v4 test name + `frontend/.env.example` v4 pin fixed — env now blank = v6 default).
- Frontend guards: red OVERRIDE banner if `VITE_BLINDGUARD_ADDRESS` != v6; pre-write onchain `token()` === cUSDCMock check on every write (abort before signing); EIP-55 checksum validation (viem `getAddress`) for spender/auditor inputs; confirm dialogs echoing full address + caps/expiry + consequence + clipboard warning before setPolicy/grantAuditor/freeze/revoke; in-flight button disabling.
- Live UI: Unfreeze button added; steps numbered in safe order; every button labelled with tx/signature count; decrypt-permit scope/TTL explained before click; DEMO/LIVE prefixes on duplicate labels; demo attacker-view event log separated from owner/demo result log; auditor irrevocable-handle/vault-wide-balance warning beside grant button; Sourcify link + EIP-55 checksummed contract address display.
- **52 frontend tests** (39 + 13 new pure-logic tests: override warning, token() guard, checksum validation, confirm copy, Sourcify URL, attacker-event identity), `npm test` + `npm run build` green; contract code/tests untouched (156). Current-state docs synced to 156+52. Step-1 sync 2026-12-27: pitch script, proof sheet, evidence.html and video generator synced to 156+52 and verbatim frontend output added (`evidence/frontend-test-output.txt`, 52/52); the mp4 recorded at that time still said 39 (historical; superseded — current mp4 is the v12 cut `evidence/blindguard-pitch-v12.mp4`, 144.5s, narration 202+96, historical upload note superseded; the linked video is the v12 historical recording linked in README (v11 cut historical)). Fuzz 18,600 ops and mutation 20/20 are historical pre-v6 campaigns, not rerun on final v6 code.

## v12 deployment + smoke evidence (2026-12-29, historical milestone — current submission is v14, see banner)

- Vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig, timelock 3600s, probe cooldown 3600s), BSC testnet chain 97. Record: `contracts/deployment-v12.json` (full tx list incl. multisig accept-ownership, guardian set, timelock/cooldown enable, queued-action submit/confirm/execute + cancel).
- Sourcify exact_match all 4: vault matchId 64254559, factory 64254624, BoundSpendRouter 64254633, OwnerMultisig 64254642. BscScan testnet verification confirmed for all 4 via the official Etherscan keyless MCP (evidence: `evidence/bscscan-v12-verification.md`).
- Smoke (receipts read via BSC testnet RPC, all `status=1`): legit $40 pass moved $40 — tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, block 151313785, gasUsed 1,861,306; $900 drain blocked moved $0 — tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, block 151313855, gasUsed 1,784,605; frozen $10 blocked moved $0 with generic `Activity` event — tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, block 151313937, gasUsed 1,784,605.
- Tests: 202 contract + 96 frontend passing (v11 was 192+78; +10 contract fix tests in `contracts/test/BlindGuardFix2912.ts`, +18 frontend tests in the v12 pass, incl. 8 in `frontend/test/fix2912.test.ts` and the v12 default-address tests in `frontend/test/v12.test.ts`). Coverage/fuzz/mutation figures in this pack were measured on v11 or earlier and were not re-run for v12; verbatim test-output files in `evidence/` predate v12 and must be regenerated.
- Privacy, honestly: v12 is metadata-minimized, not anonymous. Wallet relationships, calldata addresses, `msg.sender`, timing/block, gas payer and ERC-7984 token-transfer `from`/`to` events remain public; plaintext storage slots (auditor expiry/scope, bound initiator/recipient) remain readable if the address is known.
- Synced for v14 submission: web leads with v14 silent duress, shared inspect-only vault is historical v12, JUDGE MODE creates a fresh vault via the v13 factory; 224 contract + 96 frontend tests with verbatim v14 logs in evidence/; demo https://blindguard8888.github.io/Blind-guard/ · GitHub https://github.com/BlindGuard8888/Blind-guard · Video https://youtu.be/84OdVz70C7U · X v14 https://x.com/ngocnguyen58882/status/2139345738912178358 · X v12 video (historical) https://x.com/NgocNguyen58882/status/2137993441003118846.
