# BlindGuard — Test Report

> **Current submission: BlindGuard v14 Silent Duress (BSC testnet 97).** Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Same wallet and spend function: normal code spends normally; duress code settles only a $40 decoy, auto sealed-freezes main funds, and increments an encrypted guardian alert. Tests: 224 contract + 96 frontend passing. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (evidence/coverage.txt). Judge mode creates fresh vaults through the unchanged v13 factory, then re-verifies the recorded v14 silent-duress vault code and three duress receipts live on-chain; a fresh v14 vault is not factory-created because a factory embedding the 24,488-byte v14 vault would exceed EIP-170. Sections below describing v12/v11 are historical milestones unless stated otherwise.


> **v14 silent duress (submission version, 2027-01-02, BSC testnet 97):** vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, BoundSpendRouter `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Normal $40 passed; forced $900 with the duress code settled only the $40 total decoy budget, auto sealed-froze main funds (next normal $10 blocked at $0), encrypted alert counter decryptable only by guardian and owner. Sourcify match vault 65125372 / router 65125388. Tests: 224 contract + 96 frontend passing; verbatim logs `evidence/test-output-v14.txt` and `evidence/frontend-test-output-v14.txt`. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol. v13/v12 sections below are historical milestones.

> **Historical v12 (2026-12-29, BSC testnet 97):** vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig; timelock 3600s + probe cooldown 3600s enabled). Smoke: legit $40 PASS (moved $40, tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, gasUsed 1,861,306), $900 drain BLOCKED (moved $0, tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, gasUsed 1,784,605), frozen $10 BLOCKED (moved $0, generic `Activity` event, tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, gasUsed 1,784,605). Tests: contract 202 passing, frontend 96 passing. Sourcify exact_match for all 4 v12 contracts (vault matchId 64254559, factory 64254624, BoundSpendRouter 64254633, OwnerMultisig 64254642). BscScan testnet verification is **confirmed for all 4 contracts** (verified source returned via the official Etherscan keyless MCP; evidence in `evidence/bscscan-v12-verification.md`). v12 keeps the v11 metadata minimization (one generic `Activity(timestamp)` event for every application action, no spender/auditor/recipient/expiry in BlindGuard logs, public relationship getters removed, expiry/period/freeze state FHE-encrypted, constant-shape spend settling exactly zero when frozen/frozen-all/expired) and adds the 2026-12-29 fix pass: multisig nonexistent-id/zero-target reverts, confirmation revoke, owner rotation/threshold only via multisig self-call, submitted-tx TTL expiry; timelock coverage extended to clearBound/unfreeze(-all)/grantAuditor/guardian-removal/ownership transfer (freeze stays instant), queued-action expiry and stale-owner invalidation; bound-router clear + re-bind resumes the nonce instead of wedging; expiry/period above uint64 max revert instead of truncating; factory immutable allowed-token enforcement. Honest privacy limit: metadata-minimized, **not anonymous** — wallet relationships, calldata addresses, `msg.sender`, timing/block, gas payer and ERC-7984 token-transfer `from`/`to` events remain public, and some plaintext state (auditor expiry/scope, bound initiator/recipient) remains readable via storage slots if the address is known. See `V12-HARDENING.md` (and `V11-HARDENING.md` for the metadata design). Coverage was last re-measured on v11 (87.16% line / 88.35% statement BlindGuard.sol; coverage run 181/192 passing, 11 KMS decrypt clock-skew failures; normal v11 suite 192/192) and has **not** been re-measured on v12. The v12 pitch video is rendered: `evidence/blindguard-pitch-v12.mp4` (144.5s, narration 202+96, script `VIDEO-SCRIPT-V12.md`); historical upload note superseded; the linked video is the v12 historical recording linked in README. The v11 cut `evidence/blindguard-pitch.mp4` (130.3s, 192+78) is historical only. Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (192+78 tests at that milestone), historical v10 vault `0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C` (186+77), historical v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`.


