# BlindGuard v12 — hosted judge demo

- Live demo: https://clumsy-mood-ofqk9.ship.place/
- Hosted: 2026-12-29 (anonymous ship.page drop, no account, not tied to any
  Dragon project or to the cuongnguyen789 GitHub account)
- Expires: 2027-01-05T16:24:47Z unless claimed into a free ship.page
  account (keeps it 30 days) or redeployed. The claim token is stored
  privately at `.v12/ship-demo-claim.json` (mode 0600, gitignored) and
  must never be published.
- Before the 2027-01-15 submission deadline this demo must be claimed,
  redeployed, or moved to a permanent host under the new separate
  BlindGuard account. Do not submit the expiring link as-is.

## Judge mode (no wallet)

The first panel is JUDGE MODE: one click, no wallet, no coins, no
signature. It replays the real v12 lifecycle (create vault, legit $40,
$900 drain blocked at $0, panic freeze, auditor grant, timelock) and
re-verifies every receipt live in the browser against BSC testnet
(chain 97) public RPC, with BscScan links per step. It sends no new
transactions. Owner / attacker / auditor perspective buttons show who
can decrypt what; 0 policy numbers are publicly decrypted.

Verified at hosting time: index and JS bundle return HTTP 200 with the
judge panel present, no Dragon/cuongnguyen789 references, RPC CORS
allows the demo origin, and all 6 replayed receipts return status 0x1
(legit $40 and blocked $900 both carry 74 logs).

## Redeploy

```bash
cd frontend && npm test && npm run build
cd dist && zip -qr /tmp/blindguard-v12-demo.zip .
curl -X POST https://ship.page/deploy \
  -H 'Content-Type: application/zip' \
  --data-binary @/tmp/blindguard-v12-demo.zip
```
