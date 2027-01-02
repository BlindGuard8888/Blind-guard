# Freeze without front-running — private relay runbook (current v12; written for v9, generic event/getters since v11, kept in v12)

> **Current submission: BlindGuard v14 Silent Duress (BSC testnet 97), 224 contract + 96 frontend tests, coverage re-measured on v14 (89.11% line / 89.65% statement BlindGuard.sol). Everything below describing v12/v11 or earlier is a historical milestone record, not the current submission.**

Problem: `freeze(spender)` / `freezeAll()` in the public mempool can be
seen by the spender, who spends up to the remaining cap before the
freeze lands. The contract cannot hide a pending transaction. Mitigate
operationally:

1. **Pre-sign the panic tx.** Guardian keeps a signed (or one-click
   ready) `freezeAll()` transaction for the vault, with nonce/gas
   refreshed regularly. Panic response must not start with composing
   a transaction.
2. **Submit privately.** Send the freeze tx through a private
   RPC/relay endpoint (e.g. a private mempool relay / bundle service
   for BSC, or the validator-direct RPC of your infrastructure
   provider) instead of the public mempool, so spenders cannot see it
   before inclusion. Verify the endpoint actually keeps txs private —
   a plain public RPC does not.
3. **Guardian monitoring.** Guardian key on a separate device watches
   the generic `Activity(timestamp)` events plus calldata/`msg.sender`
   (v12 logs carry no spender/address, so the event alone does not say
   who acted); alert on repeated spend attempts from a known spender.
   With `probeCooldown`, probing is rate-limited, giving the guardian a
   window to freeze between attempts.
4. **Small caps are the real bound.** Worst case before any freeze
   lands is the remaining period/global cap. Size caps so that amount
   is acceptable loss; timelock (v9) prevents instant cap raises by a
   compromised owner key, multisig owner prevents single-key raises.
5. **After freeze:** verify by owner-decrypting `policyFrozen(spender)`
   / `frozenAllHandle()` (v11 removed the plaintext `policyMeta` /
   `frozenAll` getters; freeze state is FHE-encrypted), then revoke
   policy / rotate auditor handles (`revokeAuditorAndRotate`) and
   review `lastTransferred`. A frozen spend settles exactly zero with
   the same `Activity(timestamp)` event as a pass — it does not revert
   with a distinct public error.

Residual risk, stated plainly: if the freeze tx leaks to the public
mempool or the relay is unavailable, a spender can still spend up to
remaining cap first. This runbook reduces, not eliminates, that risk.
