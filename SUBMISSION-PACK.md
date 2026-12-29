# BlindGuard — Submission pack (copy-ready, synced v12 2026-12-29)

> **v12 live (2026-12-29, BSC testnet 97):** vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig; timelock 3600s + probe cooldown 3600s enabled). Smoke: legit $40 PASS (moved $40, tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, gasUsed 1861306), $900 drain BLOCKED (moved $0, tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, gasUsed 1784605), frozen $10 BLOCKED (moved $0, generic `Activity` event, tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, gasUsed 1784605). Tests: 202 contract + 96 frontend passing, 0 failing; frontend defaults synced to v12 (vault/factory/router/multisig), production build successful. Sourcify exact_match all 4 (vault matchId 64254559, factory 64254624, BoundSpendRouter 64254633, OwnerMultisig 64254642) and BscScan testnet verified for all 4 (evidence: `evidence/bscscan-v12-verification.md`). Video v12 rendered: `evidence/blindguard-pitch-v12.mp4`, 144,5 giây, narration 202+96 — chờ upload. Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (192+78 tests at that milestone) is history only.

Gói này gom mọi thứ cần copy khi nộp: text HackQuest, X thread, checklist
4 link, và hướng dẫn từng bước push GitHub / host demo / upload video.
Chỉ sửa các trường `[CẦN NGƯỜI DÙNG CUNG CẤP: ...]` — đó là thông tin
chưa có, không được tự bịa. Mọi trường còn lại đã điền sẵn theo v12.

## Trạng thái chốt (đọc trước khi nộp)

- **Contract on-chain là v12** (BSC testnet, chain 97):
  `0x107f59483Dd816CFa36797527704c74c22373F61`
  https://testnet.bscscan.com/address/0x107f59483Dd816CFa36797527704c74c22373F61
  (generic `Activity(timestamp)` event, bỏ relationship getters,
  expiry/period/freeze mã hóa, constant-shape spend, v12 fix pass:
  multisig/timelock/queue/bound-nonce/uint64/factory-token hardening;
  giới hạn: calldata/msg.sender/timing/token transfer vẫn lộ, storage
  slot plaintext vẫn đọc được — metadata-minimized, không xóa sạch,
  không ẩn danh)
- **Factory v12:** `0x11c5fabe3f31b3549d8a90a857c90986b712f096`,
  BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`,
  OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`
  (owner = multisig; timelock 3600s + probe cooldown 3600s enabled).
- **Smoke v12 (biên nhận on-chain):** legit $40 PASS chuyển $40,
  gasUsed 1861306; $900 drain BLOCKED chuyển $0, gasUsed 1784605;
  frozen $10 BLOCKED chuyển $0, gasUsed 1784605.
- **Test:** 202 contract + 96 frontend passing, 0 failing. Lịch sử:
  v9 181+76, v10 186+77, v11 192+78, v12 202+96. Frontend mặc định đã
  trỏ v12 (vault/factory/router/multisig), build thành công.
- **Verify:** Sourcify exact_match cả 4 (matchId 64254559 / 64254624 /
  64254633 / 64254642) và BscScan testnet đã xác nhận verified cả 4 qua
  Etherscan keyless MCP — bằng chứng `evidence/bscscan-v12-verification.md`.
- **Token:** ERC-7984 cUSDCMock
  `0xbD875FBC6048461f703691793049Da082CeF9e78` (BSC testnet, chain 97)
- **Tagline đã hạ claim:** "Approvals you can't read. Limits attackers
  can't read at rest — probing gets only a binary pass/fail oracle."
  (caps mã hoá khi lưu on-chain; probing vẫn nhận oracle nhị phân
  pass/fail, công khai, có probe cooldown; gas chi đo theo bản: v4
  ~1,12tr, v6 1.264.998, v9 ~1,5tr, v12 chặn 1784605 / qua 1861306 —
  chi tiết `PROBING-ANALYSIS.md`)
