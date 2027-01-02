# Exhaustive compliance audit — BNB Privacy Hackathon, Zama track

> **Current submission: BlindGuard v14 Silent Duress (BSC testnet 97), 224 contract + 96 frontend tests, coverage re-measured on v14 (89.11% line / 89.65% statement BlindGuard.sol). Everything below describing v12/v11 or earlier is a historical milestone record, not the current submission.**

Audited 2026-12-27 against every public source. **Sources disagree with each
other** (prize, track count, addresses, deadline); where they conflict we
build to the stricter spec and target the earlier deadline. Nothing below is
marked met without evidence.

Status: ✅ met (verified) · 🟡 prepared, pending user action · ⛔ blocked
(exact unblock stated) · ➖ not applicable (reason stated).

**Working target: submit-ready by the self-chosen safety target **23:59 UTC, 14 Jan 2027**, ahead of the published deadline **23:59 UTC, 15 Jan 2027**; HackQuest's conflicting earlier listing is why the earlier safety target is used**. Judging ends 22 Jan 2027 23:59 UTC per
BNB Chain post; HackQuest schedule shows judging 16–23 Jan, winners
23 Jan 12:00 UTC.

## A. Source discrepancies (recorded, safest interpretation wins)

| Item | Zama Season 6 post | BNB Chain post | HackQuest page (live check 2026-12-27) | Our position |
|---|---|---|---|---|
| Zama track prize | 10,000 cUSDT, up to 5 winners (3500/2500/2000/1000/1000) | $10,000 track, $65k total, 9 tracks | $4,000 (1st $2,500, 2nd $1,500), $17,400 total, 5 tracks (Brevis/Nym/Zama/RAILGUN/Umbra) | **Do not promise any prize amount.** Build to stricter spec either way |
| Track name | Confidential Onchain Finance | Confidential Onchain Finance | "Build Confidential Stablecoins on BNB Chain" | Same build satisfies both |
| Deadline | 15 Jan 2027 | 15 Jan 2027 23:59 UTC — published deadline | 15 Jan 2027, earlier local-time listing (= 23:59 UTC 14 Jan) | **Self-chosen safety target 23:59 UTC 14 Jan, ahead of the published 23:59 UTC 15 Jan deadline** |
| cUSDCMock / registry / USDCMock | `0xbD875F…9e78` / `0x84c5B9…Db43` / (underlying `0xF468c9…24DC`) | — | `0x1Aa3cB…8bD6a` / `0x2f318E…96EE` / `0xA325AC…299b` | HackQuest set has **0 bytes code** on BSC testnet (RPC-verified); Zama set verified working — **use Zama set** |
| Support contact | developer@zama.org | — | developer@zama.ai | Note both; ask user before contacting either |
| Scale | — | 77+ builders (15 Dec) | 1,032 registered, 410 projects at check | Bar is high; live proof matters |

## B. Zama Season 6 requirements (official post)

