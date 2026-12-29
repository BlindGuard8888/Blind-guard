# BlindGuard v12 — Sourcify + BscScan testnet verification (checked 2026-12-29)

Chain: BNB Smart Chain Testnet (chainId 97). All checks below used public,
keyless routes only. No API key was used or stored.

## Contracts

| Role | Address | ContractName (BscScan/Etherscan) | Compiler | Sourcify |
|---|---|---|---|---|
| Vault | `0x107f59483Dd816CFa36797527704c74c22373F61` | BlindGuard | v0.8.27+commit.40a35a09, optimization 1 run | exact_match, matchId 64254559 |
| Factory | `0x11c5fabe3f31b3549d8a90a857c90986b712f096` | BlindGuardFactory | v0.8.27+commit.40a35a09, optimization 1 run | exact_match, matchId 64254624 |
| BoundSpendRouter | `0x229ed252d54412139d37bc2ecc106c94acbdf4e9` | BoundSpendRouter | v0.8.27+commit.40a35a09, optimization 1 run | exact_match, matchId 64254633 |
| OwnerMultisig | `0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c` | OwnerMultisig | v0.8.27+commit.40a35a09, optimization 1 run | exact_match, matchId 64254642 |

## Evidence

1. **Sourcify API v2** — `GET https://sourcify.dev/server/v2/contract/97/<address>`
   returned HTTP 200 for all four, each with
   `"creationMatch":"exact_match"`, `"runtimeMatch":"exact_match"`,
   `"match":"exact_match"` and the matchIds above
   (verifiedAt 2026-12-29T14:05:03Z / 14:05:35Z / 14:05:40Z / 14:05:48Z).

2. **BscScan verified source (via official Etherscan keyless MCP)** —
   `https://mcp-keyless.etherscan.io/mcp`, tool `get_contract_source`
   with `chainid: "97"` (the keyless route the Etherscan API V2 itself
   points to when no key is supplied). For all four addresses it returned
   `ok: true, status: "1", message: "OK"` with non-empty `SourceCode` and
   `ABI`, the ContractName/CompilerVersion in the table above, `Proxy: 0`.
   SourceCode lengths returned: vault 472834, factory 476517,
   router 476352, multisig 9573 characters. A non-empty verified
   SourceCode from the explorer backend is the BscScan "Contract Source
   Code Verified" state for chain 97; this confirms the earlier Sourcify
   external-verification submission did land on BscScan testnet.

3. **Routes that do not work keyless (recorded so nobody retries them):**
   - `https://api.etherscan.io/v2/api?chainid=97&module=contract&action=getsourcecode&address=...`
     without a key → `{"status":"0","message":"NOTOK","result":"Missing/Invalid API Key"}`.
   - `https://api-testnet.bscscan.com/api?...` (V1) → `NOTOK`,
     "You are using a deprecated V1 endpoint, switch to Etherscan API V2".
   - `https://testnet.bscscan.com/address/<address>#code` fetched
     programmatically → HTTP 403 Cloudflare "Just a moment..." challenge.
     A human opening the same link in a browser can still see the
     verified source tab; the programmatic fetch is what is blocked,
     not the verification.

## Conclusion

All four v12 contracts are **Sourcify exact_match and BscScan-testnet
verified**. No further verification step is needed from the user for v12.
Human-check links:
- https://testnet.bscscan.com/address/0x107f59483Dd816CFa36797527704c74c22373F61#code
- https://testnet.bscscan.com/address/0x11c5fabe3f31b3549d8a90a857c90986b712f096#code
- https://testnet.bscscan.com/address/0x229ed252d54412139d37bc2ecc106c94acbdf4e9#code
- https://testnet.bscscan.com/address/0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c#code

Note: `contracts/deployment-v12.json` has been synced to this confirmed
BscScan-verified status (final v12 merge, 2026-12-29).
