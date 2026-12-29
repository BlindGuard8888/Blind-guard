# Submission checklist — what only you (the user) must do

**Mốc an toàn tự chọn: submit-ready by 06:59 sáng 15/01/2027 giờ VN**
(= 23:59 UTC 14/01/2027), sớm hơn hạn công bố **23:59 UTC 15/01/2027**
(= 06:59 giờ VN 16/01/2027). Nguồn xung đột (HackQuest ghi 06:59 giờ VN
15/01) nên dùng mốc an toàn sớm hơn này. Judging 16–23/01, winners ~23/01.
Prize amount is disputed between sources (10,000 cUSDT vs $4,000) — do not
rely on either figure. Full audit: `RULES-CHECKLIST.md`.

## 0. Register on HackQuest FIRST (reveals exact form fields)
- https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon
- Create team (1–5 members), choose **Zama** track. Form fields / wallet
  requirements are not visible without login — register early so nothing
  surprises us at submission. Confirm eligibility (18+, non-sanctioned
  country, not sponsor staff/family, one project per team per track).

## 1. Deployment — v12 + factory + bound router live (done; historical v11/v9/v6/v5/v4 kept in evidence)
- BlindGuard **v12 live: `0x107f59483Dd816CFa36797527704c74c22373F61`** (factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`; Sourcify exact_match all 4 — matchIds 64254559/64254624/64254633/64254642; BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`); **202 contract + 96 frontend tests; coverage re-measured on v11 only (87.16% line / 88.35% statement BlindGuard.sol, not re-measured on v12), 1,200-op v11 long fuzz (seed 900011, 0 violations) + 18,600 historical pre-v6 fuzz ops, v11 targeted mutation 5/5 killed + historical pre-v6 mutation 20/20 — fuzz/mutation/coverage not re-run for v12**; smoke: legit $40 pass tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a` gasUsed 1,861,306, $900 blocked $0 tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605` gasUsed 1,784,605, frozen $10 blocked $0 tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109` gasUsed 1,784,605; historical v11 `0xc6D85CF770e5b375195424330973A3DeD1e503A5`, v9 `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`, v5 `0x8f0fe980d5b2f08317a40b26d873776f83f753ad`, v4 `0x2303290061ea14ccec8094eab7cc79726895445c`).
  Evidence: `EVIDENCE.md`. Deployer still holds ~0.089 tBNB testnet.

- v12 keeps v11 metadata minimization (one generic `Activity(timestamp)` event, relationship getters removed, expiry/period/freeze FHE-encrypted, constant-shape spend) plus the fix pass in `V12-HARDENING.md`. Honest limits: wallet relationships/calldata/msg.sender/timing/token transfer still public, plaintext storage slots readable — metadata minimized, not anonymous, not erased.

**Version note:** v12 above is the deployed on-chain contract (factory 0x11c5fabe3f31b3549d8a90a857c90986b712f096), owner = OwnerMultisig 2-of-3 sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`, timelock 3600s + probe cooldown 3600s enabled. Historical v11/v10/v9/v8/v7/v6 in deployment records; historical v6: `0x13bbf3e0fe1b4f698f988abf4fe8b94514d5fd28`.

## 2. GitHub repo (public codebase link)
- Create a public repo (e.g. `blindguard`) and push `~/workspace/zama-hackquest/`
  (local git history is prepared; `.env.deploy` is gitignored — never commit it).
- Or give the assistant a repo URL + push access route you approve.

## 3. Host the demo (hosted demo link — currently pending; live contract ≠ hosted demo)
- Easiest: GitHub Pages from the repo, or Vercel/Netlify import.
- Build command `npm run build` in `frontend/`, output `frontend/dist`.
- Frontend default addresses are synced to **v12** (vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, router `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, multisig `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` in `frontend/src/config.ts` / `frontend/src/pure.ts`; 96/96 frontend tests, production build successful). Leave `VITE_BLINDGUARD_ADDRESS` unset when hosting so the demo exercises v12. Demo/GitHub/video/X placeholders are marked [CẦN NGƯỜI DÙNG CUNG CẤP: ...] until hosted/pushed/uploaded/posted.

## 4. Upload the ≤3-minute video (v12 cut rendered — upload pending user)
- `evidence/blindguard-pitch-v12.mp4` is the rendered **v12** video: 144.5 seconds,
  narration 202 contract + 96 frontend tests (script `VIDEO-SCRIPT-V12.md`,
  generator `evidence/make-pitch-video-v12.py`; frames/SRT checked, no
  stale test-count/v11-live wording). The v11 cut `evidence/blindguard-pitch.mp4`
  (130.3s, 192+78) is historical only — do not upload it as v12 evidence.
- User action: upload (YouTube/X) and keep the link. Optional upgrade:
  re-record over the hosted demo once it is live.

## 5. Slide deck + project description
- `slides.md` → export PDF/PPTX, fill the [CẦN NGƯỜI DÙNG CUNG CẤP: demo/GitHub/video URL] fields (contract/token/txs already filled).
- `project-description.md` → paste into HackQuest, fill team name, members,
  contact info for prize.

## 6. Post the X thread
- Copy from `x-thread.md` (or SUBMISSION-PACK.md), fill the [CẦN NGƯỜI DÙNG CUNG CẤP: demo/GitHub URL] fields (contract already filled).
- Must tag @zama and @BNBCHAIN and include #ZamaDeveloperProgram.

## 7. HackQuest submission
- Submit project "BlindGuard" to the Zama track with all items: demo video,
  public GitHub repo, hosted demo link and/or deployed contract address (v12 above), slide
  deck, project description, team + contact.
- Submit before the self-chosen safety target **06:59 15/01/2027 VN**
  (= 23:59 UTC 14/01/2027), ahead of the published deadline
  23:59 UTC 15/01/2027; screenshot the confirmation.
- Support contacts if needed: developer@zama.ai (HackQuest) /
  developer@zama.org (Zama post) — ask the assistant before emailing.