Date: 2026-12-27, v12 banner 2026-12-29. Test-count history: v9 181 contract + 76 frontend, v10 186 + 77, v11 192 + 78, v12 202 + 96. Network: BNB Smart Chain Testnet (chain 97).
Token: ERC-7984 cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`.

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

Deployer/owner: `0xfBB60eb5000a1291DA86A310B16D417C73779298` (funded 0.1 tBNB;
~0.089 tBNB remained after v2; v3 smoke used ~0.0024 more after all runs — gas budget respected).

## Local tests — 224 contract + 96 frontend passing (current submission v14), coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (all-files 83.37% line / 84.74% statement incl. test mocks; coverage run 185/224 passing, 39 KMS mock decrypt clock-skew failures; normal v14 suite 224/224; historical v12 was 202+96, historical v11 coverage 87.16% / 88.35%)

Expanded 2026-12-27 from 26 to 108 (phase 4, historical) to 123 (phase 5, historical) to 126 (phase 6, historical) to 128 (phase 7, historical) to **136 tests** (phase 8 re-audit +8), plus 38 frontend unit tests. Suites: core (4), edge (11), auditor (11+13), boundaries (24), lifecycle (22), access/ACL/proof/events (23), adversarial (15), fuzz (3), mutation killers (2), phase-8 (8 listed at end). Coverage: **coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192)** (`evidence/coverage.txt`). EVIDENCE.md maps 128 pre-phase-8 tests individually and lists 8 phase-8 tests by title. Phase-8 fixes done; historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, Sourcify exact_match creation+runtime, matchId 63876518).

Original 26-test summary below (still accurate, now a subset):

`cd contracts && npm test` (Hardhat FHEVM, local ERC-7984 test double):

Core (4, historical summary): $40 pull to whitelisted spender settles real tokens (swap execution outside BlindGuard) + $900 Butter drain moves zero under active, unfrozen policy;
period cap stops slow-drain (50+50 pass, +50 blocked, +20 exact, +1 blocked);
non-whitelisted attacker/freeze/revoke block; owner withdraw $250, non-owner cannot.

Edge/access-control (11): exact per-tx cap passes, cap+1 base unit blocked;
zero amount moves zero; 12×$10 accumulates to $120 period cap then blocks;
amount near 2^64−1 cannot wrap spent check; setPolicy rejects zero spender,
past expiry, non-owner management (freeze/unfreeze/revoke/freezeAll/
grantBalanceView all owner-only); freeze blocks, unfreeze restores without
resetting spent; freezeAll/unfreezeAll; revoke blocks, re-policy reactivates
fresh; second spender isolated; spender/attacker cannot decrypt caps, owner
can; withdraw partial $300 then over-balance clamps to remaining, empty-vault
spend blocks.

Auditor selective disclosure (11): grant decrypt caps/spent/balance +
read-only enforcement (spend/withdraw/freeze/revoke/grant all reject);
active auditor sees new handles after spends/withdraw; revoke stops future
handles while already-granted handle stays decryptable (ACL limit, asserted);
expiry stops future handles + refresh; scope isolation between spenders;
zero/owner/past-expiry grant rejection; max 3 active auditors + slot reuse;
grant-before-policy sharing; refresh by auditor; re-policy rotation after
revoke.

Frontend: `npm run build` passes (chunk-size warning only); at that historical
milestone live mode defaulted to the v4 address (frontend defaults were synced to v12 at that historical milestone; current submission is v14, see banner;
hosted demo live at https://blindguard8888.github.io/Blind-guard/), with auditor grant/revoke/decrypt UI + demo panel.

## Onchain v1 extended smoke — 0x3a8631a538724567996e7decd39e31932b6cf258

Shielded $1,000 (mint `0xaa2501acfb5fecc7b215a410dc51e7093f750bef4121884fd7043df0579a6ca4`, approve
`0x2dc72401029f08d09d0261d3edabec1cf3691cc268cffe41dbee7fbba5169344`, wrap `0x3dd5343490b9ffdad457adbbcc92b2de5a6e51cb87205d335d2bcf4be42345ac`),
policy $50/tx + $120/period encrypted. Every spend outcome verified by owner
decryption of lastResult/lastTransferred/spent via Zama SDK.

| Scenario | Actual | Tx | Gas |
|---|---|---|---|
| fundRouterGas | success | `0x763670ac16f2189f939360a9fef3b484e9086a439f7c649a8caa6a4e52fcc4c5` | 21000 |
| setPolicy cap50/period120 | success | `0x3be9bbb2bb508ad0fe8d6121198d218ab6786f75e547bad86e7dc4cc717346c0` | 617953 |
| legitSpend40 | PASS pass=True moved=$40 spent=$40 | `0x2bceb1876cdd52affbe727277ba0bde4ca54c107b77382f3c91cf948c90386cb` | 1037101 |
| butterDrain900 | PASS pass=False moved=$0 spent=$40 | `0xa1fe3d8fc6436fab1882dd78fd6b4faeeeb6904e2bac1f65577347f2b183f6b9` | 977512 |
| exactCapSpend50 (spent 40->90) | PASS pass=True moved=$50 spent=$90 | `0xcf8d40a2b45e3c49d85ef8c0970e46c8390733da848f74802c5d740416eb1c72` | 977500 |
| slowDrain31 over period cap (90+31>120) | PASS pass=False moved=$0 spent=$90 | `0xc06d52e65e08d20e55cc2ee7e1f7de68d6842787f3fac2d0f9c78e096e085768` | 977500 |
| exactPeriodSpend30 (90->120) | PASS pass=True moved=$30 spent=$120 | `0x1cf683797abc9b05868d765951d3389aeac96017dad3b9f556c6782185d86d97` | 977476 |
| oneDollarOverPeriod1 | PASS pass=False moved=$0 spent=$120 | `0xd2f5d18624d4ab303955a661254237353fe83c712bc1168e34d575a9dae5ae05` | 977500 |
| freezeRouter | success | `0x1b122feaede2af8b65aba803539f04c1f0368584c7c729b92a37999f8928db56` | 28029 |
| spendWhileFrozen (expect revert) | revert/error | revert (expected) | - |
| rePolicyAfterFreeze (resets spent, unfreezes) | success | `0x65174277e2b277ba61fbd5659fe1ef8ceb0760a2f231ed89e3247abbabf413f7` | 488176 |
| spendAfterRePolicy10 | PASS pass=True moved=$10 spent=$10 | `0x088d07c647879b4b8da644196755f7739f47524970840983040b0dbd27ac335a` | 977512 |
| revokeRouter | success | `0x8a7d3bf50578b6bd858c6f4a70dd11d0148f495370f01e3f36a1cd5d06c48435` | 28040 |
| spendAfterRevoke (expect revert) | revert/error | revert (expected) | - |
| rePolicyAfterRevoke | success | `0x5d1173a0cb92c18d7c9be24865793db6abfcb3c9ae80969536c9b481fd5d22b4` | 515389 |
| freezeAll | success | `0x7b91ca1d54ce0a09d2e84e74c821ae008f216555d36efd7b38b96de934e8b5fb` | 44246 |
| spendWhileFreezeAll (expect revert) | revert/error | revert (expected) | - |
| unfreezeAll | success | `0x609399ff8589ce951e966689f0bccbd20ab5bba68a01786c12f58f72794e4656` | 21531 |
| spendAfterUnfreezeAll10 | PASS pass=True moved=$10 spent=$10 | `0xedb473010bcda62c40686730d9ebba274a7aaaa9b9a481edbcfee69f50a8d7c7` | 977500 |
| ownerWithdraw100 | success | `0x2328a68e4163133ed95fe56c41a426d654587d715765bcd62d3cae65b84e888f` | 595477 |
| grantBalanceView | success | `0x38690542dc1c1d7aa9704c9979f14780714f445b2d87f1e90f77ea850139040c` | 84130 |

Final vault balance decrypted: **$760**
(expected 1000−40−50−30−10−10−100 = 760). Owner tBNB
0.099817 → 0.089573
(includes 0.01 tBNB router gas funding).

## Onchain v2 core smoke (final, security fixes) — 0x6b98a14f4bdaac65d30ac51a6188ca0891373a7a

Explorer: https://testnet.bscscan.com/address/0x6b98a14f4bdaac65d30ac51a6188ca0891373a7a · code verified onchain (6,919 bytes).
Fixes vs v1: overflow-safe period check, `unfreeze(spender)`,
zero-spender/past-expiry guards (see SECURITY-REVIEW.md).

| Scenario | Actual | Tx | Gas |
|---|---|---|---|
| deployBlindGuardV2 | success | `0x56ba6256f273deeced40305e85a21ffb9bf58be27de0c367e7d6249165a7a598` | 1630796 |
| mintUSDCMock | success | `0x6dda8c59961011208f1b8cda08fe27c2aac4a267d208da416984bd280c93486f` | 52563 |
| approveWrapper | success | `0x337689d06783a5b865bb7e32d6f19bf81c28c84640d5552e0e13637c4807056f` | 46892 |
| wrapIntoVault1000 | success | `0x00a4aa9e6b12dd69869b6c944b6d741278b28ca045bbdbebdc0ddc63a3d96ace` | 376961 |
| setPolicy cap50/period120 | success | `0x5207b7dc517eebaf557f5dc628e9a51c881558d743757eb259abe6a944ea35b1` | 618056 |
| legitSpend40 | PASS pass=True moved=$40 spent=$40 | `0xcc018fa59cb54ccb16224a41963bccba68647dae01f66fd2dcdbac07261d3c2f` | 1047086 |
| butterDrain900 | PASS pass=False moved=$0 spent=$40 | `0x0f3ffdb375d7ae26b3084636e9e60ef8a3e2e6768c316f8e855b88f3045549b8` | 1012874 |
| freezeRouter | success | `0xfd6bc44f93744af353463d897c7d7e21b216df9d097f719acb5a4161c71f8714` | 28051 |
| spendWhileFrozen (expect revert) | revert/error | revert (expected) | - |
| unfreezeRouter (v2 fix) | success | `0x155b4266ab1e1ab764463f8f4926cd01d9efd7d749beb09075971cde5f191e2b` | 27990 |
| spendAfterUnfreeze10 (spent 40->50, not reset) | PASS pass=True moved=$10 spent=$50 | `0xb52116f47e3c55fe8eece9400ca778cd0af64672f2d787e624a4a003de275d0e` | 1012862 |
| grantBalanceView | success | `0x3184fc6f922468beb4aa9a512d4444f47e8bc52b79d0a621fbb83451d32cd4e4` | 84130 |

Final vault balance decrypted: **$950**
(expected 1000−40−10 = 950). Owner tBNB
0.089573 → 0.089288.

## Notes

- Hardhat FHEVM plugin helpers cannot encrypt on live BSC testnet
  (`fhevm.client is not available on 'bscTestnet'`); onchain smoke uses
  `@zama-fhe/sdk` node transport (`frontend/scripts/smoke-onchain.mjs`,
  `deploy-v2-smoke.mjs`). First v1 deploy+shield completed via Hardhat
  before that limitation surfaced; no redeploy was needed for v1 smoke.
- Encrypted-check blocked spends under an active, unfrozen policy settle exactly zero and emit the same generic `Activity(timestamp)` event as passes (scoped: full receipt/token logs not claimed identical; in v11 frozen/frozen-all/expired also settle exactly zero with that same event instead of distinct reverts). Intended full amount applies to the intended token; partial/fee tokens can settle less, spent counts gross vault debit.
- Raw evidence: `contracts/deployment.json` (v2 + v1 record),
  `contracts/deployment-v2.json`.

## Onchain v3 smoke (auditor selective disclosure) — 0x3d5735098b2f623398e0b713591572a4f5f0702c

Sourcify **exact_match** (creation+runtime, matchId 63867321, verified
2026-12-27). Full table in EVIDENCE.md; raw record
`contracts/deployment-v3.json`. Highlights: shield $1,000; policy $50/$120;
$40 pull PASS (swap outside BlindGuard); $900 drain blocked 0; freeze/unfreeze; auditor granted 7d
and decrypted balance $950 / caps $50+$120 / spent $50 read-only; auditor
revoked, next $10 spend PASS with new spent handle **denied** to auditor
while old handle still decrypted $50 (ACL limitation, proven onchain);
final vault $940 decrypted as expected.


## Phase 5 adversarial audit + v4 (2026-12-27, historical)

123/123 local tests at that milestone (108 + 15 adversarial A1–A15), coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192). 12 adversarial tests failed against v3 and drove
fixes (bounded auditor list, reentrancy mutex, transferred-clamp
accounting, role separation, constructor ERC-7984 check, stale-result
reset, owner balance auto-share, UnfrozenAll event). v4 deployed
`0x2303290061ea14ccec8094eab7cc79726895445c`, Sourcify creation+runtime
match matchId 63870000, full smoke PASS incl. spender-as-auditor revert,
auditor list empty after revoke, owner balance decrypt $940 without
grant tx, pass/block gas 24 apart. Raw record
`contracts/deployment-v4.json`; findings in SECURITY-REVIEW.md phase 5.
Note: an intermediate v4 deployment `0xf6e7c7b070d537c32f9fe2de74b01045536dbfce`
was shielded $1,000 test tokens before the Hardhat-plugin live-encrypt
limitation surfaced; superseded by the SDK-script v4 above, test tokens
only, no policy set.

## Phase 6 fuzz + dependencies + frontend (2026-12-27, historical)

Fuzz campaign: 3 seeds (20261227, 777001, 424242) × 1,200 random ops =
3,600 ops vs plaintext model, invariants checked after every op —
0 violations, no bug found then, v4 unchanged at that point (phase-8 fixes / v5 supersede). Logs: `evidence/fuzz-seed-*.log`.
In-suite default: 3 seeds × 150 ops. Suite total **126/126 passing**,
coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192) (rerun after zod override).
Dependency audit via yarnpkg registry mirror (npmjs audit endpoint
403-blocked here, OSV querybatch timed out): frontend 0 vulns;
contracts zod GHSA-mrhx-c7xc-m3w5 (dev-only transitive) fixed by
override zod ^4.6.6 → 4.6.7, re-audit 0 vulns. Frontend live actions
statically traced vs v4 ABI/address; 4 fixes applied (chain-id verify +
state reset, spender-mismatch spend guard, auditor refresh-before-
decrypt, bounded activity window); build clean. Real-wallet click test
still user-only.

## Phase 7 additions (2026-12-27, historical)

- Mutation testing 20 targeted mutants: 18 killed by existing suite,
  2 survivors (expired-auditor withdraw sharing path; partial-transfer
  lastResult) closed with killer tests, independently re-verified
  pass-on-pristine / fail-on-mutant. Score 20/20 tried mutants.
  Suite then **128/128 passing** (historical), coverage still coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192).
- Long fuzz 5×3,000 = 15,000 ops, 0 violations (logs in evidence/).
- Gas benchmarks (historical v4, ~1.12M gas/spend attempt; historical v5) + frontend 38 unit tests + link check (0 dead) +
  mainnet-path dry run (chain-portable logic; new deployment + production wrapper/SDK + audit needed, token immutable): see EVIDENCE.md phase 7 section.

## Phase 8 additions (historical)

- +8 phase-8 re-audit tests → **136 contract + 38 frontend tests, coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192)**. Phase-8 titles: fee token spent counts gross vault debit / period cap holds; constructor rejects non-6-decimals token; revoke + re-policy does not duplicate spenders entry; freeze before first policy preserved by setPolicy; setPolicy rejects owner as spender; expired spender can be auditor for other scope, not own; auditor balance disclosure is vault-wide, caps remain scoped; constructor rejects token whose decimals() reverts.
- V5 live `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, Sourcify exact_match creation+runtime matchId 63876518, smoke PASS (deployment-v5.json); historical v4 address/txs above remain labelled historical. Hosted demo is live at https://blindguard8888.github.io/Blind-guard/ .

