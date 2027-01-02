# BlindGuard — HackQuest project description (paste-ready)

> **Current submission: BlindGuard v14 Silent Duress (BSC testnet 97).** Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Same wallet and spend function: normal code spends normally; duress code settles only a $40 decoy, auto sealed-freezes main funds, and increments an encrypted guardian alert. Tests: 224 contract + 96 frontend passing. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (evidence/coverage.txt). Judge mode creates fresh vaults through the unchanged v13 factory, then re-verifies the recorded v14 silent-duress vault code and three duress receipts live on-chain; a fresh v14 vault is not factory-created because a factory embedding the 24,488-byte v14 vault would exceed EIP-170. Sections below describing v12/v11 are historical milestones unless stated otherwise.


> **$40 passes. Forced $900 with a duress code settles only the $40 decoy budget — and outsiders cannot see the limit.**

> **Historical v12 (2026-12-29, BSC testnet 97):** vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig; timelock 3600s + probe cooldown 3600s enabled). Smoke: legit $40 PASS (moved $40, tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, gasUsed 1,861,306), $900 drain BLOCKED (moved $0, tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, gasUsed 1,784,605), frozen $10 BLOCKED (moved $0, generic `Activity` event, tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, gasUsed 1,784,605). Tests: contract 202 passing, frontend 96 passing. Sourcify exact_match for all 4 v12 contracts (vault matchId 64254559, factory 64254624, BoundSpendRouter 64254633, OwnerMultisig 64254642). BscScan testnet verification is **confirmed for all 4 contracts** (verified source returned via the official Etherscan keyless MCP; evidence in `evidence/bscscan-v12-verification.md`). v12 keeps the v11 metadata minimization (one generic `Activity(timestamp)` event for every application action, no spender/auditor/recipient/expiry in BlindGuard logs, public relationship getters removed, expiry/period/freeze state FHE-encrypted, constant-shape spend settling exactly zero when frozen/frozen-all/expired) and adds the 2026-12-29 fix pass: multisig nonexistent-id/zero-target reverts, confirmation revoke, owner rotation/threshold only via multisig self-call, submitted-tx TTL expiry; timelock coverage extended to clearBound/unfreeze(-all)/grantAuditor/guardian-removal/ownership transfer (freeze stays instant), queued-action expiry and stale-owner invalidation; bound-router clear + re-bind resumes the nonce instead of wedging; expiry/period above uint64 max revert instead of truncating; factory immutable allowed-token enforcement. Honest privacy limit: metadata-minimized, **not anonymous** — wallet relationships, calldata addresses, `msg.sender`, timing/block, gas payer and ERC-7984 token-transfer `from`/`to` events remain public, and some plaintext state (auditor expiry/scope, bound initiator/recipient) remains readable via storage slots if the address is known. See `V12-HARDENING.md` (and `V11-HARDENING.md` for the metadata design). Coverage was last re-measured on v11 (87.16% line / 88.35% statement BlindGuard.sol; coverage run 181/192 passing, 11 KMS decrypt clock-skew failures; normal v11 suite 192/192) and has **not** been re-measured on v12. The v12 pitch video is rendered: `evidence/blindguard-pitch-v12.mp4` (144.5s, narration 202+96, script `VIDEO-SCRIPT-V12.md`); historical upload note superseded; the linked video is the v12 historical recording linked in README. The v11 cut `evidence/blindguard-pitch.mp4` (130.3s, 192+78) is historical only. Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (192+78 tests at that milestone), historical v10 vault `0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C` (186+77), historical v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`.


Copy-ready. Current v14 contract, router, unchanged v13 factory and token are filled below.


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

**Project name:** BlindGuard — Confidential Approval Firewall
**Track:** Zama — Confidential Onchain Finance / Build Confidential Stablecoins on BNB Chain
**Team:** BlindGuard builder
**Codebase (public):** https://github.com/BlindGuard8888/Blind-guard
**Hosted demo:** https://blindguard8888.github.io/Blind-guard/
**Current contract v14 Silent Duress (BSC testnet, chain 97; router 0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9; factory unchanged v13 0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542; Sourcify match vault 65125372 / router 65125388; historical v12 set Sourcify exact_match + BscScan verified, evidence `evidence/bscscan-v12-verification.md`):** 0xffa0ea96500e6b51ead2e5c7a5e3927aee100362 (https://testnet.bscscan.com/address/0xffa0ea96500e6b51ead2e5c7a5e3927aee100362)
**Token:** ERC-7984 cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78` (BSC testnet, chain 97)
**Historical v12 video:** https://x.com/NgocNguyen58882/status/2137993441003118846 — v14 demo/presentation videos are recorded next against this frozen v14 web build.
**Video (YouTube):** https://youtu.be/84OdVz70C7U

**X post (v14 Silent Duress):** https://x.com/ngocnguyen58882/status/2139345738912178358