- **Coverage ghi đúng phạm vi:** đo lại trên v11: 87.16% line / 88.35%
  statement **BlindGuard.sol** (`evidence/coverage.txt`; coverage run
  181/192, 11 lỗi clock-skew KMS, suite thường 192/192); chưa đo lại
  trên v12. Fuzz/mutation cũng là số v11 hoặc cũ hơn, chưa chạy lại v12.
- **Số Butter thống nhất mọi nơi:** reportedly **~$3.2M** (per Blockaid
  reporting). Nguồn: cảnh báo revoke chính thức của Butter Network
  24/12/2026 (post đó không công bố số tiền/post-mortem)
  https://x.com/ButterNetworkio/status/2136063113070047456 ; số ~$3.2M
  reportedly per Blockaid (~$2.8M EVM + ~$372k Tron) qua Unchained
  24/12/2026:
  https://unchainedcrypto.com/butter-network-tells-users-to-revoke-router-approvals-after-exploit-put-at-over-3-million/
  Các tracker khác đếm khác nhau/chồng lấp — không cộng dồn.
- **Video đã là bản v12:** `evidence/blindguard-pitch-v12.mp4` dài
  144,5 giây, narration 202 contract + 96 frontend tests
  (`VIDEO-SCRIPT-V12.md`, phụ đề `evidence/blindguard-pitch-v12.srt`).
  Không cần regenerate; chỉ còn upload rồi điền link. Bản v11
  `evidence/blindguard-pitch.mp4` (130,3 giây, 192+78) chỉ là lịch sử.
- Mốc an toàn tự chọn: **06:59 sáng 15/01/2027 giờ VN** (= 23:59 UTC
  14/01/2027), sớm hơn hạn công bố **23:59 UTC 15/01/2027** (= 06:59 giờ
  VN 16/01/2027). Nguồn xung đột nên dùng mốc an toàn sớm hơn —
  `RULES-CHECKLIST.md`.
- **Lịch sử:** v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5`
  (192+78), v10 vault `0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C`
  (186+77), v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`
  (181+76) — chỉ ghi lịch sử, không trích như bản hiện tại.

### Thông tin còn thiếu — người dùng phải cung cấp

| Trường | Trạng thái |
|---|---|
| Team name | [CẦN NGƯỜI DÙNG CUNG CẤP: team name] |
| Member names (1–5) | [CẦN NGƯỜI DÙNG CUNG CẤP: member names] |
| Email / Telegram / X để nhận giải | [CẦN NGƯỜI DÙNG CUNG CẤP: email / Telegram / X handle] |
| GitHub repo URL | [CẦN NGƯỜI DÙNG CUNG CẤP: GitHub URL sau khi push public] |
| Demo URL | [CẦN NGƯỜI DÙNG CUNG CẤP: demo URL sau khi host] |
| Video URL | [CẦN NGƯỜI DÙNG CUNG CẤP: video URL sau khi upload bản v12 144,5 giây] |
| X post URL | [CẦN NGƯỜI DÙNG CUNG CẤP: X post URL sau khi đăng thread] |

---

## 1. Text HackQuest — copy nguyên khối

Điền các trường `[CẦN NGƯỜI DÙNG CUNG CẤP: ...]` trước khi paste.
Nếu form HackQuest tách từng field (name / track / links / description)
thì lấy đúng dòng tương ứng trong khối dưới.

