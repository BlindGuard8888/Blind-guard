# BlindGuard — X thread (paste-ready, mỗi bài ≤280 ký tự)

Fill the [CẦN NGƯỜI DÙNG CUNG CẤP: ...] fields before posting (demo/GitHub/video URLs not known yet — để sau theo lệnh anh). Live contract is **v12** `0x107f59483Dd816CFa36797527704c74c22373F61` (factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`; BSC testnet 97; Sourcify exact_match + BscScan verified cả 4 — bằng chứng ở `evidence/bscscan-v12-verification.md`). Smoke v12: chi $40 qua, chặn $900 moved 0, đóng băng moved 0. Tests: 202 contract + 96 frontend. Video file v12: `evidence/blindguard-pitch-v12.mp4`, 144,5 giây, đã kiểm tra khung hình (chi tiết ở `VIDEO-SCRIPT-V12.md`) — chỉ còn chờ anh upload rồi điền link vào bài 9. Mỗi bài dưới đây đã đếm ≤280 ký tự (kể cả placeholder, đếm ký tự thô); khi điền link thật phải đếm lại, link dài thì rút chữ khác trong bài đó.

---

1/ BlindGuard 🛡️ $40 passes, $900 is blocked at $0 — and nobody can see the limit. Encrypted spending policy on @zama FHE, BSC testnet. Try it, no wallet: https://blindguard8888.github.io/Blind-guard/ #ZamaDeveloperProgram

2/ A public limited approval bounds loss, but its threshold is readable — attackers drain right up to it. BlindGuard 🛡️ is a confidential approval firewall on @zama FHE for @BNBCHAIN Privacy Hackathon. #ZamaDeveloperProgram

3/ Funds sit in a vault holding ERC-7984 cUSDCMock (BSC testnet) behind an FHE-encrypted policy: per-tx cap, period cap + spent, whitelisted/bound spender, expiry, panic freeze, revoke. Shielding approves the exact amount only.

4/ Spends carry an encrypted amount, checked homomorphically, settling a real confidentialTransfer — full amount on pass, exactly zero on block. Frozen/expired also settle zero. Every action emits the same generic Activity(timestamp) event.

5/ Expiry: at the expiry second a spend is already expired and settles zero. Period cap auto-resets spent on the next spend after periodDuration; legacy policy resets only on re-policy.

6/ Honest privacy limit: only BlindGuard event metadata is minimised. Calldata, msg.sender, timing, storage slots and token from/to still reveal relationships. Metadata-minimised, not anonymous.

7/ Replay (v12 smoke): $40 pull settles; $900 drain blocked, zero moves; frozen spend settles zero. Owner decrypts; auditor gets expiring read-only disclosure, never fund movement. Judges deploy their own vault from the factory.

8/ Proof: v12 live BSC testnet 0x107f59483Dd816CFa36797527704c74c22373F61 · 202 contract + 96 frontend tests · Sourcify exact_match + BscScan verified (vault, factory, router, multisig).

9/ Video: [CẦN NGƯỜI DÙNG CUNG CẤP: video URL] · Demo: https://blindguard8888.github.io/Blind-guard/ · Code: https://github.com/BlindGuard8888/Blind-guard

10/ BlindGuard protects vault funds only; old approvals elsewhere still need revoking. Approvals you can't read. Limits attackers can't read at rest — probing gets only a binary pass/fail oracle. 🛡️ @zama @BNBCHAIN #ZamaDeveloperProgram
