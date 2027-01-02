# BlindGuard — published X post

Published: https://x.com/NgocNguyen58882/status/2137993441003118846

The published post carries the final video directly on X: 174.5 seconds (2:55), real web interface driving real BSC testnet 97 transactions, 16 successful transactions. Video file: `evidence/blindguard-v12-web-live-demo.mp4`.

Submission version is **v14** vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362` (router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13; 224 contract + 96 frontend tests). Historical live contract **v12** `0x107f59483Dd816CFa36797527704c74c22373F61` (factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c`; BSC testnet 97; Sourcify exact_match + BscScan verified for all 4, evidence in `evidence/bscscan-v12-verification.md`). Smoke v12: $40 spend passes, $900 drain blocked with zero moved, frozen spend blocked with zero moved. Tests: 202 contract + 96 frontend.

Demo: https://blindguard8888.github.io/Blind-guard/
Code: https://github.com/BlindGuard8888/Blind-guard
Video: https://x.com/NgocNguyen58882/status/2137993441003118846

---

1/ BlindGuard $40 passes, $900 is blocked at $0 — and outsiders cannot see the limit. Encrypted spending policy on @zama FHE, BSC testnet. Try it, no wallet: https://blindguard8888.github.io/Blind-guard/ #ZamaDeveloperProgram

2/ A public limited approval bounds loss, but its threshold is readable — attackers drain right up to it. BlindGuard is a confidential approval firewall on @zama FHE for @BNBCHAIN Privacy Hackathon. #ZamaDeveloperProgram

3/ Funds sit in a vault holding ERC-7984 cUSDCMock (BSC testnet) behind an FHE-encrypted policy: per-transaction cap, period cap + spent, whitelisted/bound spender, expiry, panic freeze, revoke. Shielding approves the exact amount only.

4/ Spends carry an encrypted amount, checked homomorphically, settling a real confidentialTransfer — full amount on pass, exactly zero on block. Frozen/expired also settle zero. Every action emits the same generic Activity(timestamp) event.

5/ Expiry: at the expiry second a spend is already expired and settles zero. Period cap auto-resets spent on the next spend after periodDuration; legacy policy resets only on re-policy.

6/ Honest privacy limit: only BlindGuard event metadata is minimised. Calldata, msg.sender, timing, storage slots and token from/to still reveal relationships. Metadata-minimised, not anonymous.

7/ Replay (v12 smoke): $40 pull settles; $900 drain blocked, zero moves; frozen spend settles zero. Owner decrypts; auditor gets expiring read-only disclosure, never fund movement. Users deploy their own vault from the factory.

8/ Proof: v14 live BSC testnet 0xffa0ea96500e6b51ead2e5c7a5e3927aee100362 · 224 contract + 96 frontend tests · Sourcify exact_match + BscScan verified (vault, factory, router, multisig).

9/ Video (2:55): https://x.com/NgocNguyen58882/status/2137993441003118846 · Demo: https://blindguard8888.github.io/Blind-guard/ · Code: https://github.com/BlindGuard8888/Blind-guard

10/ BlindGuard protects vault funds only; old approvals elsewhere still need revoking. Approvals you can't read. Limits attackers can't read at rest — probing gets only a binary pass/fail oracle. @zama @BNBCHAIN #ZamaDeveloperProgram
