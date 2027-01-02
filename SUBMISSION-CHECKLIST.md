# Submission checklist — BlindGuard v14 (submission version)

Deadline: 23:59 UTC, 15 Jan 2027 (Zama track, BNB Privacy Hackathon on HackQuest).

## Done
- [x] v14 silent duress live on BSC testnet 97: vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, BoundSpendRouter `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Sourcify match vault 65125372 / router 65125388. See `V14-SILENT-DURESS.md`.
- [x] v13 sealed freeze and v12 remain deployed as historical milestones, untouched.
- [x] Tests: 224 contract + 96 frontend passing. Verbatim logs: `evidence/test-output-v14.txt`, `evidence/frontend-test-output-v14.txt`. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (all-files 83.37% / 84.74%; coverage run 185/224 passing, 39 KMS mock decrypt clock-skew failures under instrumentation, normal v14 suite 224/224; historical v11 coverage 87.16% / 88.35%) (`evidence/coverage.txt`, full log `evidence/coverage-v14-run.log`).
- [x] Public GitHub: https://github.com/BlindGuard8888/Blind-guard
- [x] Hosted demo: https://blindguard8888.github.io/Blind-guard/ (JUDGE MODE runs real BSC-testnet transactions, no wallet or test BNB needed)
- [x] Video (YouTube): https://youtu.be/84OdVz70C7U
- [x] X post v14 Silent Duress: https://x.com/ngocnguyen58882/status/2139345738912178358
- [x] X post with video (v12 historical): https://x.com/NgocNguyen58882/status/2137993441003118846

## Owner actions before final submission
- [ ] Confirm the HackQuest project fields point at v14 (vault above), the demo and GitHub links above, and the current X post.
- [ ] Fill team name, member names and prize contact in the HackQuest profile form (not stored in this repository).
- [ ] Record the final demo/presentation videos against the frozen v14 web build, then update the video link in HackQuest.
- [ ] Screenshot the HackQuest submission confirmation.