```text
Project name: BlindGuard — Confidential Approval Firewall
Track: Zama — Confidential Onchain Finance / Build Confidential Stablecoins on BNB Chain
Team: [CẦN NGƯỜI DÙNG CUNG CẤP: team name] · Members: [CẦN NGƯỜI DÙNG CUNG CẤP: member names, 1–5]
Contact for prize: [CẦN NGƯỜI DÙNG CUNG CẤP: email / Telegram / X handle]
Codebase (public): [CẦN NGƯỜI DÙNG CUNG CẤP: GitHub repo URL sau khi push public]
Hosted demo: [CẦN NGƯỜI DÙNG CUNG CẤP: demo URL sau khi host]
Contract v12 (BSC testnet, chain 97; factory 0x11c5fabe3f31b3549d8a90a857c90986b712f096, BoundSpendRouter 0x229ed252d54412139d37bc2ecc106c94acbdf4e9, OwnerMultisig sample 0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c; Sourcify exact_match all 4, matchIds 64254559/64254624/64254633/64254642; BscScan testnet verified for all 4): 0x107f59483Dd816CFa36797527704c74c22373F61 (https://testnet.bscscan.com/address/0x107f59483Dd816CFa36797527704c74c22373F61)
Token: ERC-7984 cUSDCMock 0xbD875FBC6048461f703691793049Da082CeF9e78 (BSC testnet, chain 97)
Video pitch (≤3 min, v12 file rendered 144.5s, narration 202+96, upload pending): [CẦN NGƯỜI DÙNG CUNG CẤP: video URL sau khi upload bản v12 144,5 giây]
X thread: [CẦN NGƯỜI DÙNG CUNG CẤP: X post URL sau khi đăng thread]
Version note: v12 is the deployed on-chain contract; factory 0x11c5fabe3f31b3549d8a90a857c90986b712f096; BoundSpendRouter 0x229ed252d54412139d37bc2ecc106c94acbdf4e9; OwnerMultisig sample 0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c (owner = multisig, timelock 3600s, probe cooldown 3600s); frontend defaults point at v12; historical v11/v10/v9 in evidence (v11 192+78 tests at that milestone).

Privacy problem
On 24 Dec 2026 the ButterSwap Router V3 exploit reportedly drained roughly $3.2M (per Blockaid reporting; source below)
through standing, unlimited, public ERC-20 approvals — victims reportedly signed nothing
new. A public limited approval bounds the loss, but its threshold is readable: an
attacker can drain right up to that public limit. Any defense whose threshold
is public can be read in advance.

Sources: Butter Network's official revoke warning (24 Dec 2026, no loss figure/post-mortem in that post) https://x.com/ButterNetworkio/status/2136063113070047456 ; loss figure reportedly ~$3.2M per Blockaid reporting (~$2.8M EVM + ~$372k Tron) via Unchained, 24 Dec 2026: https://unchainedcrypto.com/butter-network-tells-users-to-revoke-router-approvals-after-exploit-put-at-over-3-million/ — other trackers' counts differ/overlap and are not added together.

Solution
BlindGuard is a confidential approval firewall built on the Zama Protocol.
Funds sit in a vault holding the ERC-7984 confidential token cUSDCMock on BNB
Smart Chain testnet, behind an FHE-encrypted spending policy: encrypted
per-transaction cap, encrypted period cap with encrypted cumulative spent,
whitelisted spender, expiry (at block.timestamp == expiry a spend is already expired and settles exactly zero; only block.timestamp < expiry can pass), period reset (with setPolicyWithPeriod (periodDuration ≥ 3600s) spent auto-resets lazily on the next spend once the period has elapsed, re-anchoring the window to that spend; legacy setPolicy (periodDuration = 0) has no auto-reset, so spent then resets only on re-policy (re-policy never unfreezes)), panic freeze and one-transaction revoke (effective after inclusion). Shielding approves the wrapper for the exact amount only; no standing router approval. A router
requests a spend with an encrypted amount; the contract checks it
homomorphically and settles a real confidentialTransfer of the intended amount for the intended token, or exactly zero on an encrypted-check block under an active, unfrozen policy (since v11, kept in v12: frozen/frozen-all/expired settle exactly zero in the same constant shape, no distinct revert; partial/fee tokens can settle less, with spent counting gross vault debit). Every application action emits the same generic Activity(timestamp) event — no spender/auditor/recipient/expiry in logs (full receipt/token logs not claimed identical), so a blocked
attacker learns binary "no" from settlement, not which encrypted limit failed from that event. Probing is public and cooldown-rate-limited; measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; v11 spend gas was not measured in this pack (contracts/deployment-v11.json records tx hashes, no receipt gasUsed), so no v11 gas figure is claimed.
The owner can decrypt the policy and vault balance, and can grant an
auditor expiring READ-ONLY selective disclosure (scoped caps/spent plus **vault-wide** balance — balance deltas can reveal aggregate other-spender activity;
never fund movement; revocation/re-scoping stops future handles only — old handles remain decryptable forever, so rotate via re-policy before relying on an ex-auditor/re-scope role change). This maps to the track's commerce/agents-with-encrypted-limits
and compliance selective-disclosure directions, using Zama Protocol, ERC-7984
confidential tokens and FHE Solidity with private balances, amounts and
transaction conditions, DeFi-compatible by design.

Proof
- $40 pull to whitelisted spender settles real cUSDCMock (swap execution outside BlindGuard; v12 smoke tx, gasUsed 1,861,306): 0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a
- $900 Butter-style drain blocked, zero moved (v12 smoke tx, gasUsed 1,784,605): 0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605
- Frozen $10 spend blocked, zero moved, generic Activity event (v12 smoke tx, gasUsed 1,784,605): 0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109
- 202 contract + 96 frontend tests pass; coverage 87.16% line / 88.35% statement BlindGuard.sol re-measured on v11, not re-measured on v12 (v11 coverage run 181/192 passing; 11 KMS decrypt clock-skew failures, normal v11 suite 192/192); 1,200-op v11 long fuzz (seed 900011, 0 violations) + 18,600 historical pre-v6 fuzz ops with 0 invariant violations; v11 targeted mutation 5/5 killed + historical pre-v6 mutation 20/20 (fuzz/mutation not re-run for v12); v12 vault/factory/router/multisig live, Sourcify exact_match + BscScan testnet verified all 4 (evidence: evidence/bscscan-v12-verification.md; historical v11/v10/v9/v6/v5/v4); auditor grant/decrypt/revoke proven onchain on v6 (EVIDENCE.md); frontend live mode uses the Zama SDK for
  browser encrypt/decrypt and shield/unshield.

Honest limitations
BlindGuard protects funds inside the vault; approvals already granted to
other contracts must still be revoked. Pass/fail is binary-visible to the
spender. Metadata: BlindGuard only minimises its own event metadata (one generic Activity(timestamp) event, no address-bearing BlindGuard logs, no plaintext relationship getters); relationships still leak through calldata addresses (including plaintext expiry/periodDuration in policy calldata), msg.sender, timing/block, gas payer, readable plaintext storage slots (auditor expiry/scope/includeBalance, bound initiator/recipient/nonce, active flags, lastSpendAt) and ERC-7984 token-transfer from/to events — metadata-minimised, not anonymous, not erased. Also not hidden: shield/unshield plaintext amounts, handle tracking, full receipt logs, relayer/KMS/RPC access graph, decrypt-intent txs and downstream unshield linkage. Sourcify exact_match is documented for all 4 v12 contracts (matchIds 64254559/64254624/64254633/64254642); BscScan testnet verified for all 4 (evidence: evidence/bscscan-v12-verification.md); Sourcify status for historical v11 is not claimed in this pack (no v11 matchId/receipt recorded here). Logic is chain-portable, not mainnet-ready as-is: mainnet needs a new deployment (token immutable), production wrapper/SDK and audit.

Original creation during the hackathon. Approvals you can't read. Limits
attackers can't read at rest — probing gets only a binary pass/fail oracle
(public, cooldown-rate-limited probing; measured gas by version in
PROBING-ANALYSIS.md, v11 gas not measured; v12 smoke gas measured (see banner)). 🛡️
```