**Version note:** v14 is the submission version (vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13; 224 contract + 96 frontend tests). v12 below is a historical milestone (factory 0x11c5fabe3f31b3549d8a90a857c90986b712f096), owner = OwnerMultisig 2-of-3 sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`. Historical v11/v10/v9/v8/v7/v6 in deployment records; historical v6: `0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28`.

## Privacy problem
On 24 Dec 2026 the ButterSwap Router V3 exploit reportedly drained roughly $3.2M (per Blockaid reporting; source below)
through standing, unlimited, public ERC-20 approvals — victims reportedly signed nothing
new. A public limited approval bounds the loss, but its threshold is readable: an
attacker can drain right up to that public limit. Any defense whose threshold
is public can be read in advance.

Sources: Butter Network's official revoke warning (24 Dec 2026, no loss figure/post-mortem in that post) https://x.com/ButterNetworkio/status/2136063113070047456 ; loss figure reportedly ~$3.2M per Blockaid reporting (~$2.8M EVM + ~$372k Tron) via Unchained, 24 Dec 2026: https://unchainedcrypto.com/butter-network-tells-users-to-revoke-router-approvals-after-exploit-put-at-over-3-million/ — other trackers' counts differ/overlap and are not added together.

## Solution
BlindGuard is a confidential approval firewall built on the Zama Protocol.
Funds sit in a vault holding the ERC-7984 confidential token cUSDCMock on BNB
Smart Chain testnet, behind an FHE-encrypted spending policy: encrypted
per-transaction cap, encrypted period cap with encrypted cumulative spent,
whitelisted spender, expiry (at `block.timestamp == expiry` a spend is already expired and settles exactly zero; only `block.timestamp < expiry` can pass), period reset (with `setPolicyWithPeriod` (`periodDuration` ≥ 3600s) `spent` auto-resets lazily on the next spend once the period has elapsed, re-anchoring the window to that spend; legacy `setPolicy` (`periodDuration = 0`) has no auto-reset, so `spent` then resets only on re-policy (re-policy never unfreezes)), panic freeze and one-transaction revoke (effective after inclusion). Shielding approves the wrapper for the exact amount only; no standing router approval. A router
requests a spend with an encrypted amount; the contract checks it
homomorphically and settles a real `confidentialTransfer` of the intended amount for the intended token, or exactly zero on an encrypted-check block under an active, unfrozen policy (since v11, kept in v12: frozen/frozen-all/expired settle exactly zero in the same constant shape, no distinct revert; partial/fee tokens can settle less, with spent counting gross vault debit). Every application action emits the same generic `Activity(timestamp)` event — no spender/auditor/recipient/expiry in logs (full receipt/token logs not claimed identical), so a blocked
attacker learns binary "no" from settlement, not which encrypted limit failed from that event. Probing is public and cooldown-rate-limited; measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed.
The owner can decrypt the policy and vault balance, and can grant an
auditor expiring READ-ONLY selective disclosure (scoped caps/spent plus **vault-wide** balance — balance deltas can reveal aggregate other-spender activity;
never fund movement; revocation/re-scoping stops future handles only — old handles remain decryptable forever, so rotate via re-policy before relying on an ex-auditor/re-scope role change). This maps to the track's commerce/agents-with-encrypted-limits
and compliance selective-disclosure directions, using Zama Protocol, ERC-7984
confidential tokens and FHE Solidity with private balances, amounts and
transaction conditions, DeFi-compatible by design.

## Proof
- $40 pull to whitelisted spender settles real cUSDCMock (swap execution outside BlindGuard; v12 smoke tx, gasUsed 1,861,306): 0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a
- $900 Butter-style drain blocked, zero moved (v12 smoke tx, gasUsed 1,784,605): 0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605
- Frozen $10 spend blocked, zero moved, generic Activity event (v12 smoke tx, gasUsed 1,784,605): 0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109
- 224 contract + 96 frontend tests pass on v14 (logs in evidence/test-output-v14.txt and evidence/frontend-test-output-v14.txt); coverage 89.11% line / 89.65% statement BlindGuard.sol re-measured on v14 (historical v11: 87.16% / 88.35%) (v11 coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal v11 suite 192/192); 1,200-op v11 long fuzz (seed 900011, 0 violations) + 18,600 historical pre-v6 fuzz ops with 0 invariant violations; v11 targeted mutation 5/5 killed + historical pre-v6 mutation 20/20 (fuzz/mutation not re-run for v12); historical v12 vault/factory/router/multisig, Sourcify exact_match + BscScan testnet verified all 4 (evidence: `evidence/bscscan-v12-verification.md`; historical v11/v10/v9/v6/v5/v4); auditor grant/decrypt/revoke proven onchain on v6 (EVIDENCE.md); frontend live mode uses the Zama SDK for
  browser encrypt/decrypt and shield/unshield.

## Honest limitations
BlindGuard protects funds inside the vault; approvals already granted to
other contracts must still be revoked. Pass/fail is binary-visible to the
spender. Metadata: BlindGuard only minimises its own event metadata (one generic `Activity(timestamp)` event, no address-bearing BlindGuard logs, no plaintext relationship getters); relationships still leak through calldata addresses (including plaintext expiry/periodDuration in policy calldata), `msg.sender`, timing/block, gas payer, readable plaintext storage slots (auditor expiry/scope/includeBalance, bound initiator/recipient/nonce, active flags, lastSpendAt) and ERC-7984 token-transfer `from`/`to` events — metadata-minimised, not anonymous, not erased. Also not hidden: shield/unshield plaintext amounts, handle tracking, full receipt logs, relayer/KMS/RPC access graph, decrypt-intent txs and downstream unshield linkage. Sourcify exact_match is documented for all 4 v12 contracts (matchIds 64254559/64254624/64254633/64254642); BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); Sourcify status for historical v11 is not claimed in this pack (no v11 matchId/receipt recorded here). Logic is chain-portable, not mainnet-ready as-is: mainnet needs a new deployment (token immutable), production wrapper/SDK and audit.

Original creation during the hackathon. Approvals you can't read. Limits
attackers can't read at rest — probing gets only a binary pass/fail oracle
(public, cooldown-rate-limited probing; measured gas by version in
PROBING-ANALYSIS.md, v11 gas not measured; v12 smoke gas measured (see banner)). 🛡️
