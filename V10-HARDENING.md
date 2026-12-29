# BlindGuard v10 hardening (2026-12-28)

Built on v9. No paid audit (skipped by owner decision, cost).

## What changed in the contract
1. **Timelock covers setPolicy / setPolicyWithPeriod / withdraw.**
   With `timelockDelay > 0`, the direct calls revert
   `TimelockRequired`; use `queueSetPolicy` /
   `queueSetPolicyWithPeriod` / `queueWithdraw`, then
   `executeQueuedSetPolicy` / `executeQueuedWithdraw` after the ETA.
   Queued cap/amount handles are owner-decryptable while queued, full
   validation re-runs at execute time, and `cancelQueuedActions`
   clears them. **Freeze / freezeAll / revoke stay instant** (panic
   path never waits). Bootstrap: set first global cap + policies
   before enabling the timelock, or queue them.
2. **Probe cooldown longer + configurable:** `MAX_PROBE_COOLDOWN`
   raised 1 day -> 7 days. Lengthening is instant; shortening or
   disabling while a timelock is enabled must go through
   `queueProbeCooldown` + `executeQueuedProbeCooldown`, so a
   compromised owner key cannot instantly re-open fast probing.
   Live v10 vault: cooldown 3600s (v9 was 60s).
3. **Auditor handle rotation is automatic:**
   - plain `revokeAuditor` now rotates the scoped policy's
     caps/spent handles (same as `revokeAuditorAndRotate`, kept as
     an alias);
   - `updateCaps` / `executeQueuedUpdateCaps` rotate the spent
     handle (previously the spent handle survived a cap change, so a
     revoked auditor could still read current spent);
   - re-policy already created fresh handles shared only with
     auditors active at that moment — now documented and tested.
   Old snapshots already granted stay decryptable forever (FHE ACL
   cannot un-grant); the vault balance handle belongs to the token
   and only changes on the next spend/withdraw.
4. **Queued actions remember who queued them.** After an ownership
   transfer, executing a policy/withdraw/global-cap/caps action
   queued by the previous owner reverts `StaleQueuedAction` (the new
   owner cannot decrypt the queued amounts, so blind execution is
   blocked); cancel and re-queue instead.
5. **FHE.allow optimisation (safe subset only):**
   - no `FHE.allow` on the intermediate period-reset spent handle
     (overwritten in the same transaction; final handle is allowed);
   - unchanged balance handle is not re-allowed to owner/auditors on
     policy-only changes (cache of last shared handle; ACL grants
     cannot be un-granted, so skipping a repeat allow of the exact
     same handle to the same address is safe; spend/withdraw change
     the handle and the cache misses);
   - shared `_allowToOwner` / `_checkQueued` helpers (bytecode:
     BlindGuard runtime 20,311 B, factory runtime 24,345 B — under
     the 24,576 B EIP-170 limit with 231 B margin; v10 without the
     helpers was 24,567 B, 9 B margin).
   `allowThis` was NOT removed from lastResult/lastTransferred/
   lastWithdrawn: the contract must stay ACL-allowed to re-share
   those handles later (ownership refresh / accept), and ACL
   `allow()` reverts when the caller is not allowed.

## Tests
- Contract: **186 passing** (181 v9 + 5 v10), verbatim output in
  `evidence/test-output.txt`.
- Frontend: **77 passing** (76 + 1 v10 ABI), build pass; frontend
  routes setPolicy/withdraw to the queue when a timelock is enabled
  and only sets the global cap when unset.
- Coverage re-measured on v10: BlindGuard.sol **91.88% line /
  92.72% statement**, all-files 83.91% / 85.59%
  (`evidence/coverage.txt`; the coverage-instrumented run had 2
  cleartext-KMS timestamp decrypt failures, normal suite 186/186).

## Residuals (honest)
- Metadata (spender, expiry, period, freeze, auditor scope, queued
  ETAs) is plaintext and the pass/fail oracle still exists;
  cooldown rate-limits probing but cannot remove the oracle —
  that is inherent to a spend that either settles or settles zero.
  "Deleting" metadata would break expiry/freeze/auditor operation
  and judge verifiability; the encrypted caps/amounts are the secret.
- Gas stays FHE-dominated (~1.47-1.52M per bound spend on v9;
  v10 smoke gas in `contracts/deployment-v10.json`).
- Auditor/owner old snapshots decryptable forever (ACL).
- Freeze can still be front-run in a public mempool; private-relay
  runbook (`FREEZE-PRIVATE-RELAY.md`) + cooldown + small caps are
  mitigations, not elimination.
- `setBoundPolicy`/`clearBoundPolicy`, `unfreeze`, `grantAuditor`,
  `setGuardian`, ownership transfer remain instant owner powers
  (through the multisig on the live vault).
- OwnerMultisig is a sample, unaudited; production needs Safe +
  hardware keys. No third-party audit (skipped, cost), no real
  router partner yet.
- Video mp4 narration was still v9/181+76 at v10 time (historical;
  superseded — current mp4 is the rendered v12 cut, 144.5s, narration
  202+96, upload pending user; v11 cut 130.3s/192+78 historical).
  GitHub public / hosted demo / X post / HackQuest submission still
  need the user's accounts.
