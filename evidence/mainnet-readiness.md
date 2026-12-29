# Mainnet-readiness dry run — 2026-12-27 (NO deploy, NO keys, NO funds)

Question: if Zama goes live on BSC mainnet (chain 56), what exactly has to
change to run BlindGuard there? Checked by inspection + a scratch compile
only. Nothing was deployed, no mainnet RPC was queried, no key touched.

## Verdict

**Contract: ready as-is. Ecosystem: not live yet. Frontend: small, known
diff.** The blockers are external (Zama BSC mainnet + a production
ERC-7984 stablecoin wrapper + an SDK chain preset), not BlindGuard code.

## 1. Contract compiles and already routes chain 56

- `BlindGuard is ZamaMultiChainConfig` (`contracts/contracts/BlindGuard.sol:26`).
  The base constructor calls `ZamaConfig.getCoprocessorConfig()`, which
  routes on `block.chainid` at deploy time — chain selection is runtime,
  there is no per-chain compile flag and no source change for mainnet.
- Installed `@fhevm/solidity@0.14.9`
  (`contracts/node_modules/@fhevm/solidity/config/ZamaConfig.sol`) already
  contains a chain-56 branch (`_getBscConfig`, also via
  `getBscCoprocessorConfig`), with mainnet protocol id `1`:
  - ACL: `0xf54F39596A0CADd7b6f3611053e710CC334f5bc9`
  - Coprocessor: `0x2bD8708Aab9DE5D65f52E351893878e4D6a0db25`
  - KMSVerifier: `0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F`
  These are pre-provisioned addresses in the library. Whether code is live
  at them on BSC mainnet today was **not** checked (testnet-only scope) and
  must be re-verified against Zama's official address page at launch —
  library versions move.
- Fresh scratch compile 2026-12-27 (copy of `contracts/` in `/tmp`,
  `hardhat build`, solc 0.8.27, cancun, optimizer 200): **green**, creation
  bytecode 12,355 B, deployed 10,619 B — same size as the v4 testnet
  deployment (`0x2303…454c`, 10,619 B of code onchain). Same bytecode
  deploys to 56; only constructor args + network differ.
- Testnet deploy gas was 2,439,483 (`contracts/deployment-v4.json`), so
  mainnet deploy cost ≈ 2.44M gas × prevailing BSC gas price. (No price
  quoted here — check at deploy time.)

## 2. Constructor token swap — the one real unknown

`constructor(address token_)` requires `supportsInterface(0x4958f2a4)`
(ERC-7984) and stores the token as immutable. Mainnet deploy = same
contract, `token_` = the production ERC-7984 wrapper (cUSDT or cUSDC) on
BSC mainnet. **That address does not exist publicly yet:**

- Zama, 2026-12-15: protocol live on BSC **testnet**, "mainnet planned
  for Q1 2027"; Season 6 resources list only testnet registry /
  cUSDCMock / USDCMock addresses.
  - https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem
  - https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain
- No official BSC-mainnet cUSDT/cUSDC wrapper or registry address was
  found in the repo, in `node_modules`, or in Zama's public posts as of
  2026-12-27. Do not invent one; take it from the official confidential
  token registry on chain 56 once published, then re-run the same
  onchain checks used for testnet (interface id, decimals, underlying,
  wrap rate) before wiring it in.
- **Decimals check is mandatory:** BlindGuard amounts are `euint64` token
  base units and the frontend assumes 6 decimals (`USD = 1_000_000n`).
  BSC's native USDT/USDC are 18-decimal; if the wrapper does not
  normalize to ≤6–8 decimals via its rate, $1,000 = 10^21 base units
  overflows `euint64` (max ≈1.8×10^19) and caps/balances break. Testnet
  cUSDCMock is 6-decimal, rate 1 — mainnet wrapper must be confirmed to
  behave the same, or amounts scaled accordingly.

## 3. Frontend / SDK changes (exact list)

Installed `@zama-fhe/sdk@3.10.0` chain presets: `mainnet` (ETH 1),
`sepolia`, `hoodi`, `polygon` (137), `polygonAmoy`, `bscTestnet` (97),
`hardhat`, `anvil` — **no `bsc` (56) preset yet**, and no chain-56
registry/tokenlist in the bundle. A preset is an `FheChain` object
(id, gatewayChainId, relayerUrl, network, ACL/KMS/inputVerifier/
verifying-contract addresses, registryAddress, tokenListUrl,
keyVerification). Until Zama ships one, mainnet frontend needs either a
newer SDK or a hand-built `FheChain` from official addresses — do not
hand-roll it from guesses; gatewayChainId and the verifying contracts
are not derivable from the Solidity config alone. Relayer would move
from `https://relayer.testnet.zama.org` to the mainnet relayer
(`https://relayer.mainnet.zama.org` is what the ETH/Polygon presets use;
confirm BSC is served there at launch).