Bản nguồn của khối trên: `project-description.md` (giữ đồng bộ nếu sửa).

---

## 2. X thread — copy từng post (mỗi bài ≤280 ký tự)

Điền demo/GitHub/video URL trước khi đăng (đăng sau khi đã có các link đó;
điền link thật xong phải đếm lại từng bài, link dài thì rút chữ khác trong
bài đó). Bắt buộc tag @zama, @BNBCHAIN và hashtag #ZamaDeveloperProgram
(đã có sẵn ở bài 2 và 10). Bản nguồn: `x-thread.md` (giữ đồng bộ nếu sửa).

```text
1/ 24 Dec 2026: ButterSwap router exploit reportedly drained ~$3.2M via standing unlimited approvals; victims signed nothing new. Source: https://x.com/ButterNetworkio/status/2136063113070047456
```

```text
2/ A public limited approval bounds loss, but its threshold is readable — attackers drain right up to it. BlindGuard 🛡️ is a confidential approval firewall on @zama FHE for @BNBCHAIN Privacy Hackathon. #ZamaDeveloperProgram
```

```text
3/ Funds sit in a vault holding ERC-7984 cUSDCMock (BSC testnet) behind an FHE-encrypted policy: per-tx cap, period cap + spent, whitelisted/bound spender, expiry, panic freeze, revoke. Shielding approves the exact amount only.
```

