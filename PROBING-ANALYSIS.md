# Probing analysis — can an attacker learn the encrypted caps?

The caps are encrypted at rest — attackers cannot read them from chain state. Honest answer on probing: **partially, over time — and it does not help them extract
more than the caps already allow.** We do not claim thresholds are
unlearnable in principle; we claim probing is bounded, public and cooldown-rate-limited, with gas quantified by version (measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; historical v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed). (Competitor entries have measured binary-search cap
extraction against similar designs; this analysis states our exact bound.)

## What a compromised spender observes

Each accepted `requestSpend` reveals binary pass/block to the spender (funds move or they don't). Since v11 (kept in current v12) the **BlindGuard `Activity(timestamp)` event only** is identical for pass, cap-block, frozen, frozen-all and expired spends (all settle exactly zero on block, including at the expiry second) — token-contract logs, gas and the full receipt are not claimed identical. Only no-policy/revoked (`NoPolicy`), probe-cooldown and bound-mismatch calls still revert. Caps, spent, balance, and which encrypted check failed are not revealed by that event; calldata, `msg.sender`, timing, plaintext storage slots and ERC-7984 token `from`/`to` events still reveal relationships.

## Binary search bound

- Learning the per-tx cap to $1 precision over a $0–$10,000 range needs
  ~14 pass/block answers. Every **pass** is a real spend that counts
  against the encrypted period cap; every **block** moves zero but is a
  public, timestamped attempt the owner can see in the activity feed and
  answer with panic freeze / revoke.
- Crucially, extraction is hard-bounded by the **period cap** regardless
  of knowledge: a spender who knows both caps exactly can take at most
  `capPeriod` per spender per policy-period — the same bound as a spender who knows
  nothing and simply spends `capPerTx` repeatedly until blocked. Period behaviour: with `setPolicyWithPeriod` (`periodDuration` ≥ 3600s) `spent` auto-resets lazily on the next spend once the period has elapsed, re-anchoring the window to that spend; legacy `setPolicy` (`periodDuration = 0`) has no auto-reset, so `spent` then resets only on re-policy (re-policy never unfreezes). A spend at `block.timestamp == expiry` is already expired and settles exactly zero. Probing
  buys precision, not volume. Cost quantified by version: measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; historical v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed; at the historical v4 figure ~14 binary-search probes ≈ 15.7M gas plus any successful spends counting against the period cap.
- Contrast with a public allowance: the limit is readable for free, in
  advance, with zero attempts and zero owner-visible signals, and a
  standing *unlimited* approval (the ButterSwap case) has no bound at all.
- Spent is cumulative and encrypted; the spender knows its own receipts,
  so spent is not secret *from the spender* — caps and vault balance are.

## Residual risks + production mitigations

1. Patient binary search across many policy-periods (periods auto-reset lazily when `periodDuration` ≥ 3600s is set, otherwise each new period requires owner re-policy; a new policy is required after expiry) can pin the per-tx cap.
   Mitigation: rate-limit attempts, alert owner on blocks, rotate policy
   (re-policy creates fresh handles/caps and resets spent) — rate-limit/alert are future work, stated in
   SECURITY-REVIEW.md.
2. Block attempts cost real gas (measured by version above; current v12 blocked spend 1,784,605 gas) and start the probe cooldown; an attacker willing to pay and wait can still spam blocks.
   Mitigation: attempt counter + auto-freeze after N blocks — future work.
3. Auditor handles already granted cannot be un-granted (FHE ACL) and remain decryptable forever;
   revocation/expiry/re-scoping stop future handles only. Auditor caps/spent are scoped, but balance is vault-wide, so balance deltas can reveal aggregate other-spender/withdrawal activity. Mitigation: short auditor
   expiries, rotate handles via re-policy before relying on an ex-auditor/re-scope role change.

## Bottom line for judges

BlindGuard's guarantee is not "caps are unlearnable forever". It is:
**no free, silent, advance read of the threshold; every probe is public, cooldown-rate-limited and costs real gas (measured by version above; current v12 blocked spend 1,784,605 gas), every successful probe spends against a hard encrypted per-spender policy-period bound, and
the owner can freeze/revoke in one transaction, effective after inclusion.** That is the exact failure
mode of public/unlimited approvals, closed.

## Phase-5 measurement: gas/log distinguishability

Historical measurement: pass vs encrypted-check block on the pre-v11 contract emitted the identical BlindGuard `SpendAttempted` event (same topic/shape for that event, verified in test A12); since v11 (kept in v12) that event is replaced by the single generic `Activity(timestamp)` for every action, including frozen/expired zero-settles — scoped claim only; token logs/full receipt not claimed identical. Live-chain gas (v4 receipts,
`contracts/deployment-v4.json`): $40 pull 1,124,732 gas (historical v4); blocked
$900 drain 1,124,756 gas — a 24-gas (0.002%) difference, not a usable
public pass/block classifier. A spender's first-ever receipt costs ~34k
extra cold-storage gas regardless of amount. Local mock-host pricing
shows a larger (~9%) delta; live receipts govern the claim.

## Metadata leakage (outside the encrypted values)

BlindGuard does not hide metadata: shield/unshield amounts are plaintext at the wrapper boundary; encrypted handles can be tracked across transactions; full receipts and all logs (including token-contract logs) are public; relayer/KMS/RPC operators see an access graph of encrypt/decrypt activity; decrypt-intent transactions are visible onchain; and downstream unshielding can link a spender's confidential receipts to plaintext amounts and timing. Auditor balance disclosure is vault-wide, so its deltas can reveal aggregate activity beyond the auditor's scoped spender. In v11, v11 only minimises BlindGuard's own event metadata (one generic `Activity(timestamp)` event, no address-bearing BlindGuard logs, no plaintext relationship getters); relationships still leak through calldata addresses (including plaintext expiry/periodDuration in policy calldata), `msg.sender`, timing/block, gas payer, readable plaintext storage slots (auditor expiry/scope/includeBalance, bound initiator/recipient/nonce, active flags, lastSpendAt) and ERC-7984 token-transfer `from`/`to` events — metadata-minimised, not anonymous, not erased. Claims in this file cover cap/spent/balance values and the BlindGuard `Activity(timestamp)` event only.

## Phase-9 economics correction (honest dollar cost)

Probe cost in gas, measured by version: measured spend gas by version: v4 1,124,732–1,124,756 (~1.12M), v6 1,264,998 (~1.26M), v9 bound spend 1,467,728–1,519,028 (~1.5M), v12 bound spend 1,784,605 (blocked) / 1,861,306 (pass) from smoke receipts; historical v11 spend gas was not measured in this pack (`contracts/deployment-v11.json` records tx hashes, no receipt `gasUsed`), so no v11 gas figure is claimed.
In dollars on BSC that is **cheap**: at 0.1 gwei, the historical v6
1,264,998-gas probe (`contracts/deployment-v6.json`) costs
~0.0001265 BNB ≈ **~$0.1/probe** at typical BNB prices. Fourteen
binary-search probes at that historical figure are ~$1.40 — probe cost
is **not** the defence, and this file no longer implies otherwise.

What actually bounds probing:
1. **Probes are public.** Every attempt is a timestamped onchain tx
   from the whitelisted spender; the owner sees them in the activity
   feed and can freeze/revoke.
2. **A passing probe consumes budget.** Passes are real spends counted
   against the encrypted period cap; binary search that passes spends
   the very headroom it is measuring.
3. **Hard period cap.** Worst-case extraction per spender per
   policy-period is `capPeriod`, whether or not caps were learned.
   The oracle a spender can query is exactly
   `min(capPerTx, remaining period headroom, vault balance)` — it
   cannot distinguish which term binds.
4. **Freeze is far cheaper than a probe** (~40k gas on v6 vs 1,264,998 measured v6 spend gas; current v12 blocked spend 1,784,605 gas), so
   the owner's reaction is far cheaper than the attacker's search —
   provided the panic tx is not front-run (use a private mempool;
   a spender can batch-drain remaining headroom ahead of a public
   freeze tx, see SECURITY-REVIEW.md phase 9).
5. **Re-policy rotation must change the value.** Re-policying to the
   same cap value creates fresh handles but leaves a learned cap
   exactly valid. If probing is suspected: freeze first, then
   re-policy to a *different* cap, then explicitly unfreeze
   (re-policy no longer auto-unfreezes, phase 9).
