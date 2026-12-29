# BlindGuard v11 — metadata-minimized mode

> Historical milestone (192 contract + 78 frontend tests). Current deployment is v12 (202+96; see `V12-HARDENING.md`); v11 is kept as history only.

v11 keeps the v10 security core (encrypted caps/spent/global cap,
bound spends, timelock covering setPolicy/withdraw, probe cooldown,
auditor handle rotation, multisig owner) and minimizes public
metadata. It does **not** erase metadata: on a public chain the
transaction existence, timing/block, contract called, gas payer,
calldata addresses and ERC-7984 `from`/`to` remain public.

## What changed

- **One generic event.** Every application action (policy, freeze,
  auditor grant/revoke, queue/execute, spend, withdraw, ownership,
  factory creation, multisig submit/confirm/execute) emits the same
  `Activity(uint256 timestamp)`. No spender, auditor, initiator,
  recipient, expiry, eta or cooldown value appears in logs.
- **No public relationship getters.** `policyMeta`, `auditorMeta`,
  `spenders`, `auditorList`, `frozenAll`, `guardian`, `pendingOwner`,
  `boundPolicy`, `policyPeriod`, `auditorIncludeBalance`,
  `spendersCount`, factory `allVaults`/`allVaultsPage`/`vaultCount`/
  `totalVaults`/`vaultsOf`, router/multisig storage getters are gone.
  `vaultsOfPage(owner, offset, limit)` remains so a creating user can
  rediscover their own vaults; the frontend verifies `owner()` and
  `token()` before switching.
- **Encrypted policy state.** Expiry, period duration, period start
  and freeze flags (per-spender and global) are FHE ciphertexts,
  owner-decryptable via `policyExpiry`, `policyFrozen`,
  `frozenAllHandle`, `policyPeriodDuration`, `policyPeriodStart`.
- **Constant-shape spend.** Frozen, frozen-all and expired policies
  no longer revert with distinct errors; the checks are folded
  homomorphically into the same `ok` bit as the caps, settle exactly
  zero, and emit the same `Activity` event as a pass or a cap block.
  `NoPolicy`, probe-cooldown and bound-mismatch still revert (they
  reveal only that the caller has no policy / must wait / mis-bound).
- **Period reset** is evaluated homomorphically and lazily: with
  `setPolicyWithPeriod` (`periodDuration` ≥ 3600s) `spent` auto-resets
  on the next spend once the period has elapsed, and the window
  re-anchors to that triggering spend (encrypted anchored multiples
  would need encrypted division; drift only delays the next reset).
  Legacy `setPolicy` (`periodDuration = 0`) has no auto-reset; `spent`
  then resets only on re-policy. A spend at `block.timestamp == expiry`
  is already expired and settles exactly zero; only
  `block.timestamp < expiry` can pass.
- **One-time identity in the frontend.** A button generates a fresh
  spender + recipient keypair locally (keys stay in browser session
  memory, never stored or sent) and fills the spender field; the
  connected wallet acts as relayer for owner actions. Funding an
  ephemeral spender with gas can re-link it — a bound router settling
  to the one-time recipient is the preferred pattern.

## Honest limits (unchanged or new)

- Calldata still contains spender/auditor/initiator/recipient
  addresses (and plaintext expiry/periodDuration) for management and
  bound-spend calls; `msg.sender` of a spend is public, and ERC-7984
  token-transfer `from`/`to` events still reveal the relationship.
  Only BlindGuard's own event metadata is minimised — relationships
  are not hidden. Policy keys remain spender addresses: a commitment
  key without a shared ZK anonymity set would be deterministic and
  recomputable by anyone who knows the spender, so it was not added.
- Auditor expiry/scope and bound initiator/recipient remain plaintext
  storage (readable via storage slots if the address is known);
  only the getters and logs were removed.
- Pass/fail probing is rate-limited by the cooldown, not eliminated:
  the recipient of a real transfer can always tell whether funds
  arrived.
- Auditor snapshots already granted stay decryptable (FHE ACL cannot
  un-grant); rotation protects future handles only.
- Freeze can still be front-run in a public mempool; use the private
  relay runbook (FREEZE-PRIVATE-RELAY.md).
- Gas remains FHE-dominated; measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M); v11 spend gas is not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed.
- Sample multisig is unaudited; production needs Safe + hardware
  keys. No third-party audit (skipped for cost), no real partner
  router yet.
- Role separation is conservative in v11: an active policy blocks
  auditor/guardian roles for that address even after its encrypted
  expiry passes, until the owner revokes the policy.


## Anonymity status and ZK roadmap (evaluated 2026-12-29, not shipped)

BlindGuard v11 is metadata-minimized, not anonymous. Amounts, caps, spent
totals, expiry, period and freeze state are FHE-encrypted, and all
application actions emit one generic `Activity(timestamp)` event; but
calldata addresses, `msg.sender`, gas payer, timing/block and ERC-7984
transfer `from`/`to` remain public, and no anonymity set exists today. ZK
membership was evaluated and deliberately **not** shipped for this
submission: with per-owner vaults, a membership proof would hide which
spender acted inside a vault while the vault itself — the identifying
information — stays public, and a shared anonymity set requires a shared
settlement pool, a state-commitment design binding ZK proofs to FHE policy
state, epoch batching and a relayer network. Shipping that without real
users would produce a sybil-sized set and an anonymity claim we cannot
support. Meaningful anonymity needs roughly 20-50 independent active
vaults per epoch (100+ sustained against intersection attacks); today
there is one live demo vault and no partner router.

Roadmap (gated, not scheduled): (1) publish a threat model and the minimum
effective anonymity set enforced (independent active vaults per epoch,
spends delayed rather than settled below threshold); (2) design shared-pool
custody and the ZK-FHE state binding, including revocation/freeze and
auditor disclosure; (3) implement membership + rate-limiting nullifiers and
epoch batching behind a relayer interface with anti-censorship fallback
(self-submit always possible, at reduced privacy); (4) external
circuit/contract audit and a testnet soak with independent users; only then
claim anonymity, publishing the measured effective set size per epoch.
Until step 4 completes, treat every BlindGuard spend as attributable to
its vault.
