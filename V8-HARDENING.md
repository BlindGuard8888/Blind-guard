# BlindGuard v8 hardening (2026-12-27)

Fixes for the v7 audit findings:

| Finding | v8 fix |
|---|---|
| Whitelist multicall/router pulls to cap | `setBoundPolicy(spender, initiator, recipient)` + `requestSpendBound(input, proof, initiator, recipient, deadline, nonce)`; bound spenders revert on legacy `requestSpend`; funds settle to recipient; nonce consumed pass-or-block. Sample `BoundSpendRouter` checks initiator/deadline/nonce. FHE proof: userAddress = router contract, contractAddress = vault. |
| Guardian unset / owner single key | `createVaultWithGuardian` / constructor guardian preset. Owner-multisig still operational guidance (documented, not enforced). |
| Re-policy resets spent | `updateCaps` changes caps preserving spent + periodStart. |
| acceptOwnership unbounded loop | Accept no longer iterates spenders; `refreshOwnershipHandles(start,count)` paginated batch by new owner. |
| Auditor balance scope | `grantAuditorScoped(..., includeBalance)`; frontend defaults false. Legacy `grantAuditor` = includeBalance true (explicit back-compat). Granted handles still cannot be un-granted (FHE ACL). |
| Guardian freeze-grief | Guardian may freeze only active, unexpired spenders. Owner keeps pre-emptive freeze. |
| Global cap optional | Factory vaults: `globalCapRequired=true`, `setPolicy` reverts `GlobalCapRequired` until `setGlobalCap`. Frontend sets $200 global cap before policy. |
| Cap/period sanity | Onchain min period 3600s; frontend `assertPolicySanity` (0<capTx<=capPeriod, period>=1h, max cap), `maxLossUsd`. |
| Withdraw silent partial | `lastWithdrawn()` owner-decryptable actual moved, clamped to requested. |
| Expiry boundary | Unified: `block.timestamp >= expiry` is expired (policy spend, auditor, guardian/spender role checks). |
| Factory registry | Indexed `VaultCreated(user,vault,token)`, `vaultsOfPage`/`allVaultsPage` pagination, frontend token whitelist (cUSDCMock only). |

Tests: contract 175 passing (168 v7 + 7 v8), frontend 75 passing (71 + 4 v8), frontend build pass.

Remaining honest limits: owner key is still full control (use multisig/hardware + separate guardian), freeze can be front-run in public mempool, auditor handles already granted decrypt forever, metadata + binary probing oracle remain, gas high (~1.45M/spend), only vault funds protected, no third-party audit, no real router partner yet.

## Live v8 (BSC testnet 97, deployed 2026-12-27)
- Vault: 0xaC1Ad6d28F0d519120ef6a46901bE3D5523131d8 (Sourcify exact_match 63885890)
- Factory: 0xabe1078d6bc4541223e7c44f6223f4b3497fece2 (exact_match 63886013)
- BoundSpendRouter: 0xa48dc38d53e9168c9ef3ff8478d3a04390f9e250 (match 63885903)
- Guardian preset: 0xe661ee7219873b886890aF68745496FcF7e6a16c
- Smoke: shield $1,000, global cap $200 first, bound policy cap $50/$120, legit bound spend $40 PASS settled to recipient, $900 drain BLOCKED $0. See contracts/deployment-v8.json.
- v7 vault 0x4ea1DF14D16164dDdD69Ec158e812125A4f36aBA is historical.

## Limits that cannot be fixed inside this contract (2026-12-27 sync)
- Owner key = full control (withdraw bypasses policy, raise/reset caps, unfreeze, grant auditor). Mitigation is operational: multisig/hardware owner + separate guardian freeze-only key (preset at creation in v8). No timelock in contract.
- Freeze can be front-run in the public mempool: a spender who sees a pending freeze can spend up to remaining cap first. Mitigation: small caps, private relay, guardian monitoring. Not solvable on-chain in this design.
- Auditor handles already granted decrypt forever (FHE ACL has no un-grant). Revoke/expiry only stops future handles. v8 scoped grant defaults includeBalance=false; rotate policy handles after revoke.
- Metadata is public (spender, expiry, period, freeze, auditor scope) and pass/fail is a binary probing oracle (~1.47M gas/probe on v8 testnet). Limits themselves stay encrypted at rest.
- Gas: bound spend ~1.50M, drain attempt ~1.47M (v8 smoke). Cost is dominated by FHE operations + ERC-7984 confidentialTransfer; optimizer already enabled (runs=200). No safe gas cut found without changing the deployed contract, so v8 was not redeployed for gas.
- Coverage re-measured on v8: BlindGuard.sol 94.36% line / 95.24% statement; all-files 83.02% / 84.94% (evidence/coverage.txt, verbatim run 2026-12-27).
- Fuzz: seeded fuzz + mutation-killer tests are inside the 175-test suite. The 18,600-op long fuzz campaign and 20/20 mutation campaign remain historical pre-v6 (no long-campaign script in this package; not rerun on v8).
- Only vault funds are protected; old approvals elsewhere still need revoking. No third-party audit, no real router partner yet, testnet only.