Code diff once the preset + token exist (all in `frontend/src/`):

| File | Change |
|---|---|
| `pure.ts` | `CHAIN_ID 97→56`, `DEFAULT_RPC_URL` → BSC mainnet RPC, `DEFAULT_BLINDGUARD_ADDRESS` → mainnet deployment, `CUSDC_MOCK/USDC_MOCK` → production wrapper/underlying (rename), `CONFIDENTIAL_TOKEN_REGISTRY` → chain-56 registry, `EXPLORER` → `https://bscscan.com`, `USD` if wrapper decimals differ; update the 97-specific test expectations in `test/pure.test.ts` |
| `config.ts` | env var names (`VITE_BSC_TESTNET_RPC_URL` → mainnet), comments |
| `live.ts` | import `bsc` preset instead of `bscTestnet`; viem chain name/native currency (BNB, not tBNB); wallet switch/add params follow `CHAIN_ID` automatically via `chainIdToHex`; remove/replace the testnet-only mint flow (no free mint on mainnet — shield from real USDT/USDC balance instead); all "BSC testnet" strings; hardcoded demo amounts ($50/$120/$40/$900/$100) become real-money amounts — make them user inputs first |
| `main.ts` / demo | unchanged logic; relabel if demo stays testnet-flavoured |
| `.env.example` | mainnet address/RPC (note: it currently still shows the older `0x6b98…3a7a` deployment, not v4 — fix regardless) |

The chain-id guard (`assertChainId`) and spender-mismatch guard carry
over unchanged — they take the expected chain as a parameter/default.

## 4. Tooling changes

- `contracts/hardhat.config.ts`: add a `bscMainnet` network (chainId 56,
  mainnet RPC, deployer account from env/hardware signer). Current config
  is deliberately testnet-only ("Never put a mainnet key here") — a
  mainnet key needs its own handling, never the testnet `.env.deploy`.
- `contracts/scripts/deploy-and-smoke.ts`: hard-asserts chain 97 and
  mints mock USDC; mainnet version drops the mint, asserts 56, uses the
  production wrapper, and smokes with a small real amount only with the
  owner's explicit go-ahead. The Hardhat FHEVM plugin helpers already
  don't support live BSC testnet encryption (per README), so the
  frontend/scripts SDK-transport smoke path remains the model.
- Verification: Sourcify exact-match on chain 56 (same flow as 97) +
  BscScan mainnet verification.

## 5. Exact mainnet deploy sequence (when the user decides; not done)

1. Confirm Zama BSC mainnet is officially live; get ACL/coprocessor/KMS/
   registry/wrapper addresses from Zama's official docs; diff them
   against the installed `@fhevm/solidity`/`@zama-fhe/sdk` versions and
   upgrade libs if they moved. Re-run full contract test suite on the
   final lib versions.
2. Onchain-check the wrapper: ERC-7984 interface id, decimals, rate,
   underlying token, registry listing. Confirm `euint64` headroom.
3. Independent audit / at minimum a fresh adversarial review of the exact
   deploy bytecode — real funds change the bar; testnet evidence is not
   an audit.
4. Add `bscMainnet` network + mainnet deploy script (chain-56 assert,
   no mock mint). Deploy from a hardware/multisig owner account —
   `owner` is immutable `msg.sender`, so the deployer choice is forever.
5. Verify on Sourcify (56) + BscScan; publish address.
6. Frontend: SDK preset (or official custom `FheChain`), config swap per
   §3, amounts as user inputs, build + unit tests green, small-amount
   live smoke (shield → policy → legit spend → blocked drain → decrypt
   → withdraw/unshield) before announcing.
7. Ops: monitoring for the generic `Activity(timestamp)` event plus calldata/`msg.sender` (v11 removed `SpendAttempted` and address-bearing logs), freeze runbook, auditor-grant
   policy (handles can't be un-granted), user docs on revoking old
   public approvals (BlindGuard does not cancel them).

## Blockers summary

| # | Blocker | Owner |
|---|---|---|
| 1 | Zama Protocol not live on BSC mainnet (planned Q1 2027 per Zama) | Zama |
| 2 | No published production ERC-7984 cUSDT/cUSDC wrapper + registry on chain 56; decimals/rate unconfirmed | Zama / issuer |
| 3 | `@zama-fhe/sdk@3.10.0` has no BSC-mainnet preset (gateway/relayer/verifying contracts unknown) | Zama SDK |
| 4 | Frontend real-money hardening: user-entered amounts, no mock mint, mainnet config | us (small, listed in §3) |
| 5 | Audit + owner-key custody decision (immutable owner) | user |
| — | BlindGuard contract code / compile / chain-56 routing | ✅ ready, no change |
