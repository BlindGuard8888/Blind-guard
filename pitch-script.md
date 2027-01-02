# BlindGuard — video pitch script (synced to v14 Silent Duress 2027-01-02, ≤3 min; current submission v14, 224+96 tests; the linked mp4 `evidence/blindguard-pitch-v12.mp4`, 144.5s, narration 202+96, is the v12 historical recording — v14 video not yet recorded)

> **Current submission: BlindGuard v14 Silent Duress (BSC testnet 97).** Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`, router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`, factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`. Same wallet and spend function: normal code spends normally; duress code settles only a $40 decoy, auto sealed-freezes main funds, and increments an encrypted guardian alert. Tests: 224 contract + 96 frontend passing. Coverage re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol (evidence/coverage.txt). Judge mode creates fresh vaults through the unchanged v13 factory, then re-verifies the recorded v14 silent-duress vault code and three duress receipts live on-chain; a fresh v14 vault is not factory-created because a factory embedding the 24,488-byte v14 vault would exceed EIP-170. Sections below describing v12/v11 are historical milestones unless stated otherwise.


> **Historical v12 (2026-12-29, BSC testnet 97):** vault `0x107f59483Dd816CFa36797527704c74c22373F61`, factory `0x11c5fabe3f31b3549d8a90a857c90986b712f096`, BoundSpendRouter `0x229ed252d54412139d37bc2ecc106c94acbdf4e9`, OwnerMultisig sample `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` (owner = multisig; timelock 3600s + probe cooldown 3600s enabled). Smoke: legit $40 PASS (moved $40, tx `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a`, gasUsed 1,861,306), $900 drain BLOCKED (moved $0, tx `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605`, gasUsed 1,784,605), frozen $10 BLOCKED (moved $0, generic `Activity` event, tx `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109`, gasUsed 1,784,605). Tests: contract 202 passing, frontend 96 passing. Sourcify exact_match for all 4 v12 contracts (vault matchId 64254559, factory 64254624, BoundSpendRouter 64254633, OwnerMultisig 64254642). BscScan testnet verification is **confirmed for all 4 contracts** (verified source returned via the official Etherscan keyless MCP; evidence in `evidence/bscscan-v12-verification.md`). v12 keeps the v11 metadata minimization (one generic `Activity(timestamp)` event for every application action, no spender/auditor/recipient/expiry in BlindGuard logs, public relationship getters removed, expiry/period/freeze state FHE-encrypted, constant-shape spend settling exactly zero when frozen/frozen-all/expired) and adds the 2026-12-29 fix pass: multisig nonexistent-id/zero-target reverts, confirmation revoke, owner rotation/threshold only via multisig self-call, submitted-tx TTL expiry; timelock coverage extended to clearBound/unfreeze(-all)/grantAuditor/guardian-removal/ownership transfer (freeze stays instant), queued-action expiry and stale-owner invalidation; bound-router clear + re-bind resumes the nonce instead of wedging; expiry/period above uint64 max revert instead of truncating; factory immutable allowed-token enforcement. Honest privacy limit: metadata-minimized, **not anonymous** — wallet relationships, calldata addresses, `msg.sender`, timing/block, gas payer and ERC-7984 token-transfer `from`/`to` events remain public, and some plaintext state (auditor expiry/scope, bound initiator/recipient) remains readable via storage slots if the address is known. See `V12-HARDENING.md` (and `V11-HARDENING.md` for the metadata design). Coverage was last re-measured on v11 (87.16% line / 88.35% statement BlindGuard.sol; coverage run 181/192 passing, 11 KMS decrypt clock-skew failures; normal v11 suite 192/192) and has **not** been re-measured on v12. The v12 pitch video is rendered: `evidence/blindguard-pitch-v12.mp4` (144.5s, narration 202+96, script `VIDEO-SCRIPT-V12.md`); historical upload note superseded; the linked video is the v12 historical recording linked in README. The v11 cut `evidence/blindguard-pitch.mp4` (130.3s, 192+78) is historical only. Historical v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (192+78 tests at that milestone), historical v10 vault `0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C` (186+77), historical v9 vault `0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0`.


Historical v12 sync line (superseded): 202 contract tests + 96 frontend tests. Current submission is v14: **224 contract + 96 frontend tests, 0 failing**.
On-chain current is **v14 Silent Duress vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`** + router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9` + unchanged v13 factory `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542` (BSC testnet 97; Sourcify match vault 65125372 / router 65125388; historical v12 set exact_match + BscScan verified).
Historical coverage line (superseded): coverage was re-measured on v11 at that milestone (87.16% / 88.35%); current coverage is re-measured on v14: 89.11% line / 89.65% statement BlindGuard.sol. V11 long fuzz 1,200 ops seed 900011, 0 violations; v11 targeted mutation 5/5 killed; 18,600-op campaign + 20/20 mutation remain historical pre-v6 (fuzz/mutation not re-run for v12).
Historical v12 narration note (superseded). The v14 video is not yet recorded; the linked mp4 is the v12 historical recording.

## Current submission body — v14 Silent Duress

- Current version: **v14 Silent Duress** on BSC testnet 97. Vault `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`; router `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9`; factory unchanged v13 `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`.
- Story: $40 passes. Forced $900 with a duress code settles only the $40 decoy budget — and outsiders cannot see the limit. Silent Duress uses the same wallet and spend function: a normal code spends normally; a duress code settles only a $40 decoy, auto sealed-freezes main funds, and increments an encrypted guardian alert.
- Proof: normal $40 passed; forced $900 settled only $40 decoy; next normal $10 blocked at $0. Tests: **224 contract + 96 frontend passing** (`evidence/test-output-v14.txt`, `evidence/frontend-test-output-v14.txt`).
- Judge mode creates fresh vaults through the v13 factory, then re-verifies the recorded v14 duress vault and receipts live on-chain; a fresh v14 vault is not factory-created (EIP-170 size limit), stated plainly.
- Honest limits: testnet only, unaudited; wallet addresses, timing, transaction existence and token-transfer events remain public; metadata-minimized confidentiality, not full anonymity.
- Coverage: see `evidence/coverage.txt` for the measured version and log; do not read historical coverage as v14 coverage unless that file says v14.
- Fuzz logs in `evidence/` are historical unless named v14; current v14 proof is the 224+96 test logs and on-chain duress receipts above.

## Historical milestones (v13 / v12 / earlier)

Everything below this heading is historical context, not the current submission, unless a line explicitly says v14.


## Narration (8 scenes)

1. **Title.** "BlindGuard. Approvals you can't read. Limits attackers can't read at
   rest, probing gets only a binary pass-or-fail oracle. A confidential approval
   firewall on the Zama Protocol, BNB Smart Chain testnet."
2. **ButterSwap.** "On December twenty-fourth, twenty twenty-six, the ButterSwap
   router exploit reportedly drained about three point two million dollars through
   standing, unlimited approvals. Victims signed nothing new. A public limited
   approval bounds the loss, but its threshold is readable, so an attacker can drain
   right up to that limit."
   (On-screen source note: Butter revoke warning + Unchained/Blockaid reporting;
   ~$3.2M is a reported figure.)
3. **Encrypted limits.** "BlindGuard never gives a router a standing direct
   approval. Funds sit in a vault holding ERC-7984 cUSDCMock, behind an
   FHE-encrypted policy: per-transaction cap, period cap, cumulative spent, one
   whitelisted spender, expiry, and panic freeze. Shielding approves the wrapper
   for the exact amount only."
4. **$40 pass (v12 smoke).** "Live on BSC testnet, vault version twelve. A
   legitimate forty-dollar pull is encrypted, checked homomorphically against
   encrypted caps, and settles a real confidential transfer. Transaction on screen."
5. **$900 blocked (v12 smoke; frozen $10 also blocked, zero moved).** "Now replay the Butter attack. The
   compromised router tries nine hundred dollars, no new signature. Blocked. Exactly
   zero moves, and the BlindGuard event is identical to a pass, so it does not
   reveal which limit or state failed: every action emits the same generic Activity event, with no addresses or expiry in BlindGuard logs. Calldata, storage slots and token events still reveal relationships — metadata is minimised, not erased. Probing is rate-limited by a probe cooldown."
6. **Auditor + metadata-minimized, v12 hardening.** "An auditor gets expiring, read-only disclosure, never the right to move funds. BlindGuard removes plaintext relationship getters and encrypts expiry, period and freeze state at rest, while wallet relationships, calldata, timing, storage slots and token events still reveal who interacts with whom: metadata-minimized, not anonymous. Version twelve hardens the multisig, timelock, queued actions, bound-router nonce, numeric bounds and factory token check. A timelock, probe cooldown, auditor handle rotation and a two-of-three multisig owner remain. Judges deploy their own vault from the factory."
7. **Silent Duress.** "Same wallet, same spend function. The normal code spends normally. Under coercion, the duress code settles only a forty-dollar decoy, auto sealed-freezes the main funds, and increments an encrypted guardian alert. The next normal ten dollars is blocked at zero."
8. **Evidence.** "Evidence: two hundred twenty-four contract plus ninety-six frontend tests, zero failing. Live v14 smoke: normal forty passes, forced nine hundred settles only forty decoy, next normal ten blocked at zero. The v14 vault and router are Sourcify match; the historical v12 set is exact-match and BscScan verified. Coverage was measured on version eleven only."
8. **Honest limits + close.** "Honest limits: BlindGuard protects funds inside the
   vault. Old approvals elsewhere still need revoking. Metadata is minimized, not erased: calldata, sender, timing and token transfers stay public. Pass
   or fail is binary-visible to the spender, and this is testnet, not mainnet-ready
   without a production wrapper and audit. BlindGuard: approvals you can't read;
   limits attackers can't read at rest."
   End card: @zama @BNBCHAIN #ZamaDeveloperProgram.

## v14 Silent Duress scene (current)
"Same wallet, same spend. A normal code spends normally. Under coercion, a duress code settles only a forty-dollar decoy, auto sealed-freezes the main funds, and alerts the guardian through an encrypted counter. Outsiders see the same generic event."
