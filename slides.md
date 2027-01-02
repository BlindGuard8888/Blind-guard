# BlindGuard — slide deck (HackQuest submission)

> **Current submission: BlindGuard v14 Silent Duress (BSC testnet 97).** Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Same wallet and spend function: normal code spends normally; duress code settles only a $40 decoy, auto sealed-freezes main funds, and increments an encrypted guardian alert. Tests: 224 contract + 96 frontend passing. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (evidence/coverage.txt). Judge mode creates fresh vaults through the unchanged v13 factory, then re-verifies the recorded v14 silent-duress vault code and three duress receipts live on-chain; a fresh v14 vault is not factory-created because a factory embedding the 24,488-byte v14 vault would exceed EIP-170. Sections below describing v12/v11 are historical milestones unless stated otherwise.


Short deck, 8 slides. Export to PDF/PPTX or paste into Google Slides.
Submission version **v14** vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362` (router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13; 224 contract + 96 frontend tests). Demo: https://blindguard8888.github.io/Blind-guard/ · GitHub: https://github.com/BlindGuard8888/Blind-guard · Video: https://youtu.be/84OdVz70C7U · X v14: https://x.com/ngocnguyen58882/status/2139345738912178358. Historical v12/v11/v10/v9/v5/v4 in repo evidence.

---

## 1. BlindGuard 🛡️
**Approvals you can't read. Limits attackers can't read at rest — probing gets only a binary pass/fail oracle.**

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

Confidential approval firewall · Zama track, BNB Privacy Hackathon
Team: BlindGuard builder (HackQuest profile details are maintained in the HackQuest form)

## 2. The problem — ButterSwap, 24 Dec 2026
- Router bug reportedly drained ~$3.2M reportedly (per Blockaid reporting; source below) through **standing unlimited approvals**
- Victims signed nothing new; approvals granted months earlier were reused
- A public limited approval bounds the loss, but the threshold is readable: **attackers can drain right up to that public limit**
- Blacklisting a router never cancels approvals already granted
- Sources: Butter Network's official revoke warning (24 Dec 2026, no loss figure/post-mortem in that post) https://x.com/ButterNetworkio/status/2136063113070047456 ; loss figure reportedly ~$3.2M per Blockaid reporting (~$2.8M EVM + ~$372k Tron) via Unchained, 24 Dec 2026: https://unchainedcrypto.com/butter-network-tells-users-to-revoke-router-approvals-after-exploit-put-at-over-3-million/ — other trackers' counts differ/overlap and are not added together.

## 3. The idea
Never give a router a standing direct approval again (shielding approves the wrapper for the exact amount only).
- Funds sit in a vault holding **ERC-7984 cUSDCMock** (Zama Protocol, BSC testnet)
- Spending policy is **encrypted with FHE**: per-tx cap, period cap, cumulative spent
- Whitelisted spender · at the expiry second a spend is already expired and settles exactly zero (only `block.timestamp < expiry` can pass) · period `spent` auto-resets lazily on the next spend after `periodDuration` (≥3600s; legacy `periodDuration = 0` resets only on re-policy) · panic freeze · one-transaction revoke (effective after inclusion)
- HackQuest mapping: commerce/agents with encrypted limits + compliance selective disclosure

## 4. How a spend works
1. Router submits an **encrypted amount**
2. Contract checks homomorphically: `amount ≤ capPerTx ∧ spent+amount ≤ capPeriod ∧ amount ≤ balance`
3. Pass → real `confidentialTransfer` settles the intended amount (intended token; partial/fee tokens can settle less, spent counts gross vault debit). Encrypted-check block on an active, unfrozen policy → exactly **zero** moves; frozen/frozen-all/expired also settle exactly zero, same generic event
4. Every action emits the **same generic `Activity(timestamp)` event** (no addresses/expiry in BlindGuard logs, no plaintext relationship getters, encrypted expiry/period/freeze at rest; calldata/storage/token events still reveal relationships, full receipt not claimed identical) — attacker learns binary "no", not which limit/state failed

Metadata-minimized since v11, kept in v12: one generic `Activity(timestamp)` event for every action, plaintext relationship getters removed, expiry/period/freeze encrypted at rest, constant-shape spend (frozen/expired settle zero). v12 adds multisig/timelock/queue/bound-nonce/uint64/factory-token hardening (V12-HARDENING.md). Honest limit: only BlindGuard event metadata is minimised — wallet relationships, calldata, `msg.sender`, timing/block, readable plaintext storage slots and token-transfer `from`/`to` still reveal relationships; not anonymous, not erased.

## 5. Confidentiality design
| Data | Owner | Auditor | Router | Public |
|---|---|---|---|
| Caps + spent (scoped) | ✅ decrypt | 👁️ read-only, scoped | ❌ | ❌ |
| Vault balance (vault-wide) | ✅ decrypt | 👁️ vault-wide; deltas may reveal aggregate other activity | ❌ | ❌ |
| Spend amount | — | ❌ | own request | ❌ encrypted |
| Pass/block | ✅ | ❌ (balance-delta inference possible) | binary only | identical BlindGuard `Activity` event only; calldata/storage/token events still reveal relationships |
| Expiry, period, freeze | ✅ decrypt (encrypted) | ❌ | ❌ | ❌ encrypted, no getters; calldata/msg.sender public |

Remove encryption and the product collapses into a readable public allowance. Old auditor handles stay decryptable forever; rotate via re-policy before relying on ex-auditor/re-scope changes.

## 6. Live contract proof (BSC testnet, chain 97) — hosted demo live at https://blindguard8888.github.io/Blind-guard/
- Current contract v14 Silent Duress: 0xffa0ea96500e6b51ead2e5c7a5e3927aee100362 (https://testnet.bscscan.com/address/0xffa0ea96500e6b51ead2e5c7a5e3927aee100362) · Router: 0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9 · Factory unchanged v13: 0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542 · Sourcify match vault 65125372 / router 65125388 · Historical v12 set exact_match + BscScan verified (evidence: `evidence/bscscan-v12-verification.md`)
- ✅ $40 pull to whitelisted spender settles real cUSDCMock (swap execution outside BlindGuard; v12 smoke, gasUsed 1,861,306) — tx 0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a
- ⛔ $900 Butter-style drain blocked, 0 moved (v12 smoke, gasUsed 1,784,605) — tx 0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605
- ⛔ Frozen $10 blocked, 0 moved, generic Activity event (v12 smoke, gasUsed 1,784,605) — tx 0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109
- Demo: https://blindguard8888.github.io/Blind-guard/ · Code: https://github.com/BlindGuard8888/Blind-guard · Video: https://youtu.be/84OdVz70C7U · X v14: https://x.com/ngocnguyen58882/status/2139345738912178358
- 224 contract + 96 frontend tests pass on v14 · coverage 89.11% line / 89.65% statement BlindGuard.sol re-measured on v14 (historical v11: 87.16% / 88.35%) · 1,200-op v11 long fuzz (seed 900011, 0 violations) + 18,600 historical pre-v6 fuzz ops, 0 violations · v11 targeted mutation 5/5 killed + historical pre-v6 mutation 20/20 (fuzz/mutation not re-run for v12) · historical v12 set, Sourcify exact_match all 4 (historical v11/v10/v9/v6/v5/v4) · auditor grant/decrypt/revoke proof onchain (v6)

## 7. Why it matters
- Every DeFi user/agent with standing approvals is one router bug from zero
- Probing is public, cooldown-rate-limited and quantified by version — measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed — bounded analysis, not magic
- Owner + expiring read-only auditor decrypt = selective disclosure for audit/compliance
- Mainnet path: chain-portable logic, but needs new deployment (token immutable) + production wrapper/SDK + audit — not mainnet-ready as-is

## 8. Honest limits + ask
- Protects funds **inside the vault**; old approvals elsewhere still need revoking
- Pass/fail is binary-visible to the spender; BlindGuard only minimises its own event metadata (one generic `Activity(timestamp)` event, no address-bearing BlindGuard logs, no plaintext relationship getters); relationships still leak through calldata addresses (including plaintext expiry/periodDuration in policy calldata), `msg.sender`, timing/block, gas payer, readable plaintext storage slots (auditor expiry/scope/includeBalance, bound initiator/recipient/nonce, active flags, lastSpendAt) and ERC-7984 token-transfer `from`/`to` events — metadata-minimised, not anonymous, not erased. Also not hidden: shield/unshield plaintext amounts, handle tracking, full receipts, relayer/KMS/RPC access graph, decrypt-intent txs, downstream unshield linkage
- Built during the hackathon, one use case, open source
- **BlindGuard: approvals you can't read; limits attackers can't read at rest — probing gets only a binary pass/fail oracle.** 🛡️

## Silent Duress v14 (current)
- Same wallet, same spend function, two encrypted codes
- Normal code: normal spend
- Duress code: only $40 decoy settles, main funds auto sealed-freeze, guardian alert stays encrypted
- Judge mode uses the unchanged v13 factory; v14 duress is proven on the direct vault
