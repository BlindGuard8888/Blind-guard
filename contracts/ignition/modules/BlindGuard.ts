import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

// Live ERC-7984 confidential token on BNB Smart Chain testnet (chain 97),
// verified onchain: cUSDCMock, supportsInterface(0x4958f2a4) == true.
const CUSDC_MOCK_BSC_TESTNET = '0xbD875FBC6048461f703691793049Da082CeF9e78';

export default buildModule('BlindGuardModule', (m) => {
  const token = m.getParameter('token', CUSDC_MOCK_BSC_TESTNET);
  const blindGuard = m.contract('BlindGuard', [token, '0x0000000000000000000000000000000000000000']);
  return { blindGuard };
});
