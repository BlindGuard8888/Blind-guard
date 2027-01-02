import fhevmPlugin from '@fhevm/hardhat-plugin-v3';
import hardhatToolboxViemPlugin from '@nomicfoundation/hardhat-toolbox-viem';
import { configVariable, defineConfig } from 'hardhat/config';

// Testnet-only keys come from the environment (contracts/.env.deploy,
// gitignored). Never put a mainnet key here.
const testnetAccounts = [
  process.env.DEPLOYER_PRIVATE_KEY,
  process.env.ALICE_PRIVATE_KEY, // demo router/spender for the smoke flow
].filter((k): k is string => Boolean(k));

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin, fhevmPlugin],
  solidity: {
    profiles: {
      default: {
        version: '0.8.27',
        settings: {
          // FHEVM requires at least the cancun EVM version.
          evmVersion: 'cancun',
          optimizer: { enabled: true, runs: 1 }, viaIR: true, metadata: { bytecodeHash: 'none' },
        },
      },
      production: {
        version: '0.8.27',
        settings: {
          evmVersion: 'cancun',
          optimizer: { enabled: true, runs: 1 }, viaIR: true, metadata: { bytecodeHash: 'none' },
        },
      },
    },
  },
  networks: {
    // Tests use network.create() = the `default` simulated network.
    default: {
      type: 'edr-simulated',
      chainType: 'l1',
      allowUnlimitedContractSize: true, // see hardhatMainnet note below
    },
    hardhatMainnet: {
      type: 'edr-simulated',
      chainType: 'l1',
      // v14 option 1: the vault itself is under the EIP-170 limit
      // (24,488 bytes) and is deployed directly; a factory embedding
      // it would measure 28,060 bytes and is NOT deployed (the v13
      // factory stays live). Local simulation only, so the legacy
      // factory/mock logic tests can still run against v14 code.
      allowUnlimitedContractSize: true,
    },
    localhost: {
      type: 'http',
      chainType: 'l1',
      chainId: 31337,
      url: 'http://127.0.0.1:8545',
    },
    bscTestnet: {
      type: 'http',
      chainType: 'l1',
      chainId: 97,
      url: process.env.BSC_TESTNET_RPC_URL ?? 'https://bsc-testnet-rpc.publicnode.com',
      accounts: testnetAccounts,
    },
  },
  verify: {
    etherscan: {
      // BscScan testnet verification; key supplied by the user via env only.
      apiKey: process.env.BSCSCAN_API_KEY ?? '',
    },
  },
});