```text
4/ Spends carry an encrypted amount, checked homomorphically, settling a real confidentialTransfer — full amount on pass, exactly zero on block. Frozen/expired also settle zero. Every action emits the same generic Activity(timestamp) event.
```

```text
5/ Expiry: at the expiry second a spend is already expired and settles zero. Period cap auto-resets spent on the next spend after periodDuration; legacy policy resets only on re-policy.
```

```text
6/ Honest privacy limit: only BlindGuard event metadata is minimised. Calldata, msg.sender, timing, storage slots and token from/to still reveal relationships. Metadata-minimised, not anonymous.
```

```text
7/ Replay (v12 smoke): $40 pull settles; $900 drain blocked, zero moves; frozen spend settles zero. Owner decrypts; auditor gets expiring read-only disclosure, never fund movement. Judges deploy their own vault from the factory.
```

```text
8/ Proof: v12 live BSC testnet 0x107f59483Dd816CFa36797527704c74c22373F61 · 202 contract + 96 frontend tests · Sourcify exact_match + BscScan verified (vault, factory, router, multisig).
```

```text
9/ Video: [CẦN NGƯỜI DÙNG CUNG CẤP: video URL] · Demo: [CẦN NGƯỜI DÙNG CUNG CẤP: demo URL] · Code: [CẦN NGƯỜI DÙNG CUNG CẤP: GitHub URL]
```

```text
10/ BlindGuard protects vault funds only; old approvals elsewhere still need revoking. Approvals you can't read. Limits attackers can't read at rest — probing gets only a binary pass/fail oracle. 🛡️ @zama @BNBCHAIN #ZamaDeveloperProgram
```

## 3. Checklist 4 link nộp HackQuest

Thứ tự làm: GitHub → demo → video → X → điền ngược 4 link vào
HackQuest + `project-description.md` + `slides.md` +
`evidence/proof-sheet.html`, rồi mới submit.

- [ ] **Link 1 — Codebase (GitHub public):**
  [CẦN NGƯỜI DÙNG CUNG CẤP: GitHub URL sau khi push public]
  Kiểm: mở ở chế độ ẩn danh thấy repo public, README hiện đúng v12
  (202 contract + 96 frontend tests), không có `.env.deploy`/secret
  trong repo.
- [ ] **Link 2 — Hosted demo:**
  [CẦN NGƯỜI DÙNG CUNG CẤP: demo URL sau khi host]
  Kiểm: mở ẩn danh chạy được demo simulation không cần ví; live mode
  hiện đúng contract v12 `0x107f59483Dd816CFa36797527704c74c22373F61`
  (frontend mặc định đã trỏ v12), không có banner OVERRIDE đỏ.
- [ ] **Link 3 — Video pitch ≤3 phút (file v12 144,5 giây đã render, chờ upload):**
  [CẦN NGƯỜI DÙNG CUNG CẤP: video URL sau khi upload bản v12 144,5 giây]
  Kiểm: bản v12 144,5 giây nói 202 contract + 96 frontend tests,
  v12+factory+bound router live, Sourcify exact_match + BscScan verified,
  qualifier "can't read at rest — binary pass/fail oracle" có trong
  narration, link mở được không cần đăng nhập.
- [ ] **Link 4 — X thread:**
  [CẦN NGƯỜI DÙNG CUNG CẤP: X post URL sau khi đăng thread]
  Kiểm: đủ 10 post, mỗi post ≤280 ký tự sau khi điền link thật,
  tag @zama @BNBCHAIN, hashtag #ZamaDeveloperProgram,
  demo/GitHub/video URL trong thread là link thật (không còn placeholder).
