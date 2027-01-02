# BlindGuard v14 — silent duress (BSC testnet 97)

One clear difference: **the same wallet, the same spend function, two
encrypted codes — the normal code spends normally, the duress code
quietly settles only a decoy, freezes the main funds, and alerts the
guardian.**

## How it works

1. The owner configures duress for a spender policy with
   `setDuressPolicy(spender, normalCode, duressCode, decoyBudget)`.
   All three values are FHE-encrypted `euint64`. The codes receive
   `FHE.allowThis` only — **no decrypt grant to anyone**: not the
   owner, not the guardian, not the spender, not an auditor. The
   decoy budget is owner-decryptable only.
2. Every spend then enters the same function,
   `requestSpendWithCode(amount, code)` (bound routers:
   `BoundSpendRouter.executeWithCode(...)`). Normal and duress spends
   have the same shape and emit the same generic `Activity(timestamp)`
   event. The submitted code is compared against both stored codes on
   ciphertext with `FHE.eq`; the contract never learns which code was
   entered in plaintext.
3. **Normal code:** the v13 policy checks apply unchanged (per-tx cap,
   period cap, global cap, expiry, freeze state, balance). $40 passes.
4. **Duress code:** a forced amount settles only the remaining decoy
   budget. The budget is a **total** across all duress spends, not
   per transaction: forced $900 settles $40, a repeat forced $900
   settles $0, partial draws share the same $40. The spend then
   auto sealed-freezes the main policy (v13 encrypted reason/until
   handles, reason 14, no auto-unfreeze), so the next normal $10
   settles $0 until the owner unfreezes. An encrypted alert counter
   increments; only the guardian and the owner can decrypt it.
5. **Wrong code** (matches neither): settles exactly $0, no alert, no
   freeze. Once duress is configured, the legacy no-code spend paths
   also settle exactly $0 in the same shape.
6. The spender no longer receives a decrypt grant for `lastResult` /
   `lastTransferred` (owner only), so whoever controls the spender
   wallet cannot read the settled amount from the vault.

Fail-safe details: if the owner sets both codes equal, the duress
path wins. Re-configuring codes/budget preserves decoy spent and the
alert count; unfreezing never resets them. Duress respects policy
expiry; it deliberately ignores caps and freeze state because the
decoy pocket is bounded by its total encrypted budget while the main
funds are sealed-frozen by the duress spend itself. Wrong-code
guessing is rate-limited by the existing probe cooldown when enabled,
and every guess is a public transaction. Use two different
high-entropy codes; the live demo codes are public test values.

Honest limits: metadata-minimized, not anonymous. Token-transfer
events, calldata addresses, `msg.sender`, timing/block, gas payer and
gas remain public; a coercer watching the recipient balance on the
token contract can see what actually arrived there. BlindGuard's own
event, result handles and policy state reveal neither the code, the
limit, the decoy budget nor the alert count. FHE ACL grants cannot be
un-granted: a removed guardian keeps decrypting old alert snapshots,
never new handles.

## Deployment (option 1)

- Vault: `0xffa0ea96500e6b51ead2e5c7a5e3927aee100362`
- BoundSpendRouter: `0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9` (new router required: the router
  vault address is immutable, so the v13 router cannot point at the
  v14 vault)
- Factory: `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542` — the v13
  factory, unchanged. It creates v13 vaults. The v14 vault is
  deployed directly because a factory embedding the v14 vault
  measures 28,060 bytes, above the EIP-170 limit of 24,576 bytes
  (the v14 vault itself is 24,488 bytes deployed).
- Live smoke: normal $40 passed, duress forced $900 settled only $40
  decoy, guardian and owner decrypted alert counter 1, next normal
  $10 blocked at $0. Transactions and gas in
  `contracts/deployment-v14.json`.
- Sourcify: vault match 65125372, router match 65125388 (creation+runtime match, verified 2027-01-02)
- Tests: 224 contract + 96 frontend passing (run 2027-01-02)

v13 contracts and the v13 deployment are untouched.
