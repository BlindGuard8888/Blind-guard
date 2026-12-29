# BlindGuard gas benchmarks (phase 7A, historical v4)

> Version scope: this file measures historical v4 (onchain) + local mock.
> Measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M),
> v6 1,264,998 (~1.26M, `contracts/deployment-v6.json`),
> v9 bound spend 1,467,728–1,519,028 (~1.5M, `V9-HARDENING.md`).
> **v11 spend gas is not measured in this pack**
> (`contracts/deployment-v11.json` records tx hashes, no receipt
> `gasUsed`), so no v11 gas figure is claimed anywhere.

Generated 2026-12-27T02:47:48.009Z by `cd contracts && npx hardhat run scripts/gas-benchmark.ts`
(local Hardhat/FHEVM mock, chainId 31337; script refuses BSC testnet).
Raw data: `evidence/gas-benchmarks.json`. V4 contract `0x2303290061ea14ccec8094eab7cc79726895445c`
on BSC testnet (chain 97); onchain figures are receipt `gasUsed` from
`contracts/deployment-v4.json`.

Scenario: shield $1,000 into the vault; policy cap $50/tx, $120/period, 7 days;
warm-up pass $10 (excluded from medians); 3× (pass $10, blocked $900 drain);
freeze; unfreeze; grantAuditor (7d, scoped to router); revokeAuditor;
withdraw $100; grantBalanceView ×2; re-policy; revoke. Pass/blocked outcomes
were verified by decrypting `lastTransferred` after every spend
(pass = $10 moved, blocked = exactly 0).

| Operation | Local samples (gasUsed) | Local median | V4 onchain gasUsed |
|---|---|---:|---:|
| setPolicy | 1,263,281 / 1,076,580 | 1,169,931 | 853,047 |
| requestSpend (pass) | 2,182,107 / 2,182,095 / 2,182,095 | 2,182,095 | 1,124,732 / 1,124,756 / 1,124,756 |
| requestSpend (blocked, $900 drain) | 1,983,086 / 1,983,122 / 1,983,134 | 1,983,122 | 1,124,756 |
| freeze | 28,052 | 28,052 | 28,052 |
| unfreeze | 28,013 | 28,013 | 28,013 |
| revoke (policy) | 28,051 | 28,051 | — (not in v4 smoke) |
| grantAuditor | 295,578 | 295,578 | 300,862 |
| revokeAuditor | 31,875 | 31,875 | 31,884 |
| withdraw | 960,652 | 960,652 | — (not in v4 smoke) |
| grantBalanceView | 59,133 / 59,133 | 59,133 | — (not in v4 smoke) |

Notes on samples: setPolicy samples are first-policy (cold) then re-policy
(warm); grantBalanceView samples are after setPolicy then after withdraw.
V4 requestSpend (pass) samples are legitSpend40 / spendAfterUnfreeze10 /
spendAfterAuditorRevoke10. revoke, withdraw and grantBalanceView were not
exercised in the v4 smoke flow, so they have no v4 receipt. For reference,
grantBalanceView on the older v3 contract cost 84,130 gas
(tx `0xb18dc0214e949d74862f5fb2fc14938b9a5a7f81cba97e5975b72401fcf14587`) — not a v4 measurement.
V4 deploy cost 2,439,483 gas; wrapping $1,000 into the
vault cost 376,949 gas.

## Pass vs blocked indistinguishability (gas channel)

- Local mock: pass median 2,182,095, blocked median 1,983,122,
  delta (blocked − pass) -198,973 gas (-9.1184% of pass).
- V4 onchain: first pass 1,124,732, warm passes 1,124,756 / 1,124,756,
  blocked 1,124,756 — delta vs first pass 24 gas
  (0.0021%), delta vs warm pass 0 gas.
  A blocked drain is gas-indistinguishable from a passing spend onchain;
  an observer watching gas alone cannot classify pass vs blocked.
  The local mock's ~9% delta is a mock-host pricing artifact (it does not
  reproduce onchain, where the delta is 0–24 gas); do not cite the local
  delta as a live leak, and do not cite it as live indistinguishability
  either — the v4 receipts are the evidence for the live claim.

## Local mock vs real FHE coprocessor (honest caveat)

Local figures come from the FHEVM mock host plus MockERC7984. Their FHE-op
and ACL pricing differs from the real Zama coprocessor and the real ERC-7984
cUSDCMock on BSC testnet, so absolute local gas does **not** predict live
gas (compare the columns: the mock overprices requestSpend/setPolicy vs
live, underprices grantBalanceView vs the v3 receipt, and matches exactly
on the non-FHE freeze/unfreeze paths). Local numbers are useful for
relative ordering between operations; the v4 onchain column is the
live-cost ground truth.
