// BlindGuard live configuration — BNB Smart Chain testnet (chain 97).
// Token addresses verified onchain 2026-12-27 against the official Zama
// Season 6 resources: cUSDCMock is ERC-7984 (supportsInterface 0x4958f2a4),
// 6 decimals, underlying USDCMock, rate 1.
// Shared pure helpers live in ./pure (DOM/import.meta-free, unit-tested);
// v12 shipped defaults live here, with Vite env overrides layered on top.
import {
  BOUND_SPEND_ROUTER_ADDRESS,
  DEFAULT_FACTORY_ADDRESS,
  DEFAULT_RPC_URL,
  SHARED_VAULT_GUARDIAN,
  SHARED_VAULT_OWNER_MULTISIG,
  isLiveConfiguredFor,
  resolveFactoryAddress,
} from './pure';

export { BOUND_SPEND_ROUTER_ADDRESS, SHARED_VAULT_GUARDIAN, SHARED_VAULT_OWNER_MULTISIG };

export {
  CHAIN_ID,
  CUSDC_MOCK,
  USDC_MOCK,
  CONFIDENTIAL_TOKEN_REGISTRY,
  EXPLORER,
  USD,
} from './pure';

export const RPC_URL =
  import.meta.env.VITE_BSC_TESTNET_RPC_URL ?? DEFAULT_RPC_URL;

/**
 * Deployed BlindGuard v12 on BSC testnet, 2026-12-29
 * (contracts/deployment-v12.json).
 * VITE_BLINDGUARD_ADDRESS blank/unset = v12 default below. A non-blank
 * override is honoured only behind a red banner (live.ts) plus a pre-write
 * onchain token() === cUSDCMock check (pure.assertTokenMatches).
 * pure.ts DEFAULT_BLINDGUARD_ADDRESS is the same v12 vault; override
 * detection is relative to it.
 */
export const DEFAULT_BLINDGUARD_V12_ADDRESS =
  '0x107f59483Dd816CFa36797527704c74c22373F61';
const envAddress = (import.meta.env.VITE_BLINDGUARD_ADDRESS as string | undefined)?.trim();
export const BLINDGUARD_ADDRESS = envAddress ? envAddress : DEFAULT_BLINDGUARD_V12_ADDRESS;

export const isLiveConfigured = isLiveConfiguredFor(BLINDGUARD_ADDRESS);
export const isOverridden =
  BLINDGUARD_ADDRESS.toLowerCase() !== DEFAULT_BLINDGUARD_V12_ADDRESS.toLowerCase();
export const overrideWarning = isOverridden
  ? `⚠️ OVERRIDE: VITE_BLINDGUARD_ADDRESS points at ${BLINDGUARD_ADDRESS}, NOT the ` +
    `shipped BlindGuard v12 (${DEFAULT_BLINDGUARD_V12_ADDRESS}). Every write is ` +
    `blocked unless that contract's token() is the expected cUSDCMock. ` +
    `Unset the env var to use v12.`
  : null;

/**
 * BlindGuardFactory v12 for "Deploy my BlindGuard" (judge creates
 * their own vault). Default = v12 factory (pure.DEFAULT_FACTORY_ADDRESS);
 * blank env = feature
 * disabled with setup instructions in the UI; this frontend bundles no BlindGuard bytecode,
 * so there is no direct-deploy fallback. A malformed non-blank value is a
 * loud config error (factoryConfig.error), never silently ignored.
 */
export const factoryConfig = resolveFactoryAddress(
  (import.meta.env.VITE_FACTORY_ADDRESS as string | undefined) ?? DEFAULT_FACTORY_ADDRESS,
);
export const FACTORY_ADDRESS = factoryConfig.address;
export const isFactoryConfigured = factoryConfig.configured;
