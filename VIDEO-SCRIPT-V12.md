# BlindGuard — video script v12 (2026-12-29)

> File riêng cho phần video v12; `pitch-script.md` đã đồng bộ v14 Silent Duress/224+96; tệp này là kịch bản video v12 lịch sử.
>
> **v12 live (BSC testnet 97):** vault `0x107f59483Dd816CFa36797527704c74c22373F61`,
> factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`,
> BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`,
> OwnerMultisig `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`.
> Smoke: chi $40 qua (moved $40), chặn $900 (moved 0), đóng băng (moved 0).
> Tests: 202 contract + 96 frontend. Sourcify exact_match + BscScan verified
> cả 4 (bằng chứng: `evidence/bscscan-v12-verification.md`).
>
> Video cũ `evidence/blindguard-pitch.mp4` là bản **v11**, 130,3 giây,
> 1280×720, narration 192+78 — không dùng cho v12.
> Video v12: `evidence/blindguard-pitch-v12.mp4` +
> `evidence/blindguard-pitch-v12.srt`, render bằng
> `evidence/make-pitch-video-v12.py` (thẻ chữ PIL + TTS tiếng Anh +
> phụ đề cháy, cùng khuôn bản v11). Độ dài thật ghi ở cuối file này sau
> khi render và kiểm tra khung hình. Chưa upload, chưa đăng ở đâu.

## Narration (7 scenes, khớp make-pitch-video-v12.py)

1. **Title.** "BlindGuard. Approvals you can't read. Limits attackers can't
   read at rest. A confidential approval firewall on the Zama Protocol.
   Version twelve, the factory, bound router and multisig owner are live on
   BNB Smart Chain testnet."
   On-screen: vault v12 + factory addresses, ERC-7984 cUSDCMock,
   Sourcify + BscScan exact_match/verified, 4 contracts.
2. **ButterSwap.** "On December twenty-fourth, the ButterSwap router exploit
   reportedly drained about three point two million dollars through
   standing, unlimited approvals. Victims signed nothing new. A public
   limited approval bounds the loss, but its threshold is readable."
   (~$3.2M là số báo cáo, ghi "reportedly" trên màn hình.)
3. **Encrypted limits.** "BlindGuard never gives a router a standing direct
   approval. Funds sit in a vault behind an FHE-encrypted policy:
   per-transaction cap, period cap, cumulative spent, expiry and freeze
   state, all encrypted. Shielding approves the wrapper for the exact
   amount only."
4. **Metadata minimized.** "Version twelve keeps metadata minimized. Every
   action emits one generic Activity event. No spender, auditor or expiry
   in logs, no public relationship getters. Frozen or expired spends settle
   exactly zero with the same event shape as a pass. The frontend can
   generate one-time spender and recipient identities."
5. **Live proof.** "Live proof on version twelve. A legitimate
   forty-dollar bound spend settles a real confidential transfer. The
   nine-hundred-dollar Butter-style drain is blocked and exactly zero
   moves. A frozen spend also settles zero, without a revealing revert."
   On-screen tx: $40 `0xc1b39836…883f31a`, $900 `0x50ffbed3…dc29605`,
   timelock/cooldown 3600s/3600s.
6. **Evidence.** "Evidence: two hundred two contract plus ninety-six
   frontend tests, zero failing. All four live contracts are Sourcify
   exact match and BscScan verified. Ownership sits with a two-of-three
   multisig, and auditors get expiring read-only disclosure."
7. **Honest limits + close.** "Honest limits: BlindGuard protects funds
   inside the vault. Old approvals elsewhere still need revoking. Metadata
   is minimized, not erased, and this is testnet, not mainnet-ready
   without a production wrapper and audit. BlindGuard: approvals you can't
   read; limits attackers can't read at rest."
   End card: @zama @BNBCHAIN #ZamaDeveloperProgram.

## Render check

- Render xong 2026-12-29: `evidence/blindguard-pitch-v12.mp4`
  **144,5 giây** (dưới 3 phút), 1280×720, 24 fps, H.264 + AAC,
  2.675.056 byte; phụ đề `evidence/blindguard-pitch-v12.srt` cháy vào hình.
- Render lại 2026-12-29 với lời ninety-six frontend tests (bản trước còn
  số test cũ). Đã trích và xem khung hình ở giây 5 (v12 LIVE, vault/factory
  đúng địa chỉ v12, Sourcify + BscScan exact_match + verified), giây 80
  (metadata minimized, Activity(timestamp) only), giây 106 (thẻ 202 + 96
  frontend tests, 298 tests total, phụ đề "ninety-six frontend tests"
  khớp). SRT sạch số test cũ/eleven/192/seventy-eight/v11.
- Video v11 cũ `evidence/blindguard-pitch.mp4` (130,3 giây) giữ nguyên
  làm lịch sử, không ghi đè. Chưa upload video v12 ở đâu; bài X số 9 vẫn
  để placeholder chờ anh upload và cung cấp link.
