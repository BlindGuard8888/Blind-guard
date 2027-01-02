# BlindGuard v13 — sealed freeze (2027-01-02, BSC testnet 97)

One clear difference: **freeze without telling anyone why, or when it ends.**

`freezeSealed(spender, reason, unlockTime)` stores an FHE-encrypted reason
code and an FHE-encrypted auto-unfreeze time. While frozen, spends settle
exactly $0 with the same generic `Activity(timestamp)` event as any other
block. Outsiders cannot read the reason, the unlock time, or the limit.
Only the owner can decrypt reason/unlock. After the encrypted unlock time
passes, spends pass again automatically. A plain manual `freeze()` overrides
the sealed schedule until the owner unfreezes.

Live v13 (BSC testnet 97):
- Vault `0xc669D7EC7B5b92a9C96021B861eDfba5cA8a7998`
- Factory `0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542`
- BoundSpendRouter `0x13bef0f28090c33b7b18b65b1fb8916955e089f6`
- Smoke: $40 passed, $900 blocked at $0, sealed freeze (reason 7, unlock +1h,
  both encrypted) blocked $10 at $0, owner decrypted reason/unlock,
  unfreeze restored a $10 pass. Txs in `contracts/deployment-v13.json`.
- Sourcify match: vault matchId 65113550, factory 65113651, router 65113679.
- Tests: 205 contract (202 v12 + 3 v13 sealed-freeze) + 96 frontend.

Size note: merged handle getters (`policyCapHandles`, `policyStateHandles`,
`globalHandles`) and factory `createVaultWithGuardian`-only keep the factory
under the EIP-170 limit (24,385 bytes). v12 contracts are untouched.
