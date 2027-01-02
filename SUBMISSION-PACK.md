# BlindGuard — Submission pack (v14, submission version)

> **$40 passes. Forced $900 with a duress code settles only the $40 decoy budget — and outsiders cannot see the limit.**
> Silent Duress: the same wallet and spend function. A normal code spends
> normally. A duress code settles only a small decoy, auto-freezes the main
> funds, and alerts the guardian — all encrypted.

## Links
- Demo (JUDGE MODE, real BSC-testnet transactions, no wallet or test BNB needed): https://blindguard8888.github.io/Blind-guard/
- GitHub (public): https://github.com/BlindGuard8888/Blind-guard
- Video (YouTube): https://youtu.be/84OdVz70C7U
- X post v14 Silent Duress: https://x.com/ngocnguyen58882/status/2139345738912178358
- X post with video (v12 historical): https://x.com/NgocNguyen58882/status/2137993441003118846
- HackQuest: https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon (Zama track)

## Contracts (BSC testnet 97)
- v14 vault (submission version): `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`
- v14 BoundSpendRouter: `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`
- Factory (unchanged v13): `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`
- v13 sealed-freeze vault (historical): `0xc669D7EC7B5b92a9C96021B861eDfba5cA8a7998`
- v12 vault (historical, shared inspect-only vault in the web UI): `0x107f59483Dd816CFa36797527704c74c22373F61`
- Token: ERC-7984 cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`
- Sourcify match: v14 vault 65125372, v14 router 65125388; v13 65113550/65113651/65113679; v12 exact_match all 4 (64254559/64254624/64254633/64254642), BscScan testnet verified for v12 (`evidence/bscscan-v12-verification.md`).

## Proof
- Normal spend $40 passes; forced $900 with the duress code settles only the $40 total decoy budget, auto sealed-freezes main funds (next normal $10 blocked at $0), encrypted alert counter decryptable only by guardian and owner. See `V14-SILENT-DURESS.md`.
- Tests: 224 contract + 96 frontend passing (`evidence/test-output-v14.txt`, `evidence/frontend-test-output-v14.txt`). Test-count history: v9 181+76, v10 186+77, v11 192+78, v12 202+96, v13 205+96, v14 224+96.
- Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (all-files 83.37% / 84.74%; coverage run 185/224 passing, 39 KMS mock decrypt clock-skew failures under instrumentation, normal v14 suite 224/224; historical v11 coverage 87.16% / 88.35%) (`evidence/coverage.txt`, full log `evidence/coverage-v14-run.log`).

## Honest limits
BlindGuard hides the spending limit, the reason for blocking, and the freeze
schedule from outsiders. The owner, and a granted auditor within scope, can
decrypt what they are granted. Wallet addresses, transaction timing, the fact
that a transaction happened, and token transfer events remain public. This is
metadata-minimized confidentiality, not full anonymity. Testnet only,
unaudited; mainnet needs a production ERC-7984 wrapper and an independent audit.

## Owner-only fields
Team name, member names and prize contact are filled in the HackQuest profile
form by the owner and are not stored in this repository.
