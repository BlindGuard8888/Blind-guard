# BlindGuard v11 player-path check (2026-12-29)

Verified without a signing wallet (no funded test-wallet key in the pack;
demo-accounts.json holds addresses only):
- Frontend build passes; built bundle contains v11 vault
  0xc6D85CF770e5b375195424330973A3DeD1e503A5 and factory
  0x7caa0de012b60c36b1469467f8658f32ded56bea; pure.ts default is now v11.
- Frontend tests 78/78 pass, including factory vault discovery
  (vaultsOfPage + owner/token verify), one-time spender/recipient warning,
  override warning against the v11 default.
- Live read-only BSC testnet (chain 97, block 151293141): vault code
  19,411 bytes, factory code 23,010 bytes, owner = multisig sample
  0x2cb12284d238B6AE3F29D91a7baa2c19eC83C1A9, token = cUSDCMock
  0xbD875FBC6048461f703691793049Da082CeF9e78, timelockDelay 3600,
  probeCooldown 3600.
- On-chain smoke already executed the full spend path on v11:
  legit $40 PASS moved $40, $900 BLOCKED moved $0, frozen $10 BLOCKED
  moved $0 (txs in contracts/deployment-v11.json).

Not verified / not claimed: Sourcify verification of the v11 contracts
(no v11 matchId/receipt in this pack; exact_match documented for
historical versions only) and v11 spend gas from receipts
(`contracts/deployment-v11.json` has tx hashes, no `gasUsed`;
measured spend gas is v4 ~1.12M / v6 ~1.26M / v9 ~1.5M).

Not verified: a fresh judge wallet clicking through the hosted demo
(connect -> Deploy my BlindGuard -> policy -> shield -> spend -> decrypt)
because the demo is not hosted yet and no funded signing key is available
in this pack. That click-through must be done with the user's wallet
after hosting, before submission.