- [ ] Điền ngược 4 link + team/member/email vào HackQuest form,
  `project-description.md`, `slides.md`, `evidence/proof-sheet.html`.
- [ ] Slides: export `slides.md` → PDF/PPTX, kiểm đã điền link thật.
- [ ] Submit trên HackQuest trước mốc an toàn tự chọn 06:59 15/01/2027 VN
  (= 23:59 UTC 14/01/2027; hạn công bố 23:59 UTC 15/01/2027), chụp màn hình
  xác nhận. Contract v12 + token cUSDCMock ở mục Trạng thái chốt là
  địa chỉ v12+factory+bound router live được trích.

---

## 4. Hướng dẫn push GitHub từng bước

Thư mục project hiện tại: `~/workspace/blindguard-fix-2912/`
(chưa phải git repo). `.gitignore` phải chặn `.env*` (trừ
`.env.example`), `**/.env.deploy`, `*.key`, `*.pem`, `node_modules/`,
`dist/`, artifacts/cache/coverage — kiểm lại trước khi commit.

1. Đăng nhập GitHub bằng tài khoản của người dùng, tạo repo mới
   **Public**, tên gợi ý `blindguard`. Không tick tạo README/.gitignore
   (repo local đã có sẵn) để tránh conflict.
2. Trên máy, vào thư mục project và khởi tạo:
   ```bash
   cd ~/workspace/blindguard-fix-2912
   git init
   git add -A
   git status
   ```
3. **Kiểm tra `git status` trước khi commit** — xác nhận các file sau
   KHÔNG xuất hiện trong danh sách staged: `.env.deploy` (bất kỳ thư
   mục nào), `.env`, file `*.key`/`*.pem`, `node_modules/`.
   Nếu thấy secret bị staged: `git rm --cached <file>` và kiểm lại
   `.gitignore` trước khi đi tiếp. Quyết định có commit
   `evidence/blindguard-pitch-v12.mp4` (bản v12, 144,5 giây) và
   `contracts/demo-accounts.json` hay không.
4. Commit và push (thay `<username>` bằng tài khoản GitHub thật):
   ```bash
   git commit -m "BlindGuard — confidential approval firewall (Zama track, BSC testnet v12)"
   git branch -M main
   git remote add origin https://github.com/<username>/blindguard.git
   git push -u origin main
   ```
   Nếu GitHub hỏi đăng nhập: dùng Personal Access Token (Settings →
   Developer settings → Personal access tokens) thay cho mật khẩu,
   hoặc SSH key đã thêm vào tài khoản. Không dán token vào chat/file.
5. Mở repo ở chế độ ẩn danh: thấy public, README render đúng v12,
   badge tests 202 contract + 96 frontend, link contract v12 bấm được.
6. Copy URL repo điền vào các trường
   `[CẦN NGƯỜI DÙNG CUNG CẤP: GitHub URL...]` (mục 1, 2, 3 ở trên).

## 5. Hướng dẫn host demo từng bước

Khuyến nghị Vercel hoặc Netlify (import thẳng từ GitHub repo vừa push).
Tránh GitHub Pages cho bản này: frontend build bằng Vite với base `/`,
đưa lên subpath `username.github.io/blindguard/` có thể vỡ đường dẫn
asset nếu không sửa code frontend (ngoài phạm vi gói này).

1. Đăng nhập Vercel (hoặc Netlify) bằng chính tài khoản GitHub ở mục 4.
2. **Add New → Project → Import** repo `blindguard`.
3. Cấu hình build:
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Environment Variables:** để trống `VITE_BLINDGUARD_ADDRESS`
     (frontend mặc định đã là contract v12
     `0x107f59483Dd816CFa36797527704c74c22373F61`, factory
     `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, router
     `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, multisig
     `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` trong
     `frontend/src/config.ts` / `frontend/src/pure.ts`). Chỉ set biến này
     nếu muốn ghim đúng giá trị v12 đó — set sai địa chỉ sẽ hiện banner
     OVERRIDE đỏ và write bị chặn bởi kiểm tra `token()`.
