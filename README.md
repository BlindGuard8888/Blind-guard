# BlindGuard — Confidential Approval Firewall

> **$40 passes. Forced $900 with a duress code settles only the $40 decoy budget — and outsiders cannot see the limit.**

**▶ Live demo (one click, REAL transactions, no wallet, no coins): https://blindguard8888.github.io/Blind-guard/**
· [Video demo (2:55, 174.5s, v12 historical)](evidence/blindguard-v12-web-live-demo.mp4)
· [Video on YouTube](https://youtu.be/84OdVz70C7U)
· [X post v14 Silent Duress](https://x.com/ngocnguyen58882/status/2139345738912178358)
· [X post with video (v12 historical)](https://x.com/NgocNguyen58882/status/2137993441003118846)
· [HackQuest — BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon)
· [Vault v14 on BscScan](https://testnet.bscscan.com/address/0xffa0ea96500e6b51ead2e5c7a5e3927aee100362)
· [Factory v13 on BscScan](https://testnet.bscscan.com/address/0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542)

Live mode creates throwaway wallets in your browser, a capped testnet-only
sponsor pays their gas, and sends real BSC-testnet transactions: create vault
→ encrypted policy → shield $1,000 → $40 passes → $900 drain blocked at $0 →
freeze → auditor → timelock, each step linked to its BscScan receipt.

**v14 silent duress live (2027-01-02, BSC testnet 97):** same wallet, same spend function, two encrypted codes. Normal code spends normally ($40 passed); duress code on a forced $900 settles only the $40 total decoy budget, auto sealed-freezes main funds (next normal $10 blocked at $0), and increments an encrypted alert counter only guardian+owner can decrypt. Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, BoundSpendRouter `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542` (option 1). Sourcify match vault 65125372 / router 65125388. Tests: 224 contract + 96 frontend. See `V14-SILENT-DURESS.md`. v13/v12 below untouched.

**v13 sealed freeze live (2027-01-02, BSC testnet 97):** freeze without telling anyone why, or when it ends. `freezeSealed` stores an encrypted reason code and encrypted auto-unfreeze time; frozen spends settle $0, outsiders see neither reason nor unlock time, owner-only decrypt, spends pass again after the encrypted unlock time. Vault `0xc669D7EC7B5b92a9C96021B861eDfba5cA8a7998`, factory `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`, BoundSpendRouter `0x13bef0f28090c33b7b18b65b1fb8916955e089f6`. Smoke: $40 passed, $900 blocked at $0, sealed freeze blocked $10 at $0, unfreeze restored $10. Sourcify match (65113550/65113651/65113679). Tests: 205 contract + 96 frontend. See `V13-SEALED-FREEZE.md`. v12 below is untouched.

**v12 live (2026-12-29, BSC testnet 97):** vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig; timelock 3600s + probe cooldown 3600s enabled). Smoke: legit $40 PASS (moved $40, tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, gasUsed 1,861,306), $900 drain BLOCKED (moved $0, tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, gasUsed 1,784,605), frozen $10 BLOCKED (moved $0, generic `Activity` event, tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, gasUsed 1,784,605). Tests: contract 202 passing, frontend 96 passing. Sourcify exact_match for all 4 v12 contracts (vault matchId 64254559, factory 64254624, BoundSpendRouter 64254633, OwnerMultisig 64254642). BscScan testnet verification is **confirmed for all 4 contracts** (verified source returned via the official Etherscan keyless MCP; evidence in `evidence/bscscan-v12-verification.md`). v12 keeps the v11 metadata minimization (one generic `Activity(timestamp)` event for every application action, no spender/auditor/recipient/expiry in BlindGuard logs, public relationship getters removed, expiry/period/freeze state FHE-encrypted, constant-shape spend settling exactly zero when frozen/frozen-all/expired) and adds the 2026-12-29 fix pass: multisig nonexistent-id/zero-target reverts, confirmation revoke, owner rotation/threshold only via multisig self-call, submitted-tx TTL expiry; timelock coverage extended to clearBound/unfreeze(-all)/grantAuditor/guardian-removal/ownership transfer (freeze stays instant), queued-action expiry and stale-owner invalidation; bound-router clear + re-bind resumes the nonce instead of wedging; expiry/period above uint64 max revert instead of truncating; factory immutable allowed-token enforcement. Honest privacy limit: metadata-minimized, **not anonymous** — wallet relationships, calldata addresses, `msg.sender`, timing/block, gas payer and ERC-7984 token-transfer `from`/`to` events remain public, and some plaintext state (auditor expiry/scope, bound initiator/recipient) remains readable via storage slots if the address is known. See `V12-HARDENING.md` (and `V11-HARDENING.md` for the metadata design). Coverage was last re-measured on v11 (87.16% line / 88.35% statement BlindGuard.sol; coverage run 181/192 passing, 11 KMS decrypt clock-skew failures; normal v11 suite 192/192) and has **not** been re-measured on v12. The final video is published: `evidence/blindguard-v12-web-live-demo.mp4` (174.5s, 2:55, real web interface driving real BSC testnet 97 transactions, 16 successful transactions), uploaded directly to the X post https://x.com/NgocNguyen58882/status/2137993441003118846 where it plays inline. Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (192+78 tests at that milestone), historical v10 vault `0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C` (186+77), historical v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`.


**Approvals you can't read. Limits attackers can't read at rest — probing gets only a binary pass/fail oracle.**

Built for the **Zama track** of the BNB Privacy Hackathon (Zama Developer Program
Season 6) on HackQuest. Submission timing: sources disagree (see RULES-CHECKLIST.md), so we use a
self-chosen safety target **23:59 UTC, 14 Jan 2027**, ahead of the published deadline **23:59 UTC, 15 Jan 2027**; HackQuest's conflicting earlier listing is why the earlier safety target is used.

## Evidence (60-second proof path)

[![Tests](https://img.shields.io/badge/tests-224%20contract%20%2B%2096%20frontend%20passing-brightgreen)](evidence/test-output-v14.txt)
[![Coverage](https://img.shields.io/badge/BlindGuard.sol-89.11%25%20line%20(v14%20measured)-brightgreen)](evidence/coverage.txt)
[![BSC testnet v14](https://img.shields.io/badge/BSC%20testnet-v14%20live-yellow)](https://testnet.bscscan.com/address/0xffa0ea96500e6b51ead2e5c7a5e3927aee100362)


1. **Submission version v14 (silent duress) vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362` + router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`; historical live contract v12 + factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096` + bound router `0x229ed252d54412139d37bc2ecc106c94acbdf4e9` + OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (live demo: https://blindguard8888.github.io/Blind-guard/):** [`0x107f59483Dd816CFa36797527704c74c22373F61`](https://testnet.bscscan.com/address/0x107f59483Dd816CFa36797527704c74c22373F61) (BSC testnet; Sourcify exact_match all 4, matchIds 64254559/64254624/64254633/64254642; BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); smoke: legit $40 pass moved $40 tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a` gasUsed 1,861,306, $900 drain blocked moved $0 tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605` gasUsed 1,784,605, frozen $10 blocked moved $0 tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109` gasUsed 1,784,605; historical v11 `0xc6D85CF770e5b375195424330973A3DeD1e503A5`, v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, v4 `0x2303290061ea14ccec8094eab7cc79726895445c`)
2. **Drain blocked onchain (v12 smoke above; historical v6):** [$900 Butter replay moved $0](https://testnet.bscscan.com/tx/0xb8162d19dc30c7008e7bc52288bed83ea405f7d1851f3dddca17279eb5ef319b) vs [$40 pull to whitelisted spender settled; swap execution is outside BlindGuard](https://testnet.bscscan.com/tx/0x81973145b34e52376e7bc6f0aba7ec6a6f5d1bf308889f133291d04817be3c7a)
3. **224 contract tests + 96 frontend tests (v14); coverage 89.11% line / 89.65% statement BlindGuard.sol re-measured on v14 (coverage run 185/224 passing; 39 KMS mock decrypt clock-skew failures under coverage instrumentation, normal v14 suite 224/224; historical v11 coverage 87.16% / 88.35%)** — verbatim v14 contract output in [`evidence/test-output-v14.txt`](evidence/test-output-v14.txt), verbatim v14 frontend output in [`evidence/frontend-test-output-v14.txt`](evidence/frontend-test-output-v14.txt), coverage in [`evidence/coverage.txt`](evidence/coverage.txt); test suites mapped to what they prove in [`EVIDENCE.md`](EVIDENCE.md) (128 pre-phase-8 tests mapped individually; phase-8/9 tests listed by title in EVIDENCE.md/TEST-REPORT.md)
4. **Proof sheet + final video:** [`evidence/proof-sheet.html`](evidence/proof-sheet.html) · [`evidence/blindguard-v12-web-live-demo.mp4`](evidence/blindguard-v12-web-live-demo.mp4) (174.5s, 2:55, under the 3-minute limit; real web interface, real testnet transactions) · [Video on YouTube](https://youtu.be/84OdVz70C7U)
· [X post v14 Silent Duress](https://x.com/ngocnguyen58882/status/2139345738912178358)
· [X post with video (v12 historical)](https://x.com/NgocNguyen58882/status/2137993441003118846)
5. **Rerun:** see [Reproduce](#reproduce) — contracts `npm ci && npm test` (~2 min), frontend `npm ci && npm test && npm run build && npm run dev`

**Version note:** v14 is the submission version (vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13). v13 sealed freeze and v12 below are historical milestones, untouched on-chain. The shared inspect-only vault in the web UI remains the v12 multisig vault; JUDGE MODE creates a fresh vault through the v13 factory. Historical v11/v10/v9/v8/v7/v6 in deployment records (`contracts/deployment-v11.json` etc.); historical v6: `0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28`. Test-count history: v9 181 contract + 76 frontend, v10 186 + 77, v11 192 + 78, v12 202 + 96, v13 205 + 96, v14 224 + 96. Sourcify exact_match is documented for all 4 v12 contracts (matchIds 64254559/64254624/64254633/64254642); BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); Sourcify status for historical v11 is not claimed in this pack (no v11 matchId/receipt recorded here).

## The problem: ButterSwap, 24 Dec 2026

The Butter Network Router V3 exploit reportedly drained roughly $3.2M reportedly (per Blockaid reporting; source below) through standing
ERC-20 approvals — no new victim signatures. The bug bypassed a whitelist to call
`transferFrom` against approvals users had granted long before.

Sources: Butter Network's official revoke warning (24 Dec 2026, no loss figure/post-mortem in that post) https://x.com/ButterNetworkio/status/2136063113070047456 ; loss figure reportedly ~$3.2M per Blockaid reporting (~$2.8M EVM + ~$372k Tron) via Unchained, 24 Dec 2026: https://unchainedcrypto.com/butter-network-tells-users-to-revoke-router-approvals-after-exploit-put-at-over-3-million/ — other trackers' counts differ/overlap and are not added together.

The usual fix, a public allowance limit, has a fatal flaw: **the attacker can read
the limit and drain just under it.** Any defense whose threshold is public can be
drained to the readable limit.

## The idea

Never give a router a standing direct approval again (shielding still requires approving the ERC-7984 wrapper for the exact amount being shielded — approve exact amount only, not unlimited). Funds sit in a BlindGuard vault behind an
**encrypted spending policy**, enforced with Zama FHE on BNB Smart Chain:

- **Encrypted per-transaction cap** (`euint64`)
- **Encrypted period cap** with **encrypted cumulative spent**
- **Whitelisted spender** (router), **expiry** (a spend at `block.timestamp == expiry` is already expired and settles exactly zero; only `block.timestamp < expiry` can pass), period reset: with `setPolicyWithPeriod` (`periodDuration` ≥ 3600s) `spent` auto-resets lazily on the next spend once the period has elapsed, re-anchoring the window to that spend; legacy `setPolicy` (`periodDuration = 0`) has no auto-reset, so `spent` then resets only on re-policy (re-policy never unfreezes), **panic freeze**,
  **one-transaction revoke (effective after inclusion)**
- A spend request carries an **encrypted amount**. The contract checks
  homomorphically: `amount ≤ capPerTx AND spent + amount ≤ capPeriod AND
  amount ≤ balance`. State updates via `FHE.select`, so a failed encrypted check settles exactly zero and does not consume period headroom. Since v11 (kept in v12) frozen, frozen-all and expired (including at the expiry second) are folded into the same encrypted check and also settle exactly zero in the same shape — no distinct public revert. Only no-policy/revoked (`NoPolicy`), probe-cooldown and bound-mismatch calls still revert.
- Since v11 (kept in v12) every application action emits the **same generic `Activity(timestamp)` event** — no spender/auditor/recipient/expiry in BlindGuard logs, and no plaintext relationship getters (calldata, storage slots and token events still reveal relationships); expiry/period/freeze are FHE-encrypted and frozen/expired spends settle exactly zero in the same constant shape (scoped claim: only BlindGuard's own event is generic — calldata, token-contract logs, gas and the full receipt are not claimed identical). A blocked attacker learns binary pass/fail from settlement, not which limit/state failed. Probing is public and rate-limited by the probe cooldown; measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed. Period behaviour: with `setPolicyWithPeriod` (`periodDuration` ≥ 3600s) `spent` auto-resets lazily on the next spend once the period has elapsed, re-anchoring the window to that spend; legacy `setPolicy` (`periodDuration = 0`) has no auto-reset, so `spent` then resets only on re-policy (re-policy never unfreezes). See PROBING-ANALYSIS.md.

This is one use case from the track's listed directions: **confidential balances
in wallets + confidential stablecoin payments**, where confidentiality is the
mechanism itself, not a feature bolted on. Remove encryption and the product
collapses back into a readable public allowance. On HackQuest's track page it
maps to **commerce/agents with encrypted amounts/limits** plus **compliance
selective disclosure** (owner decrypt + expiring read-only auditor grants).

## Confidentiality design — what is encrypted, who decrypts

| Data | Owner | Auditor (granted, expiring) | Router/spender | Public / attacker |
|---|---|---|---|
| Per-tx & period caps (scoped to auditor's spender) | ✅ decrypt (ACL) | 👁️ read-only, scoped | ❌ | ❌ |
| Cumulative spent (scoped) | ✅ decrypt (ACL) | 👁️ read-only, scoped | ❌ | ❌ |
| Vault balance (**vault-wide**, not scoped) | ✅ decrypt (ACL) | 👁️ read-only, vault-wide — balance deltas can reveal aggregate activity of other spenders/withdrawals | ❌ | ❌ |
| Spend amount | — | ❌ | knows own request | ❌ encrypted |
| Pass/block result | ✅ | ❌ (but vault-balance deltas may allow inference) | ✅ binary only | Same generic `Activity(timestamp)` event for every action; calldata/timing/token transfer still public, full receipt not claimed identical |
| Expiry, period, freeze state | ✅ decrypt (encrypted) | ❌ | ❌ | ❌ encrypted at rest; no plaintext relationship getters (calldata incl. plaintext expiry, storage slots, msg.sender and token events still reveal relationships) |

## Architecture

```
contracts/contracts/BlindGuard.sol   FHE policy vault (ZamaMultiChainConfig)
contracts/contracts/interfaces/      Minimal ERC-7984 interface (EIP-7984)
contracts/contracts/mocks/           Local ERC-7984 test double (tests only)
contracts/test/                     Hardhat FHEVM tests (224 passing on v14; coverage 89.11% line / 89.65% statement BlindGuard.sol re-measured on v14 (historical v11: 87.16% / 88.35%) (v11 coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal v11 suite 192/192))
contracts/scripts/deploy-and-smoke.ts BSC-testnet deploy + onchain smoke flow
contracts/ignition/modules/          Deploy module (cUSDCMock wired)
frontend/                            Vite DEMO simulation + LIVE Zama SDK mode
                                     (policy → decrypt-verify → shield → spend /
                                     freeze / unfreeze / unshield) on BSC testnet
slides.md                            Slide deck for HackQuest submission
project-description.md               Paste-ready HackQuest project description
pitch-script.md                      3-minute video pitch script + shot list
x-thread.md                          Paste-ready X thread
RULES-CHECKLIST.md                   Contest rules → evidence → status
SUBMISSION-CHECKLIST.md              Exact steps for the user to submit
```

Contract highlights: `setPolicy` (encrypted caps), `requestSpend`
(homomorphic checks, then real ERC-7984 `confidentialTransfer` settlement via `FHE.select` + `FHE.allowTransient`: intended full amount for the intended token on pass, exactly zero on encrypted-check block for an active, unfrozen policy. Partial/fee-token note: a token that transfers less than requested (partial/fee-on-transfer) can settle less than the requested amount; spent accounting counts the gross vault debit, so the period cap still holds — full-or-zero is not claimed for arbitrary fee/partial tokens),
`withdraw`, `grantBalanceView`, `grantAuditor`/`revokeAuditor`/`refreshAuditorView`
(read-only selective disclosure, max 3 auditors, expiring), `freeze`, `unfreeze`,
`freezeAll`, `unfreezeAll`, `revoke`. Amounts are
`euint64` token base units (cUSDCMock: 6 decimals).

## Settlement: real ERC-7984 cUSDCMock (verified onchain)

BlindGuard does not keep an internal ledger. The vault holds the live
ERC-7984 confidential token and every approved spend settles with
`confidentialTransfer`. Addresses below were verified independently via BSC
testnet RPC on 2026-12-27 — note the HackQuest page lists a different address
set that has **no code** on BSC testnet, so we use the working set from the
official Zama post / SDK `bscTestnet` preset:

| Contract | Address | Verification |
|---|---|---|
| cUSDCMock (ERC-7984) | `0xbD875FBC6048461f703691793049Da082CeF9e78` | `supportsInterface(0x4958f2a4)=true`, name "Confidential USDC (Mock)", 6 decimals |
| USDCMock (underlying) | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` | `underlying()` of cUSDCMock; permissionless `mint` simulated OK |
| Confidential token registry | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` | `getConfidentialTokenAddress(USDCMock)` → `(true, cUSDCMock)` |
| Zama ACL / Coprocessor / KMS | `0x9Adac8…ac36` / `0x24f6bB…ce08` / `0x1F7CAD…cdcB` | live code on chain 97; matches SDK preset |
| HackQuest-listed set | registry `0x2f318E…96EE`, cUSDCMock `0x1Aa3cB…8bD6a`, USDCMock `0xA325AC…299b` | **0 bytes of code on BSC testnet — not used** |

Shield flow: mint USDCMock → approve wrapper → `wrap(vault, amount)` (or SDK
`shield(amount, {to: vault})`). Unshield: owner `withdraw` + SDK `unshield`.
$ZAMA utility token is not an app requirement in the track rules (rewards are
cUSDT); BlindGuard neither buys nor holds it.

## Reproduce

Prerequisites: **Node >= 22.23.4** (contracts `engines`; frontend tests use
Node type-stripping), **npm >= 10**, and **~1 GB free disk** (measured
`node_modules`: contracts ~440 MB + frontend ~300 MB, plus build artifacts).
No accounts, keys or funds needed for tests/demo; live mode is testnet-only.

```bash
# Contracts — 224 tests
cd contracts && npm ci && npm test

# Frontend — 96 tests, production build, then dev server
cd ../frontend && npm ci && npm test && npm run build && npm run dev
```

Demo flow (no wallet): $40 pull to whitelisted spender settles (swap execution outside BlindGuard) → Butter-style $900 drain blocked → slow-drain
probes hit the encrypted period cap → owner decrypts own policy → panic freeze.
The demo panel keeps the public attacker-view event log separate from the
owner/demo result log — pass and block emit the identical event.

### Live mode prerequisites (BSC testnet, chain 97)

- An injected browser wallet (e.g. MetaMask) with **testnet tBNB** for gas
  (BSC testnet faucet); USDCMock test tokens are mintable from the UI.
- The web UI leads with BlindGuard **v14** silent duress (vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`). The shared inspect-only vault default remains the historical v12 multisig vault `0x107f59483Dd816CFa36797527704c74c22373F61`; JUDGE MODE creates a fresh vault through the v13 factory `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542` (96/96 frontend tests, production build successful) — leave
  `VITE_BLINDGUARD_ADDRESS` blank/unset (see `frontend/.env.example`).
  Setting it to anything else shows a red OVERRIDE banner, and every write
  first verifies onchain that the contract's `token()` is the expected
  cUSDCMock, aborting before signing on mismatch.
- **Safe order (numbered in the UI): connect → setPolicy → decrypt-verify
  the caps → mint/shield → spend.** Never shield before decrypt-verifying
  the policy you set.
- Spend buttons are checked against the **connected wallet's** policy
  (`msg.sender`): reconnect **as the spender/router** to submit a spend;
  owner actions (policy/freeze/unfreeze/revoke/auditor) use the owner wallet.
- Spender/auditor address fields enforce EIP-55 checksums and every
  setPolicy/grantAuditor/freeze/revoke shows a confirm dialog echoing the
  full address, caps/expiry and consequence (clipboard-swap warning included).

## Deployed on BSC testnet (chain 97) — live-contract evidence (v14 submission version)

**BlindGuard v14 (submission version):** vault [`0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`](https://testnet.bscscan.com/address/0xffa0ea96500e6b51ead2e5c7a5e3927aee100362), BoundSpendRouter `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Sourcify match vault 65125372 / router 65125388. Tests: 224 contract + 96 frontend (logs: `evidence/test-output-v14.txt`, `evidence/frontend-test-output-v14.txt`). See `V14-SILENT-DURESS.md`.

**BlindGuard v12 (historical milestone):** [`0x107f59483Dd816CFa36797527704c74c22373F61`](https://testnet.bscscan.com/address/0x107f59483Dd816CFa36797527704c74c22373F61)
(factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`; Sourcify exact_match all 4 — vault matchId 64254559, factory 64254624, router 64254633, multisig 64254642; BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); smoke: legit $40 pass moved $40 tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a` gasUsed 1,861,306, $900 drain blocked moved $0 tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605` gasUsed 1,784,605, frozen $10 blocked moved $0 tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109` gasUsed 1,784,605; full tx list in `contracts/deployment-v12.json`; see `V12-HARDENING.md`). Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (metadata-minimized milestone, 192+78 tests; see `V11-HARDENING.md`). Historical v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0` (Sourcify exact_match, matchId 63887740); historical v6 smoke in `contracts/deployment-v6.json`: shield $1,000, $40 pass, $900 blocked 0, empty-proof reuse reverted, freeze→re-policy stayed frozen→explicit unfreeze, auditor grant/decrypt/revoke, vault $940 decrypted). Historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad` (phase-8, matchId 63876518).
Historical v4 `0x2303290061ea14ccec8094eab7cc79726895445c` (phase-5 fixes, Sourcify matchId 63870000).
Previous v3 `0x3d5735098b2f623398e0b713591572a4f5f0702c` (auditor selective disclosure, Sourcify matchId 63867321).
Previous: v2 `0x6b98a14f4bdaac65d30ac51a6188ca0891373a7a` (security fixes),
First deployment v1 `0x3a8631a538724567996e7decd39e31932b6cf258` ran the
extended 21-step onchain smoke; v2 ran core smoke, v3 ran core + auditor smoke. Evidence pack: EVIDENCE.md. Full tx hashes, gas and
decrypted outcomes: `contracts/deployment.json` (+ `deployment-v2.json`),
summarised in TEST-REPORT.md. Highlights, all verified by owner decryption:

- Shielded $1,000 cUSDCMock into the vault; encrypted policy $50/tx, $120/period.
- $40 pull to whitelisted spender settled real cUSDCMock (swap execution outside BlindGuard); Butter-style $900 drain blocked, **0 moved** (v6 smoke; historical v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, historical v4 smoke in evidence).
- Exact-cap $50 and exact-period $30 spends passed; slow-drain $31 and $1-over
  blocked; freeze/revoke/freezeAll spends reverted; unfreeze restored spending
  without resetting spent; owner withdrew $100 (v1); final vault balances
  decrypted exactly as expected ($760 v1, $950 v2, $940 v3).

Redeploy/smoke scripts: `frontend/scripts/deploy-v3-smoke.mjs` and
`frontend/scripts/smoke-onchain.mjs` (Zama SDK node transport; the Hardhat
FHEVM plugin helpers do not support live BSC testnet encryption).
Frontend live mode: shared inspect-only vault is the historical v12 multisig vault; JUDGE MODE creates a fresh vault via the v13 factory (`VITE_BLINDGUARD_ADDRESS` overrides). Hosted demo: https://blindguard8888.github.io/Blind-guard/

## Honest limitations

- **Testnet token, chain-portable logic — not mainnet-ready as-is.** Settlement is real ERC-7984
  `confidentialTransfer` in cUSDCMock on BSC testnet. Mainnet would need a **new deployment** (the token address is immutable in the constructor; 6-decimals token required) plus a production cUSDT/cUSDC wrapper/SDK and an independent audit before real funds.
- **BlindGuard protects funds inside the vault.** It does not retroactively
  cancel approvals already granted to other contracts — those must still be
  revoked by the user. Blacklisting a router never cancelled old approvals;
  neither do we.
- Pass/fail is inherently binary-visible to the spender (funds move or they
  don't). Caps can be probed only through public, cooldown-rate-limited attempts; measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed (at 0.1 gwei the historical v6 figure is ~$0.1/probe — cheap in dollars; defence is public probes + budget consumption + hard period cap, see PROBING-ANALYSIS.md). Period behaviour: with `setPolicyWithPeriod` (`periodDuration` ≥ 3600s) `spent` auto-resets lazily on the next spend once the period has elapsed, re-anchoring the window to that spend; legacy `setPolicy` (`periodDuration = 0`) has no auto-reset, so `spent` then resets only on re-policy (re-policy never unfreezes) —
  bounded analysis in PROBING-ANALYSIS.md, not claimed unlearnable.
- Auditor grants are read-only and expiring, but FHE ACL cannot un-grant a
  handle already shared: old handles remain decryptable forever; revocation/expiry/re-scoping stop future handles only.
  Rotate caps/spent handles via re-policy before relying on an ex-auditor/re-scope role change (re-policy after revoke/re-scope, before granting a replacement auditor). Auditor balance view is vault-wide, so balance deltas can reveal aggregate other-spender activity even though caps/spent are scoped.
- Frontend has two clearly labelled modes: a local DEMO simulation (attack
  replay, no wallet) and LIVE mode with real Zama SDK browser
  encrypt/decrypt + shield/unshield against the deployed contracts (v14 submission version; shared inspect-only vault is historical v12, see above)
  (default; `VITE_BLINDGUARD_ADDRESS` override is banner-flagged and
  token()-checked before every write).
- Indexing: we deliberately do not use Goldsky Turbo Pipelines (requires a
  Goldsky account + delegate key stored with the platform). The activity feed
  reads generic `Activity(timestamp)` logs directly via RPC; amounts and relationships stay out of logs (calldata/timing remain public).
- **Metadata leakage (not hidden):** shield/unshield amounts are plaintext at the wrapper boundary; encrypted handles can be tracked across transactions; full receipts/logs (including token-contract logs) are public and are not claimed identical pass vs block; relayer/KMS/RPC operators see an access graph (who decrypts/encrypts, when, from where); decrypt-intent transactions are visible; and downstream unshielding can link a spender's receipts to plaintext amounts/timing. BlindGuard hides cap/spent/balance values and spend amounts, and since v11 expiry/period/freeze state is encrypted at rest — but BlindGuard only minimises its own event metadata (one generic `Activity(timestamp)` event, no address-bearing BlindGuard logs, no plaintext relationship getters); relationships still leak through calldata addresses (including plaintext expiry/periodDuration in policy calldata), `msg.sender`, timing/block, gas payer, readable plaintext storage slots (auditor expiry/scope/includeBalance, bound initiator/recipient/nonce, active flags, lastSpendAt) and ERC-7984 token-transfer `from`/`to` events — metadata-minimised, not anonymous, not erased.

## Integration warnings (read before whitelisting a spender)

- **Only whitelist spender contracts that bind initiator + recipient.**
  NEVER whitelist a generic multicall / forwarder / public router —
  anyone can encrypt an input naming that router and drain up to the
  period cap to themselves. Policy authenticates `msg.sender` only.
- **Per-tx cap is per `requestSpend` call, not per transaction:** a
  spender can batch N calls in one tx. `capPeriod` is the real loss
  bound; size it accordingly.
- **Panic freeze can be front-run:** a spender can batch-drain the
  remaining period headroom ahead of a public freeze/revoke tx. Use a
  private mempool for panic transactions.
- **Re-policy does not unfreeze** (phase 9): lowering caps while frozen
  keeps the spender frozen; unfreeze explicitly when ready. Re-policy
  to the same cap value leaves a probed/learned cap valid — rotate the
  value if probing is suspected.
- **Empty input proofs are rejected** (`EmptyProof`, phase 9): every
  encrypted input must carry a fresh SDK input proof; existing handles
  cannot be reused as amounts/caps.
- **Never `setOperator` for the vault/owner** on the token; monitor
  `OperatorSet(holder = vault)`. An operator bypasses policy entirely.
- **Auditor trust is on the person:** ACL grants cannot be clawed back
  for shared handles, and an auditor can re-grant/publicly disclose
  decrypted caps. Short expiries; re-policy after revoke/re-scope.
- **Token/spec assumptions:** EIP-7984 is Draft; clamp/zero-transfer/ACL
  semantics are OZ/Zama conventions. Use an audited OZ/Zama-style
  6-decimals wrapper only; the token could retain the transient settle
  handle, so amount privacy trusts the token.
- **Liveness:** no plaintext emergency exit if coprocessor/KMS dies
  (funds capped but frozen); relayer censorship affects encrypt/decrypt
  liveness+metadata only; KMS threshold compromise breaks privacy
  network-wide while caps still bind. Frontend-compromise mitigation:
  setPolicy → decrypt-verify caps → then shield.
- **Dust griefing:** 1 base unit sent to the vault rotates the balance
  handle, forcing a view refresh before decrypt. No fund risk.
