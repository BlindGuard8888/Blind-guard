# BlindGuard — Mutation Testing (2026-12-27)

> **Historical, pre-v6 campaign.** Baseline was 123 contract tests on an
> earlier BlindGuard.sol hash; this was **not rerun on final v6 code**
> (156 contract tests). Present as historical evidence only.

Chạy trên bản copy cô lập tại `contracts/` (symlink `node_modules` từ gốc).
Project gốc không bị đụng: sha256 `contracts/BlindGuard.sol` trước và sau
đều là `bde72bcb27da5b305ce4813218a59c38887741ba87cdf5433fa549bbc97a06f3`
(`evidence/hash-before.txt`, `evidence/hash-after.txt`).

Baseline trong copy (pristine, loại `BlindGuardFuzz.ts`): **123 passing**
(8 file non-fuzz, ~107s). Cộng 2 killer test mới: 125.

## Kết quả: 18/20 mutant bị suite hiện tại giết; 2 sống sót đã có killer test

| Mutant | Thay đổi | Kết quả | Test bắt được (ví dụ) |
|---|---|---|---|
| M01 | capPerTx `le`→`lt` | KILLED (10 fail) | exact per-tx cap; deterministic 20-spend model |
| M02 | bỏ check headroom period | KILLED (8) | per-tx cap above period cap; 49+49+22 exact |
| M03 | bỏ cộng `spent` | KILLED (14) | deterministic 20-spend model |
| M04 | bỏ check freeze/freezeAll | KILLED (5) | freeze blocks; freezeAll blocks everyone |
| M05 | bỏ check `!p.active` (revoke) | KILLED* (1) | unfreeze does not reactivate a revoked policy |
| M06 | bỏ check expiry | KILLED (3) | spend one second after expiry reverts |
| M07 | blocked settle full amount thay vì 0 | KILLED (2) | Butter drain moves zero |
| M08 | withdraw bỏ `onlyOwner` | KILLED (1) | non-owner cannot call withdraw |
| M09 | requestSpend bỏ `nonReentrant` | KILLED (1) | A7 reentrancy double-spend |
| M10 | `_shareWithAuditor` return sớm | KILLED (8) | setPolicy shares new handles with active auditor |
| M11 | bỏ guard active/expiry trong `_shareWithAuditor` | KILLED (1) | expiry stops future handles and refresh |
| M12 | setPolicy reset `spent`=1 thay vì 0 | KILLED (14) | deterministic 20-spend model |
| M13 | bỏ check số dư vault | KILLED (2) | spend above vault settles zero, not partial |
| M14 | bỏ clamp `accounted` (tin token) | KILLED (1) | A6 malicious token lying about transferred |
| M15 | MAX_AUDITORS `>=`→`>` | KILLED (1) | max 3 active auditors |
| M16 | refreshAuditorView bỏ auth | KILLED* (1) | refreshAuditorView by auditor re-shares (kèm case người thứ ba) |
| M17 | bỏ guard active/expiry trong `_shareBalanceWithAuditors` (đường withdraw) | **SURVIVED** (39/39 pass) | — xem killer test |
| M18 | revoke() bỏ `frozen=true` | KILLED (1) | revoke on unknown spender leaves it inactive |
| M19 | `lastResult = ok` (bỏ `accounted==amount`) | **SURVIVED** (43/43 pass) | — xem killer test |
| M20 | grantBalanceView bỏ `onlyOwner` | KILLED (1) | non-owner cannot call grantBalanceView |

\* M05/M16 sống sót khi chỉ chạy 1 file hẹp (Edge / AuditorExtra), bị giết
khi chạy thêm Lifecycle+Access / Access+Auditor. Bài học: revoke còn được
freeze-check đỡ, nên lỗi active-check chỉ lộ ở case unfreeze-sau-revoke.

## 2 mutant sống sót + killer test đã viết

File: `contracts/test/BlindGuardMutationKillers.ts` (+ mock
`contracts/contracts/mocks/PartialTransferERC7984.sol`), bản sao ở thư mục này.

1. **M17 — auditor hết hạn nhận handle balance mới qua withdraw.**
   Auditor hết hạn vẫn nằm trong `auditorList` tới lần grant kế (mới prune),
   nên guard trong `_shareBalanceWithAuditors` là thứ duy nhất chặn
   `withdraw()` share handle balance mới cho họ. Suite cũ chỉ test đường
   spend (`_shareWithAuditor`, M11) và revoke (đã bị remove khỏi list).
   Killer: grant ttl 60s → tăng thời gian 1h → owner withdraw 10 →
   auditor decrypt `vaultBalance()` phải reject, owner đọc được 990.
2. **M19 — `lastResult` không phản ánh chuyển một phần.**
   Policy pass nhưng token chỉ chuyển 10/40 USD thì `lastResult` phải
   false. Suite cũ không có token chuyển một phần (mock độc chỉ nói dối
   số trả về lên max, clamp đưa về đúng amount). Killer dùng
   `PartialTransferERC7984` (chuyển tối đa 10 USD, trả số thật):
   spend 40 → `lastTransferred`=10, `spent`=10, `lastResult`=false.

Đã verify: killer test **pass trên pristine (2/2)**, **fail đúng 1 test
tương ứng trên từng mutant** (log: `evidence/mutation-log.txt`, mục
KILLERS-on-pristine / -on-M17 / -on-M19). Với 2 test này, score thành 20/20.
Muốn đưa vào project gốc: copy 2 file trên vào `test/` và
`contracts/mocks/` — chưa tự copy vì gốc đang để nguyên.

## Gas (local Hardhat + MockERC7984, không phải BSC live)

| Thao tác | gasUsed |
|---|---|
| setPolicy | 1.263.281 |
| spend allowed (40 USD) | 2.207.535 |
| spend blocked (60 > capTx 50) | 2.003.013 |
| freeze | 28.052 |
| withdraw (10 USD) | 960.640 |

## Tái lập

```bash
cd ~/workspace/proactivity/blindguard-mutation-2026-12-27
python3 run_mutations.py            # M01–M16 (tự restore pristine sau mỗi mutant)
# M17–M20 + kiểm chứng killer: xem evidence/mutation-log.txt
cd contracts && npx hardhat test test/BlindGuardMutationKillers.ts
```

## Giới hạn thật

- Mutant thủ công có chủ đích (20 cái, chọn chỗ quan trọng), không phải
  mutation framework quét toàn bộ toán tử — score 18/20 không suy ra được
  cho mutant chưa thử.
- Mỗi mutant chạy 1–3 file test liên quan nhất, loại fuzz cho nhanh;
  mutant "SURVIVED" nghĩa là sống sót qua các file đã chạy (M17: Auditor+
  AuditorExtra+Adversarial; M19: Boundaries+Adversarial+BlindGuard),
  không đảm bảo sống sót qua toàn bộ suite + fuzz.
- Gas đo trên mock local; số trên BSC testnet với cUSDCMock thật sẽ khác.
