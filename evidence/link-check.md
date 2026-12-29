# Docs link check — 2026-12-27 09:17 ICT (02:17 UTC) (historical check of the v4-era URL set; not a check of current v11 links, placeholders, or Sourcify status — v11 Sourcify is not claimed in this pack)

Scope: every `http(s)://` URL in `README.md`, `slides.md`,
`project-description.md`, `EVIDENCE.md`, `x-thread.md`, `pitch-script.md`
(45 occurrences, 32 unique). Method: `curl -I` (HEAD, follow redirects,
20s timeout); on 000/403/405/501 fell back to GET with `Range: 0-1023`
and a browser User-Agent.

## Summary

- **200 OK: 5/32** — 4 shields.io badges + Sourcify API (body confirms
  `creationMatch`/`runtimeMatch`: `match`, verifiedAt 2026-12-27T01:52:59Z).
- **BscScan testnet: 27/32 bot-blocked for curl** (403 Cloudflare or empty
  reply, HEAD and GET alike). **None are dead**: all 25 linked tx hashes
  exist on BSC testnet with receipt status `0x1` and both linked addresses
  have contract code (v4: 10,619 bytes; `0x6b98…3a7a`: 6,919 bytes),
  verified 2026-12-27 via `eth_getTransactionReceipt`/`eth_getCode` batch
  against `https://bsc-testnet-rpc.publicnode.com`. A human browser opens
  these pages normally; only automated curl is refused.
- **Dead links (404/410/DNS): 0.** Nothing for the parent to fix in the
  URL set itself.

## Placeholders (excluded from HTTP check, still to fill before submitting)

| Placeholder | Files |
|---|---|
| `[DEMO_URL]` | slides.md, project-description.md, x-thread.md |
| `[GITHUB_URL]` | slides.md, project-description.md, x-thread.md |
| `[VIDEO_URL]` | slides.md (project-description/x-thread have no video slot yet) |

`pitch-script.md` and `EVIDENCE.md` contain no placeholders. (Historical record as of the check time; on 2026-12-27 the remaining placeholders in slides/project-description/x-thread/proof-sheet were relabelled [CẦN NGƯỜI DÙNG CUNG CẤP: ...] and Butter source links were added — those new links were not part of this check.) Note the
README badge still says "tests-126 passing" — frontend tests added in
phase 7B are on top of that count; parent may want to update the badge
text (badge URL itself returns 200 either way).

## Full table

| URL | HTTP status | Source file(s) | Verdict |
|---|---|---|---|
| https://img.shields.io/badge/BSC%20testnet-live-yellow | 200 (HEAD) | README.md | OK |
| https://img.shields.io/badge/BlindGuard.sol-100%25%20line%2Fstatement-brightgreen | 200 (HEAD) | README.md | OK |
| https://img.shields.io/badge/Sourcify-exact__match-blue | 200 (HEAD) | README.md | OK |
| https://img.shields.io/badge/tests-126%20passing-brightgreen | 200 (HEAD) | README.md | OK |
| https://sourcify.dev/server/v2/contract/97/0x2303290061ea14ccec8094eab7cc79726895445c | 200 (HEAD) | EVIDENCE.md, README.md | OK |
| https://testnet.bscscan.com/address/0x2303290061ea14ccec8094eab7cc79726895445c | 000 (HEAD->GET-range) | EVIDENCE.md, README.md, project-description.md, slides.md, x-thread.md | bot-blocked (not dead): address has 10619 bytes code onchain |
| https://testnet.bscscan.com/address/0x6b98a14f4bdaac65d30ac51a6188ca0891373a7a | 000 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): address has 6919 bytes code onchain |
| https://testnet.bscscan.com/tx/0x072d94a23e8928ae01ac677cbe52ead07003ac6e390a773e90042e20a60b7b78 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x195dc42b4a420f2ebb786de917f7dfa19034a275d5fba733ee4cc7e6c61aaf16 | 000 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x32ec3f98e74771e944bc1549dc5a107770b138402a4a29f98e523b24f45f97c1 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x3326df81348e9abd6be4f2baaab4ae4a18f5724a193f5a5046f42488016b7c4f | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x3366e7522908e536f35d31404dbac88ae9b85dea5a31205cea063c8ca8118a03 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x57fb56471792036f5fe3d6c273e0ec1f53f1b6aa809f05c3edd1a354da148213 | 403 (HEAD->GET-range) | EVIDENCE.md, README.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x5cbfa994e233d080e452bd558138ca876b00b0086ef758de3093e1bf0d259221 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x638885e14c9bee66237b4dd2e88c01fecb74dd15a0da2e2216d3789ebb237205 | 000 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x6f806e7e95cc8aa840542f5472c5949cc4f4d06e1d9f76a74826ac5e85aa4597 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x76db8e0e9fd2af400335accfd0388e7ca65f078436feca0565245736211fb3d9 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x81a8370567490d6b815fdfd125d8e1e5c7e2f0bb34d23fcb629f1337bf90d4dd | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x84f83fc71cec044e96798a77cff17ed793b0e714d7f8190c1db3a6b0022f5bec | 403 (HEAD->GET-range) | EVIDENCE.md, README.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0x93d3699b330a370ed99c5e1d0c4fd0cd13ac4350dff3d22028f8159479551100 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xabfad1b5673eb1c06713646e1256eb68317a5b6bf014cde242e01a17685af097 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xb0b9ce85d99a450004a1309728be981013285b331c980277a0572fdbcabc1999 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xb18dc0214e949d74862f5fb2fc14938b9a5a7f81cba97e5975b72401fcf14587 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xb6d1a309ee4f158ff7ad3b17bf0defe3d623f79a8822604d8d9b0cabedcdd7a5 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xb84ccefc075b5d19ba39fc450ddf7d616519d3627573b05866c04f31e2075d8c | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xb93ab79031aa91fe2e392fff67cd7f6bde3294267ec05b195a8182b7d7e2014d | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xc6f9ab112c3afb3998ced470933af2c79d14bce69025884b6ca077a9b7b837ec | 000 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xcc3b2d5e29c7fcba48c0d210bebf53f900294073ad1a4460292567a9c7a47582 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xd4b489c47a6646cfdf81cdec205ea8eb4d27979eb181d07774082e7598eae86f | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xd7e662de47dc6a28807d1fd124f3e2398fbd4cd56d888eddd93e4baa172d3b9c | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xf00acac78a00d311e859a9ad8d21f85250ce4ff9f1c252fe40bf014f5f2ef4b9 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
| https://testnet.bscscan.com/tx/0xff54a2faeaa01a29e38ae92002c7caea328d6a9db27fa5ed14dd161823282404 | 403 (HEAD->GET-range) | EVIDENCE.md | bot-blocked (not dead): tx onchain, receipt status 0x1 |