## Phase 9 additions (historical; superseded — current submission is v14, 224+96 — see banner)
- +20 phase-9 tests (`contracts/test/BlindGuardPhase9.ts`, failing-first: 18 failed on v5 code after mocks mirrored OZ ERC7984ZeroBalance) → **156 contract tests, coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11 (coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal suite 192/192)** (`evidence/test-output.txt`, `evidence/coverage.txt`); frontend **39 tests** (ABI EmptyProof/Reentrant/PolicyFrozen + v6 default address; one pre-existing stale v4-address test corrected to v6).
- Fixes: EmptyProof handle-reuse rejection (requestSpend/setPolicy both caps/withdraw); nonReentrant on all 10 management functions; re-policy preserves frozen; empty-vault graceful zero (spend+withdraw), mocks mirror ERC7984ZeroBalance.
- **v6 (historical, was live) `0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28`**, Sourcify exact_match creation+runtime, matchId 63877596, verified 2026-12-27T04:14:52Z, smoke PASS (`contracts/deployment-v6.json`): shield $1,000, $40 pass (1,264,998 gas), $900 blocked 0, empty-proof reuse reverted, freeze → re-policy stayed frozen (spend reverted) → explicit unfreeze → $10 pass, auditor decrypt $950/$50/$120/$10, revoke semantics, vault $940 decrypted. Historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`.
- Rules alignment: phase 9 is hardening inside the confidential-finance use case (Zama Protocol + ERC-7984 + BSC testnet v6, encrypted limits/stablecoin payments + selective disclosure); no drift. Ready: code/docs/slides/description/X-thread draft/pitch script. Pending user: GitHub public, hosted demo, video upload, X post, HackQuest submit. Phase-10 sync at that time (historical): pitch video regenerated 2:22 + proof sheet/evidence synced to v6/156+39; superseded; v12 was 202+96, current submission is v14 224+96 (see banner). Step-1 sync 2026-12-27 added verbatim frontend output `evidence/frontend-test-output.txt` (52/52); the mp4 recorded at that time still said 39 (historical; superseded — current mp4 is the rendered v12 cut `evidence/blindguard-pitch-v12.mp4`, 144.5s, narration 202+96, historical upload note superseded; the linked video is the v12 historical recording linked in README (v11 cut historical)). Fuzz/mutation campaigns are historical pre-v6.

## v12 fix pass + smoke (2026-12-29, historical milestone — current submission is v14, see banner)

Contract suite 202 passing (192 at v11 + 10 in `contracts/test/BlindGuardFix2912.ts`):
multisig confirm/execute/revoke on nonexistent id revert and zero target reverts;
revokeConfirmation drops below threshold and re-confirm restores; rotation/threshold
only via multisig self-call and a removed owner's confirmation stops counting;
submitted multisig tx expires after TX_TTL (confirm and execute revert); timelock
queue+execute covers clearBound/unfreeze(-all)/grantAuditor/guardian-removal/ownership
transfer while freeze stays instant; first guardian set is instant, removal queues,
pre-timelock nomination cannot accept; queued actions expire after their window and
are stale for a new owner (incl. reset queue); bound-router clear + re-bind of the same
router resumes the nonce instead of wedging; expiry/period above uint64 max revert
instead of truncating (uint64 max itself works); factory immutable allowed token
enforced (zero = legacy unrestricted).

Frontend suite 96 passing (78 at v11; +18 in the v12 pass, incl. 8 in `frontend/test/fix2912.test.ts` and the v12 default-address tests in `frontend/test/v12.test.ts`): own vault
required (shared vault inspect-only); reverted receipts never pass as success; timelock
execute/cancel UI + ABI; auditor grant excludes balance everywhere; no one-time key
generation in UI; period-aware $120 cap functions; stored-vault re-verification.
Note: at the historical v12 milestone, frontend default addresses were synced to v12
(vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory, router, multisig; 96/96 tests, build successful). Current submission is v14 Silent Duress (see banner).

Onchain v12 smoke (BSC testnet 97, receipts via RPC, all `status=1`): legit $40 pass
moved $40, tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, block 151313785, gasUsed 1,861,306; $900 drain blocked moved
$0, tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, block 151313855, gasUsed 1,784,605; frozen $10 blocked moved $0,
generic `Activity` event, tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, block 151313937, gasUsed 1,784,605. Sourcify
exact_match all 4 v12 contracts (matchIds 64254559/64254624/64254633/64254642);
BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`).
Historical note: at the v12 milestone, coverage (87.16% line / 88.35% statement), long fuzz and mutation figures were
v11-or-earlier measurements, not re-run for v12. Coverage has since been re-measured on v14:
89.11% line / 89.65% statement BlindGuard.sol (evidence/coverage.txt).
