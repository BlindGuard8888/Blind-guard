# BlindGuard — published X posts (v14 Silent Duress current + v12 historical)

> Current v14 Silent Duress X post: https://x.com/ngocnguyen58882/status/2139345738912178358
> Video (YouTube): https://youtu.be/84OdVz70C7U
> The thread below is the historical v12 post. The v14 update text at the end of this file is the published v14 update.

Published v14: https://x.com/ngocnguyen58882/status/2139345738912178358
Published v12 (historical, video): https://x.com/NgocNguyen58882/status/2137993441003118846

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

8/ Proof: v14 live BSC testnet 0xffa0ea96500e6b51ead2e5c7a5e3927aee100362 · 224 contract + 96 frontend tests · Sourcify match for v14 vault/router; exact_match + BscScan verified is the historical v12 set (vault, factory, router, multisig).

9/ Video (2:55): https://x.com/NgocNguyen58882/status/2137993441003118846 · Demo: https://blindguard8888.github.io/Blind-guard/ · Code: https://github.com/BlindGuard8888/Blind-guard

10/ BlindGuard protects vault funds only; old approvals elsewhere still need revoking. Approvals you can't read. Limits attackers can't read at rest — probing gets only a binary pass/fail oracle. @zama @BNBCHAIN #ZamaDeveloperProgram

---

## v14 Silent Duress update (published: https://x.com/ngocnguyen58882/status/2139345738912178358)

1/ BlindGuard v14 adds Silent Duress: the same wallet, the same spend function, two encrypted codes. A normal code spends normally. A duress code settles only a small decoy, auto-freezes the main funds, and alerts the guardian — all encrypted. @zama FHE, BSC testnet. #ZamaDeveloperProgram

2/ Forced to spend $900? With the duress code only the $40 decoy budget settles, main funds auto sealed-freeze, and the encrypted guardian alert increments. The next normal $10 is blocked at $0. Outsiders see the same generic event.

3/ Live v14 vault: 0xffa0ea96500e6b51ead2e5c7a5e3927aee100362 · 224 contract + 96 frontend tests · coverage re-measured on v14: 89.11% line BlindGuard.sol. Demo: https://blindguard8888.github.io/Blind-guard/ Code: https://github.com/BlindGuard8888/Blind-guard @zama @BNBCHAIN #ZamaDeveloperProgram

Honest limit: judge mode creates fresh vaults through the unchanged v13 factory and re-verifies the recorded v14 duress receipts live on-chain; it does not execute a new duress spend, because a factory embedding the 24,488-byte v14 vault would exceed EIP-170.
