# BlindGuard v9 hardening (2026-12-27)

Reduces the 8 remaining v8 limits. Honest scope: several are
mitigations, not elimination — see last column.

| v8 limit | v9 change | Residual |
|---|---|---|
| Owner one key, full control | `OwnerMultisig.sol` m-of-n sample (submit/confirm/execute); unit test: 2-of-3 accepts vault ownership, 1 confirmation cannot execute, old EOA loses power. Production: audited multisig (Safe) + hardware keys. | Sample is unaudited, no owner rotation. Live v9 vault ownership WAS transferred to this 2-of-3 multisig on 2026-12-27 (txs in deployment-v9.json ownershipTransfer; guardian cleared on accept then re-set via multisig). FHE decrypt ACL now belongs to the multisig contract address, so members read policy/balance via auditor grants, not direct owner decrypt. Production: audited Safe + hardware keys. |
| No timelock on cap raise/reset | Opt-in irreversible `enableTimelock(delay)` (1h–30d, only increases). After enabling: global-cap changes, `resetGlobalSpent`, `updateCaps` must `queue*` then `executeQueued*` after ETA; `cancelQueuedActions`. First global cap immediate (bootstrap). Freeze/revoke stay instant (panic path). | `setPolicy` re-policy (resets spent) and `withdraw` remain instant owner powers; timelock is opt-in, live vault enabled at 3600s after smoke. |
| Freeze front-run | Guardian preset + instant freeze + `FREEZE-PRIVATE-RELAY.md` runbook (private RPC/relay submission, pre-signed freeze tx, monitoring, small caps, cooldown). | Public-mempool front-run cannot be removed onchain in this design; relay trust/availability is operational. |
| Auditor handle decrypts forever | `revokeAuditorAndRotate(auditor)` + `rotatePolicyHandles(spender)`: caps/spent move to fresh handles shared only with owner + still-active in-scope auditors. Test: revoked auditor cannot decrypt new cap, owner can. | Old snapshots remain decryptable forever (FHE ACL has no un-grant); balance handle is the token's and rotates only on next spend/withdraw. |
| Metadata + binary probing oracle | `setProbeCooldown(sec)` (max 1d): every spend attempt incl. encrypted-blocked probes starts per-spender cooldown; next attempt reverts `CooldownActive`. Live vault: 60s. | Oracle still exists, just rate-limited; metadata (spender/expiry/period/freeze) still public; cooldown also delays legit spends. |
| Gas ~1.45–1.50M/spend | Scoped auditor sharing in `_shareAfterPolicy` (only in-scope/includeBalance auditors), single balance-handle fetch in share paths, optimizer runs=1 + viaIR (also shrinks factory runtime 27,319→22,415 bytes, under EIP-170). | FHE ops + confidentialTransfer dominate; spend gas remains ~1.4–1.5M (see deployment-v9 smoke gas). No order-of-magnitude cut without redesign. |
| Coverage 94.36% v8, fuzz/mutation historical | v9 tests +6 contract (181 total), +1 frontend (76 total). Coverage re-measured on v9 (see evidence/coverage.txt). Long fuzz rerun on v9: seed 900009, 1,200 ops, 0 violations (evidence/fuzz-v9-seed-900009.log). Targeted mutation on v9 code: 4/4 mutants killed (cooldown check, timelock ETA, rotate-on-revoke, timelock gate). | Coverage still <100%; long fuzz is 1,200 ops on v9 (18,600-op campaign remains historical pre-v6); mutation is 4 targeted v9 mutants, not full-framework; no third-party audit, no real router partner. |
| Only vault funds protected | Unchanged, documented everywhere: old approvals elsewhere must still be revoked (revoke.cash). | By design. |

## Live v9 (BSC testnet 97)
See `contracts/deployment-v9.json` for vault/factory/bound-router/
multisig addresses, smoke txs ($40 pass / $900 blocked $0), then
`enableTimelock(3600)` + `setProbeCooldown(60)`, then ownership
transfer to the 2-of-3 OwnerMultisig (guardian re-set via multisig). v8 vault
`0xaC1Ad6d28F0d519120ef6a46901bE3D5523131d8` is historical.

Sourcify exact_match (creation+runtime): vault matchId 63887740,
factory 63887776, bound router 63887744, multisig sample 63887747.
Smoke gas: legit bound spend 1,519,028; drain attempt 1,467,728.