| # | Requirement | Evidence | Status |
|---|---|---|---|
| B1 | Confidential onchain finance app; confidentiality essential, not bolted on | Encrypted caps are the mechanism; public caps readable/drainable to limit (ButterSwap reportedly ~$3.2M per Blockaid reporting via Unchained https://unchainedcrypto.com/butter-network-tells-users-to-revoke-router-approvals-after-exploit-put-at-over-3-million/ ; Butter official revoke warning, no loss figure in that post: https://x.com/ButterNetworkio/status/2136063113070047456). One use case: confidential wallet balance + stablecoin payments / encrypted limits | ✅ |
| B2 | Functioning app on Zama Protocol, deployed BSC testnet | **Historical v12 record:** v12 live `0x107f59483Dd816CFa36797527704c74c22373F61`** (factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`; v11 metadata minimization kept: generic Activity(timestamp) event only, relationship getters removed, expiry/period/freeze encrypted, constant-shape spend settling zero when frozen/expired; v12 fix pass: multisig/timelock/queue/bound-nonce/uint64/factory-token hardening, see V12-HARDENING.md; Sourcify exact_match all 4 v12 contracts matchIds 64254559/64254624/64254633/64254642, BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); historical v11 `0xc6D85CF770e5b375195424330973A3DeD1e503A5`, v9 `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`, v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, v4 `0x2303290061ea14ccec8094eab7cc79726895445c`, v3/v2/v1 records kept); **202 contract + 96 frontend tests; coverage re-measured on v11 only, not re-measured on v12 (87.16% line / 88.35% statement BlindGuard.sol); 1,200-op v11 long fuzz (seed 900011, 0 violations) + 18,600 historical pre-v6 fuzz ops, v11 targeted mutation 5/5 killed + historical pre-v6 mutation 20/20 (fuzz/mutation not re-run for v12)**; onchain smoke PASS on v12 (legit $40 pass moved $40 tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a` gasUsed 1,861,306 / $900 drain blocked moved $0 tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605` gasUsed 1,784,605 / frozen $10 blocked moved $0 tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109` gasUsed 1,784,605; owner = multisig sample), tx evidence in contracts/deployment-v12.json + TEST-REPORT.md; privacy honestly metadata-minimized, not anonymous (wallet relationships/timing/token events public) | ✅ |
| B3 | Smart contract + frontend codebase | `contracts/` + `frontend/`; public GitHub push pending user account | 🟡 |
| B4 | Working demo on a website | Frontend builds clean; demo simulation + live Zama SDK mode; **hosted demo pending** (live contract ≠ hosted demo; placeholders remain) | 🟡 |
| B5 | Clear, well-structured documentation | `README.md`, this checklist, slides, project description | ✅ |
| B6 | 3-minute video demo pitch | `evidence/blindguard-pitch-v12.mp4` (144.5s) is the rendered v12 cut, narration v12/202+96; upload pending user (v11 cut historical) | 🟡 upload pending user |
| B7 | X thread/article, tag @zama @BNBCHAIN, #ZamaDeveloperProgram | `x-thread.md` paste-ready; posting is user action | 🟡 |
| B8 | Directions fit (tokenized stocks/RWA, stablecoin payments/payroll, wallet balances, sealed-bid sales, prediction markets, AI-agent balances) | Wallet balances + stablecoin payments; agent/commerce encrypted limits | ✅ |
| B9 | Judging: use case | Post-ButterSwap approval firewall; README/pitch/slides | ✅ |
| B10 | Judging: confidentiality design (what encrypted, who decrypts) | README + frontend table; ACL owner + expiring read-only auditor | ✅ |
| B11 | Judging: functionality end-to-end BSC testnet | Live deploy + shield/policy/spend/block/freeze/unfreeze/withdraw txs verified by decryption (TEST-REPORT.md) | ✅ |
| B12 | Judging: UX | Attack-replay demo + live wallet flow, labelled modes | 🟡 live UX built+deployed, public hosting pending user |
| B13 | Judging: mainnet readiness (clean, tested, documented) | Tested, documented, limitations stated; logic chain-portable but **not mainnet-ready as-is** — new deployment needed (token immutable, 6-decimals required) + production wrapper/SDK + audit | 🟡 |
| B14 | Rewards 10,000 cUSDT / 5 winners | Conflicts with HackQuest $4,000 — see §A | ➖ not in our control |
| B15 | Bonus pool 10,000 cUSDT | Only previous-season submitters who win, matched by GitHub username. User has no known previous submission | ➖ ineligible unless user says otherwise; do not claim |
| B16 | Developer workshop 22 Dec 11:00 CET | Already passed | ➖ |
| B17 | Resources: docs, quickstart, Foundry/Hardhat tutorials+templates, SDK, OZ confidential contracts, Goldsky guide, BSC addresses | Used: docs/templates (Hardhat), SDK v3.10 `bscTestnet` preset, ERC-7984 interface. OZ confidential contracts 0.5.3 pins `@fhevm/solidity` 0.11.1 vs template 0.14.9 — cannot install cleanly; minimal interface + local mock instead (documented). Goldsky: evaluated, **not adopted** (account + delegate key with platform; RPC activity feed instead) | ✅ decision documented |
| B18 | Zama Skills for agents resource | **Intentionally not installed/followed** per user's standing rule against project skills/prompts | ➖ by policy |
| B19 | $ZAMA utility token | Not stated as app requirement; rewards in cUSDT. We do not buy/hold $ZAMA | ➖ |

## C. HackQuest requirements (live check 2026-12-27, public tabs)

| # | Requirement | Evidence | Status |
|---|---|---|---|
| C1 | Zama Protocol + ERC-7984 confidential tokens + FHE Solidity | BlindGuard settles real ERC-7984 `confidentialTransfer` in cUSDCMock; `FHE.allowTransient` pattern; tests cover settlement | ✅ code + live deploy |
| C2 | Private balances/amounts/transaction conditions, DeFi-compatible | Caps/spent/balance/amounts encrypted; router-pull model is DeFi-native | ✅ |
| C3 | Idea mapping | Commerce/agents encrypted limits + compliance selective disclosure (stated in README/slides/description) | ✅ |
| C4 | Demo video ≤3 min | v12 mp4 rendered (144.5s, narration 202+96), upload pending user; v11 cut historical | 🟡 upload pending user |
| C5 | PUBLIC GitHub repo with README | Repo prepared locally (gitignore secrets, LICENSE); push needs user account | 🟡 |
| C6 | Live demo link OR deployed contract addresses (BNB testnet/mainnet) | Live contract v12: https://testnet.bscscan.com/address/0x107f59483Dd816CFa36797527704c74c22373F61 (Sourcify exact_match all 4; BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`)); hosted demo pending user, frontend defaults synced to v12 (vault/factory/router/multisig) | ✅ contract / 🟡 hosting |
| C7 | Short slide deck OR explainer page | `slides.md` (8 slides) | ✅ prepared |
| C8 | Project description: track / privacy problem / solution | `project-description.md` paste-ready | ✅ prepared |
| C9 | Team name + members; contact info for prize | Placeholders in description; user fills at registration | 🟡 user |
| C10 | Original creation during hackathon; ≥1 Privacy Stack tech; code public; demo runs for judges | Built 27 Dec within window; Zama FHE; public push + hosted demo pending | 🟡 |
| C11 | Eligibility: 18+, team 1–5, non-sanctioned countries, no sponsor employees/contractors/family, one project per team per track | User to confirm at registration | 🟡 user |
| C12 | Judging: Privacy Innovation | Encrypted thresholds attackers can't read at rest — binary pass/fail probing oracle only; probing public and cooldown-rate-limited; measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed; period auto-reset as in README (PROBING-ANALYSIS.md, incl. metadata leakage: calldata/storage/token events still reveal relationships) | ✅ |
| C13 | Judging: Technical Execution | FHE policy + ERC-7984 settlement + SDK frontend; live-contract proof done (EVIDENCE.md), hosted demo/public links pending | 🟡 |
| C14 | Judging: UX | Labelled demo/live modes, one-transaction freeze/revoke (effective after inclusion) | 🟡 |
| C15 | Judging: Real-World Impact | Standing-approval drain is a live, repeated loss class | ✅ |
| C16 | Judging: Demo Quality | Attack-replay video file is the rendered v12 cut (`evidence/blindguard-pitch-v12.mp4`, 144.5s, narration 202+96), upload pending user; hosted-demo screen recording would be stronger | 🟡 |
| C17 | Judging: Track Alignment | ERC-7984 stablecoin + encrypted limits, exact track ask | ✅ |
| C18 | Form fields / team creation / wallet requirement | Not visible without login — **register early to reveal exact fields** | 🟡 user, do first |
| C19 | Four submission links (codebase, app website, X post, video) | None public yet | ⛔/🟡 per above |

## D. BNB Chain post requirements

| # | Requirement | Status |
|---|---|---|
| D1 | Register on HackQuest from 15 Dec 12:00 UTC; choose track; submit 4 links by deadline | 🟡 user registration/submission |
| D2 | Zama track: FHE confidential finance on BSC testnet, confidentiality essential | ✅ design + deploy |
| D3 | Schedule: office hours 22 Dec (passed), judging ends 22 Jan 23:59 UTC | ➖/noted |

## E. Verified onchain facts (BSC testnet RPC, 2026-12-27)

- Chain 97; Zama ACL `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`,
  Coprocessor `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08`,
  KMS `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` — all live (170-byte proxies),
  match `@fhevm/solidity` `ZamaMultiChainConfig` + SDK `bscTestnet` preset
  (relayer `https://relayer.testnet.zama.org`, gateway 10901).
- cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`: ERC-7984 interface
  true, "Confidential USDC (Mock)", 6 decimals, `underlying()` =
  USDCMock `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, `rate()=1`,
  permissionless USDCMock `mint(address,uint256)` simulated OK.
- Registry `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43`:
  `getConfidentialTokenAddress(USDCMock)` → `(true, cUSDCMock)`;
  `getTokenAddress(cUSDCMock)` → `(true, USDCMock)`.
- HackQuest-listed registry/cUSDCMock/USDCMock: **no code** at those
  addresses on BSC testnet. Not used.
- Deployer `0xfBB60eb5000a1291DA86A310B16D417C73779298`: funded 0.1 tBNB 2026-12-27; v1+v2 deploy/smoke complete, ~0.089 tBNB remains.

## F. Competitor comparison

Full scan: `COMPETITOR-GAP.md` (2026-12-27). Serious Zama-track rivals
(Sealed Escrow, Veil, Stipend, Veil Agent Pay, VeilPay, FHErminal,
Quietstrike) already have public repo + hosted demo, most with video+X.
BlindGuard now matches on contract substance (v12+factory+bound router live, historical v11/v9/v6/v5/v4, ERC-7984, 202 contract + 96 frontend tests, 1,200-op v11 long fuzz (seed 900011, 0 violations) + 18,600 historical pre-v6 fuzz ops, v11 targeted mutation 5/5 killed + historical pre-v6 mutation 20/20,
security review, auditor disclosure, Sourcify exact_match documented for all 4 v12 contracts (BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); historical v11 Sourcify status not claimed), EVIDENCE.md,
PROBING-ANALYSIS.md) and trails only on **public packaging** — the four
submission links. NullCap not verified as Zama-track entry.

