# BlindGuard v12 — fix pass on top of v11 metadata minimization

v12 was deployed 2026-12-29 on BSC testnet (chain 97). Historical milestone: the current submission is v14 Silent Duress; v12 remains deployed untouched as history.
It keeps the v11 security core and metadata minimization (encrypted
caps/spent/global cap, bound spends, timelock, probe cooldown, auditor handle
rotation, multisig owner, one generic `Activity(timestamp)` event, no public
relationship getters, encrypted expiry/period/freeze, constant-shape spend —
see `V11-HARDENING.md`) and closes the findings from the 2026-12-29 fix pass.
It does **not** make BlindGuard anonymous: wallet relationships, calldata
addresses, `msg.sender`, timing/block, gas payer and ERC-7984 token-transfer
`from`/`to` events remain public, and plaintext storage slots (auditor
expiry/scope, bound initiator/recipient) remain readable if the address is
known. Metadata-minimized, not erased, not anonymous.

## Deployment (current)

| Contract | Address | Sourcify |
|---|---|---|
| BlindGuard vault | `0x107f59483Dd816CFa36797527704c74c22373F61` | exact_match, matchId 64254559 |
| BlindGuardFactory | `0x11c5fabe3f31b3549d8a90a857c90986b712f096` | exact_match, matchId 64254624 |
| BoundSpendRouter | `0x229ed252d54412139d37bc2ecc106c94acbdf4e9` | exact_match, matchId 64254633 |
| OwnerMultisig sample | `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` | exact_match, matchId 64254642 |

Owner = OwnerMultisig sample; timelock delay 3600s and probe cooldown 3600s
enabled through multisig submit/confirm/execute. Full transaction list
(deploy, policy setup, smoke, freeze/unfreeze, ownership transfer, multisig
accept-ownership / guardian set / timelock + cooldown enable / queued-action
submit-confirm-execute and cancel) is in `contracts/deployment-v12.json`.

BscScan testnet verification is **confirmed for all 4 contracts**: verified
source was returned via the official Etherscan keyless MCP (evidence:
`evidence/bscscan-v12-verification.md`).

## Smoke (BSC testnet, receipts read via RPC, all `status=1`)

| Case | Result | Tx | Block | gasUsed |
|---|---|---|---|---|
| Legit $40 bound spend | PASS, $40 moved | `0xc1b39836c3e180b53dcad267b82575b50fb51181339d3abc6de973c5e883f31a` | 151313785 | 1,861,306 |
| $900 drain attempt | BLOCKED, $0 moved | `0x50ffbed300d6a396f88c6ca3690058cadae52dd1737c662dcec39f713dc29605` | 151313855 | 1,784,605 |
| Frozen $10 spend | BLOCKED, $0 moved, generic `Activity` event | `0x11da54c10bf44e059dacfa71652814db86c9778897762acdde38eb0e772f8109` | 151313937 | 1,784,605 |

Gas is FHE-dominated and stated, not hidden. For comparison, measured spend
gas by version: v4 1,124,732–1,124,756, v6 1,264,998, v9 bound spend
1,467,728–1,519,028; v11 spend gas was not measured from receipts, so no v11
figure is claimed.

## What changed in v12

- **OwnerMultisig hardening.** Confirm/execute/revoke on a nonexistent
  transaction id revert; submitting to the zero target reverts;
  `revokeConfirmation` can drop a transaction below threshold and re-confirming
  restores it; owner rotation and threshold changes are only possible via a
  multisig self-call, and a removed owner's earlier confirmation stops
  counting; submitted transactions expire after `TX_TTL` (both confirm and
  execute revert afterwards).
- **Timelock coverage extended.** Queue + execute now also covers
  `clearBound`, unfreeze / unfreeze-all, `grantAuditor`, guardian removal and
  ownership transfer. Freeze remains instant — the panic path is not delayed.
  The first guardian set is instant, guardian removal queues; an ownership
  nomination made before the timelock was enabled cannot accept afterwards.
  Queued actions expire after their execution window and become stale for a
  new owner (including after a queue reset), so a previous owner's queued
  actions cannot execute under new ownership.