4. Bấm **Deploy**, chờ build xanh. Nếu build lỗi: đọc log, kiểm Node
   version (project cần Node >= 22.23.4 theo README) trong
   Settings → General → Node.js Version rồi redeploy.
5. Mở demo URL ở chế độ ẩn danh, kiểm theo thứ tự:
   - Demo simulation chạy không cần ví: $40 pull settle → $900 drain
     blocked → slow-drain chạm period cap → freeze.
   - Live mode hiện contract v12, không banner OVERRIDE.
   - (Tuỳ chọn, cần ví + tBNB testnet) connect → setPolicy →
     decrypt-verify caps → mint/shield → spend, đúng thứ tự an toàn
     trong README. Không shield trước khi decrypt-verify.
6. Copy demo URL điền vào các trường
   `[CẦN NGƯỜI DÙNG CUNG CẤP: demo URL...]`.

## 6. Hướng dẫn upload video từng bước

1. **File đã là bản v12, không cần regenerate.** Bản
   `evidence/blindguard-pitch-v12.mp4` narration v12/202+96, dài
   144,5 giây. Script `VIDEO-SCRIPT-V12.md` và generator
   `evidence/make-pitch-video-v12.py` đã sync v12/202+96, qualifier
   tagline, metadata-minimized + giới hạn trung thực, Sourcify
   exact_match + BscScan verified.
2. Xem lại file từ đầu đến cuối, kiểm: ≤3 phút (144,5 giây); nói 202
   contract + 96 frontend tests; tagline có "can't read at rest —
   binary pass/fail oracle"; số Butter reportedly ~$3.2M kèm nguồn trên
   màn hình; contract v12; không nhắc bản cũ như bản hiện tại.
3. Upload lên YouTube bằng tài khoản của người dùng:
   - Title gợi ý: `BlindGuard — Confidential Approval Firewall | Zama track, BNB Privacy Hackathon`
   - Description: dán khối HackQuest ở mục 1 (đã điền link thật) +
     dòng contract v12 + token cUSDCMock.
   - Visibility: **Public** hoặc **Unlisted** đều mở được bằng link;
     không để Private (giám khảo không xem được).
   - Kiểm phụ đề/captions khớp narration, đặc biệt số 202 + 96 và qualifier.
4. Mở video URL ở chế độ ẩn danh, phát thử 10 giây đầu.
5. Copy video URL điền vào các trường
   `[CẦN NGƯỜI DÙNG CUNG CẤP: video URL...]`, rồi mới đăng X thread
   (mục 2) và submit HackQuest (mục 3).

## Cập nhật v12 live 29/12/2026 (đã deploy BSC testnet)
- Contract v12 live: vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig; timelock 3600s + probe cooldown 3600s). Generic `Activity(timestamp)` event cho mọi action, bỏ relationship getters, expiry/period/freeze mã hóa, constant-shape spend (frozen/expired settle 0 cùng event), v12 fix pass multisig/timelock/queue/bound-nonce/uint64/factory-token. Smoke: legit $40 PASS chuyển $40 gasUsed 1861306, $900 drain BLOCKED chuyển $0 gasUsed 1784605, frozen $10 BLOCKED chuyển $0 gasUsed 1784605. Test 202 contract + 96 frontend; frontend mặc định đã trỏ v12, build thành công.
- Verify: Sourcify exact_match cả 4 (matchId 64254559/64254624/64254633/64254642), BscScan testnet đã xác nhận verified cả 4 (bằng chứng `evidence/bscscan-v12-verification.md`).
- Giới hạn trung thực: calldata/msg.sender/timing/token transfer vẫn lộ; auditor expiry/scope + bound initiator/recipient còn plaintext storage đọc được qua slot; metadata-minimized, không ẩn danh, không xóa sạch. Coverage đo lại v11 87.16% line, chưa đo lại v12; fuzz v11 seed 900011 1,200 ops 0 violations; mutation v11 5/5 killed (chưa chạy lại v12).
- Video mp4 v12 đã render (144,5 giây, narration 202+96); upload là bước của người dùng. Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (192+78), historical v10 vault `0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C` (186+77), historical v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0` (181+76).