## G. Process order (nothing missed)

1. ✅ Research rules (Zama post + HackQuest + BNB Chain) — discrepancies
   recorded, stricter spec + earlier deadline adopted.
2. ✅ Build contract+frontend; ✅ deploy BSC testnet (v12 + factory + bound router live; v11/v9/v8/v7/v6 historical);
   ✅ onchain smoke v12 (gas measured from receipts) + auditor proof on v6; ✅ Sourcify exact_match on all 4 v12 contracts (matchIds 64254559/64254624/64254633/64254642; BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`));
   ✅ tests 202 contract + 96 frontend (coverage/fuzz/mutation measured on v11 or earlier, not re-run for v12); ✅ security review; ✅ evidence/probing/competitor docs; ✅ pitch mp4 rendered for v12/202+96 (144.5s, upload pending user); ✅ frontend default addresses synced to v12; ⚠️ proof sheet still to re-sync before submitting;
   ✅ slides/description/X thread/pitch script prepared.
3. 🟡 User: register HackQuest (reveals form fields) → public GitHub push
   → host demo → record/upload video ≤3min → post X thread → submit all
   links before the self-chosen safety target **23:59 UTC 14/01/2027**
   (published deadline 23:59 UTC 15/01/2027)
   → screenshot confirmation.

## H. Final gap list by owner

**Done + evidence:** app on Zama Protocol deployed BSC testnet **v12 `0x107f59483Dd816CFa36797527704c74c22373F61`** (Sourcify exact_match all 4, BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); historical v11/v9/v5/v4); 202+96 tests (coverage/fuzz/mutation v11-or-earlier, not re-run for v12); ✅ pitch mp4 rendered for v12/202+96 (144.5s, upload pending user), frontend defaults synced to v12; ⚠️ proof sheet still to re-sync before submitting;
ERC-7984 settlement; encrypted caps/spent/balance; auditor selective
disclosure; documentation; slides; description; X draft; pitch script;
tests; security review; evidence pack; probing analysis.
**Prepared, pending user:** GitHub public repo, hosted demo URL, video,
X post, HackQuest registration/submission, team/contact, eligibility.
**Blocked:** nothing technical. Form fields unknown until user registers.
**Not applicable:** bonus pool (no previous-season submission), workshop
(passed), $ZAMA purchase (not required), Zama Skills install (user policy),
Goldsky account (rejected, RPC feed instead).

## I. Phase-9 rules-alignment verdict (2026-12-27)
**Historical verdict at the v12 milestone (superseded by v14 above): on-track, no drift.** Phase 9 hardened the same confidential-finance app: Zama Protocol + ERC-7984 cUSDCMock settlement + BSC testnet deployment **v12 `0x107f59483Dd816CFa36797527704c74c22373F61`** (live 2026-12-29; Sourcify exact_match all 4, BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); historical v11 `0xc6D85CF770e5b375195424330973A3DeD1e503A5`), metadata-minimized (generic Activity event, no relationship getters, encrypted expiry/period/freeze, constant-shape spend — not anonymous: wallet relationships/timing/token events remain public) with encrypted per-tx/period limits for confidential stablecoin payments + expiring read-only auditor selective disclosure — exactly the Zama-track/HackQuest ask (B1/B2/B8/C1–C3/C17). 202 contract + 96 frontend tests; coverage re-measured on v11 only (87.16% line / 88.35% statement BlindGuard.sol), not re-measured on v12. Ready: code, docs, slides, project description, X thread draft, pitch script. Pending user accounts/actions: public GitHub (C5), hosted demo (B4/C6 hosting), video upload (B6/C4), X post (B7), HackQuest registration/submission (C18/C19/D1), team/contact/eligibility (C9/C11). Step-1 sync 2026-12-27 was v9/181+76; v10 sync 2026-12-28: checklists/evidence/proof sheet/README/frontend defaults synced to v10/186+77 with verbatim outputs; v11 was 192+78 (historical); pitch mp4 rendered for v12/202+96 (144.5s, upload pending user; v11 cut historical); fuzz/mutation labelled historical (v9/pre-v6).