- **Bound-router nonce resume.** Clearing and re-binding the same
  BoundSpendRouter resumes its nonce instead of wedging all future bound
  spends from that router.
- **Numeric bounds.** Expiry/period values above uint64 max revert instead of
  silently truncating; uint64 max itself still works.
- **Factory allowed token.** The factory enforces an immutable allowed token
  for vaults it creates (zero address = legacy unrestricted, stated honestly).
- **Frontend fixes.** Own vault required (a shared vault is inspect-only);
  reverted receipts are never shown as success; timelock execute/cancel UI and
  ABI; auditor grants exclude balance everywhere; no one-time key generation
  in the UI; period-aware cap functions; stored-vault re-verification before
  use. Frontend default addresses are synced to v12 (vault/factory/router/multisig;
  96/96 frontend tests, production build successful).

## Tests

202 contract tests + 96 frontend tests passing (v11: 192 + 78). The +10
contract tests are `contracts/test/BlindGuardFix2912.ts` (multisig
nonexistent-id/zero-target, confirmation revoke, self-call-only rotation,
TX_TTL expiry, timelock coverage, guardian queueing, queued-action
expiry/stale-owner, bound-router nonce resume, uint64 bounds, factory allowed
token); the +18 frontend tests over v11's 78 include 8 in `frontend/test/fix2912.test.ts` and the v12 default-address tests in `frontend/test/v12.test.ts`.

Coverage (87.16% line / 88.35% statement for BlindGuard.sol), the 1,200-op
long fuzz and targeted mutation figures in this pack were measured on v11 or
earlier and were **not** re-run for v12. Verbatim test-output files in
`evidence/` predate v12 and must be regenerated. The v12 pitch video is
rendered (`evidence/blindguard-pitch-v12.mp4`, 144.5s, narration 202+96,
script `VIDEO-SCRIPT-V12.md`); upload pending user. The v11 cut
`evidence/blindguard-pitch.mp4` (130.3s, 192+78) is historical only.

## Honest limits (unchanged unless noted)

- Relationships still leak: calldata contains spender/auditor/initiator/
  recipient addresses (and plaintext expiry/periodDuration) for management
  and bound-spend calls; `msg.sender` of a spend is public; timing/block and
  gas payer are public; ERC-7984 token-transfer `from`/`to` events reveal the
  relationship. Only BlindGuard's own event metadata is minimised. There is
  no anonymity set; treat every spend as attributable to its vault.
- Auditor expiry/scope and bound initiator/recipient remain plaintext storage
  (readable via storage slots if the address is known); only the getters and
  logs were removed.
- Pass/fail probing is rate-limited by the probe cooldown, not eliminated:
  the recipient of a real transfer can always tell whether funds arrived.
- Auditor snapshots already granted stay decryptable (FHE ACL cannot
  un-grant); rotation protects future handles only.
- Freeze can still be front-run in a public mempool; use the private relay
  runbook (FREEZE-PRIVATE-RELAY.md).
- Sample multisig is unaudited; production needs Safe + hardware keys. No
  third-party audit (skipped for cost), no real partner router yet, not
  mainnet-ready as-is (new deployment, production wrapper/SDK and audit
  required).
- BscScan testnet verification is confirmed for all 4 contracts (evidence: `evidence/bscscan-v12-verification.md`).
  GitHub repo, hosted demo, video upload and X post links are user-supplied
  placeholders in the submission docs — none are invented here.

## History

v11 vault `0xc6D85CF770e5b375195424330973A3DeD1e503A5` (metadata-minimized
milestone, 192+78 tests, `contracts/deployment-v11.json`), v10 vault
`0x13dc3aAF08B6F527b70FE8E38d43f03f2e9c3E0C` (186+77), v9 vault
`0x7881b4c1545e18791e549AF2f2b37Fa714C8d9B0` (181+76); v8–v1 records kept in
`contracts/deployment-v*.json` and the evidence docs. Test-count history:
v9 181+76, v10 186+77, v11 192+78, v12 202+96.
