import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeAbiParameters,
  getAddress,
  http,
  keccak256,
  type Address,
  type Hex,
} from 'viem';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { web } from '@zama-fhe/sdk/web';

import { blindGuardAbi, blindGuardFactoryAbi, erc20Abi, wrapperAbi } from './abi';
import {
  BLINDGUARD_ADDRESS,
  FACTORY_ADDRESS,
  factoryConfig,
  isFactoryConfigured,
  CHAIN_ID,
  CUSDC_MOCK,
  EXPLORER,
  RPC_URL,
  USDC_MOCK,
  isLiveConfigured,
  overrideWarning,
} from './config';
import {
  FACTORY_NOT_CONFIGURED_HELP,
  MY_VAULT_STORAGE_KEY,
  assertChainId,
  assertSpenderMatchesAccount,
  assertTokenMatches,
  assertPolicySanity,
  assertTokenWhitelisted,
  chainIdToHex,
  confirmFreezeMessage,
  confirmGrantAuditorMessage,
  confirmRevokeMessage,
  confirmCreateVaultMessage,
  confirmSetPolicyMessage,
  dollarsToBase,
  formatUsd,
  parseAddress,
  parseMyVault,
  pickLatestVault,
  POLICY_PERIOD_SECONDS,
  assertOwnVaultForAction,
  assertReceiptSuccess,
  buildSensitiveAction,
  confirmSensitiveActionMessage,
  parseSensitiveAction,
  sensitiveActionLabel,
  serializeSensitiveAction,
  SENSITIVE_QUEUE_STORAGE_KEY,
  type SensitiveActionParams,
  extractTxHashes,
  storedVaultProblem,
  selectActiveVault,
  serializeMyVault,
  sourcifyUrl,
  validateChecksummedAddress,
  type MyVaultRecord,
} from './pure';

/**
 * Live mode: real Zama SDK integration on BNB Smart Chain testnet.
 * - Shield/unshield + confidential balance via WrappedToken (ERC-7984).
 * - Encrypted policy/spend inputs via sdk.encrypt bound to BlindGuard.
 * - Owner-only decryption via sdk.decryption.decryptValues (permit flow).
 * Demo mode (main.ts) is a labelled local simulation; nothing here runs
 * until a deployed BlindGuard address is configured and a wallet connects.
 */

const chain = defineChain({
  id: CHAIN_ID,
  name: 'BNB Smart Chain Testnet',
  nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: 'BscScan Testnet', url: EXPLORER } },
});

const $ = (id: string) => document.getElementById(id)!;

/**
 * Active vault every live action targets: the judge's own factory-created
 * vault when one is stored (localStorage), else the shared inspect-only vault.
 * Mutable on purpose — "Deploy my BlindGuard" / "Use shared inspect-only vault"
 * switch it, and all handlers below read the current value. It stays on
 * the personal vault when reconnecting as spender (Step 6). The shared
 * vault is multisig-owned + timelocked: inspect-only (see pure.ts).
 */
function loadMyVault(): MyVaultRecord | null {
  try {
    return parseMyVault(window.localStorage.getItem(MY_VAULT_STORAGE_KEY), CHAIN_ID);
  } catch {
    return null; // storage unavailable (privacy mode): shared vault only
  }
}
let myVault: MyVaultRecord | null = loadMyVault();
/** A localStorage record is UNTRUSTED until re-verified onchain (code,
 *  token, owner, factory listing). Until then owner actions stay blocked
 *  by treating the vault as not-yet-mine for writes. */
let myVaultVerified = false;
/** Session choice; switching to shared keeps the stored record. */
let preferMine = true;
let guard = selectActiveVault(myVault, BLINDGUARD_ADDRESS, preferMine).address as Address;

let account: Address | undefined;
let sdk: ZamaSDK | undefined;
let walletClient: ReturnType<typeof createWalletClient> | undefined;
const publicClient = createPublicClient({ chain, transport: http(RPC_URL) });

function errText(e: any): string {
  const parts: string[] = [];
  let cur = e;
  for (let i = 0; cur && i < 4; i++) {
    const m = cur.shortMessage ?? cur.message ?? String(cur);
    if (m && !parts.includes(m)) parts.push(m);
    cur = cur.cause;
  }
  return parts.join(' — cause: ');
}
function out(msg: string) {
  $('liveOut').textContent = msg;
}
function logLive(msg: string) {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()}  ${msg}`;
  $('liveLog').prepend(li);
}
const fmt = formatUsd;
/**
 * EIP-55 checksum validation for typed addresses (viem getAddress, same
 * semantics as ethers getAddress): mixed-case input with a bad checksum is
 * rejected outright; the returned checksummed form is echoed in confirm
 * dialogs so a clipboard-swapped address is visible before signing.
 */
function checksummedAddr(inputId: string, label: string): Address {
  const raw = ($(inputId) as HTMLInputElement).value;
  parseAddress(raw, label); // shape + user-facing empty/invalid message
  let checksummed: string;
  try {
    checksummed = getAddress(raw.trim());
  } catch {
    throw new Error(
      `Invalid EIP-55 checksum for the ${label} address — it may have been ` +
        `corrupted or swapped in the clipboard. Re-copy it from a trusted source.`,
    );
  }
  return validateChecksummedAddress(raw, checksummed, label) as Address;
}
function spenderAddr(): Address {
  return checksummedAddr('spenderInput', 'router/spender');
}
/** Confirm dialog echoing full address + terms + consequence. */
function confirmOrAbort(message: string, what: string): void {
  if (!window.confirm(message)) {
    throw new Error(`${what} cancelled at confirmation — no transaction sent.`);
  }
}
/**
 * Pre-write guard (every write, no caching): the configured guard contract
 * must report token() === expected cUSDCMock onchain. Catches an env
 * override / lookalike contract before anything is signed.
 */
async function assertGuardToken(): Promise<void> {
  const token = await publicClient.readContract({
    address: guard, abi: blindGuardAbi, functionName: 'token',
  });
  assertTokenMatches(token as string, CUSDC_MOCK);
}
/** In-flight guard: disable every live button while a handler runs. */
let inFlight = false;
function on(id: string, handler: () => Promise<void>): void {
  $(id).onclick = async () => {
    if (inFlight) return;
    inFlight = true;
    const buttons = document.querySelectorAll<HTMLButtonElement>('button');
    buttons.forEach((b) => { b.disabled = true; });
    try {
      await handler();
    } finally {
      inFlight = false;
      buttons.forEach((b) => { b.disabled = false; });
      applyFactoryButtonState(); // deploy stays disabled while unconfigured
    }
  };
}
function needLive() {
  if (!isLiveConfigured) throw new Error('BlindGuard not deployed yet — live mode disabled (demo mode above).');
  if (!account || !sdk || !walletClient) throw new Error('Connect a wallet on BSC testnet first.');
}
function activeSource() {
  return selectActiveVault(myVault, BLINDGUARD_ADDRESS, preferMine).source;
}
async function writeGuard(functionName: string, args: unknown[]) {
  needLive();
  assertOwnVaultForAction(activeSource(), functionName);
  if (activeSource() === 'mine' && !myVaultVerified) {
    throw new Error(
      'Stored vault not yet re-verified onchain (code/token/owner/factory). ' +
      'Wait for verification or re-create your vault in Step 2. No transaction sent.');
  }
  await assertGuardToken();
  const hash = await walletClient!.writeContract({
    address: guard,
    abi: blindGuardAbi as any,
    functionName: functionName as any,
    args: args as any,
    account: account!,
    chain,
  });
  logLive(`${functionName} tx ${hash} — waiting for receipt…`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  assertReceiptSuccess(receipt, functionName, hash);
  logLive(`${functionName} confirmed successful (${hash})`);
  return hash;
}
/** actionHash = keccak256(abi.encode(kind, a, b, c, expiry, flag)) —
 *  exactly as BlindGuard.executeQueuedSensitiveAction recomputes it. */
function sensitiveActionHash(params: SensitiveActionParams): Hex {
  return keccak256(encodeAbiParameters(
    [{ type: 'uint8' }, { type: 'address' }, { type: 'address' },
     { type: 'address' }, { type: 'uint256' }, { type: 'bool' }],
    [params.kind, params.a as Address, params.b as Address,
     params.c as Address, params.expiry, params.flag],
  ));
}
async function readTimelockDelay(): Promise<bigint> {
  return publicClient.readContract({
    address: guard, abi: blindGuardAbi, functionName: 'timelockDelay',
  }) as Promise<bigint>;
}
/** Queue a sensitive action hash and remember exact params for execute.
 *  Nothing takes effect until executeQueuedSensitiveAction after the ETA. */
async function queueSensitive(params: SensitiveActionParams, phase: 'queue' | 'cancel') {
  const delay = await readTimelockDelay();
  confirmOrAbort(
    confirmSensitiveActionMessage(params, phase, delay),
    `${phase === 'queue' ? 'Queue' : 'Cancel (restart delay)'} ${sensitiveActionLabel(params.kind)}`);
  const hash = sensitiveActionHash(params);
  await writeGuard('queueSensitiveAction', [hash]);
  try {
    window.localStorage.setItem(
      SENSITIVE_QUEUE_STORAGE_KEY,
      serializeSensitiveAction(guard, params, new Date().toISOString()));
  } catch { /* storage unavailable: execute must resubmit identical fields */ }
  const eta = new Date(Date.now() + Number(delay) * 1000).toISOString();
  logLive(
    `${sensitiveActionLabel(params.kind)} (kind ${params.kind}) ` +
    `${phase === 'cancel' ? 'RE-QUEUED — delay restarted (no true cancel onchain)' : 'QUEUED'}: ` +
    `hash ${hash}, timelock ${delay}s, ETA ~${eta}, execute within 7 days after ETA ` +
    `with the exact same parameters. NOT in effect yet.`);
  return { delay, hash, eta };
}

/** Verify every tx hash an SDK call returned before claiming success. */
async function assertSdkTxsSucceeded(result: unknown, label: string): Promise<string[]> {
  const hashes = extractTxHashes(result);
  if (!hashes.length) {
    throw new Error(
      `${label}: SDK returned no transaction hash, so success cannot be ` +
      `verified onchain — NOT reported as done. Check the explorer/wallet.`);
  }
  for (const hash of hashes) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash: hash as Hex });
    assertReceiptSuccess(receipt, label, hash);
  }
  return hashes;
}
/** Re-verify a localStorage-restored vault before trusting it for writes. */
async function verifyStoredVault(): Promise<void> {
  if (!myVault) return;
  const rec = myVault;
  try {
    const [code, token, owner, page] = await Promise.all([
      publicClient.getCode({ address: rec.vault as Address }),
      publicClient.readContract({ address: rec.vault as Address, abi: blindGuardAbi, functionName: 'token' }),
      publicClient.readContract({ address: rec.vault as Address, abi: blindGuardAbi, functionName: 'owner' }),
      publicClient.readContract({
        address: rec.factory as Address, abi: blindGuardFactoryAbi,
        functionName: 'vaultsOfPage', args: [rec.owner as Address, 0n, 1000n],
      }) as Promise<readonly string[]>,
    ]);
    const problem = storedVaultProblem({
      code, token, owner, storedOwner: rec.owner,
      factoryVaults: page, vault: rec.vault,
    });
    if (problem) throw new Error(problem);
    myVaultVerified = true;
    logLive(`Stored vault re-verified onchain: ${rec.vault} (owner ${rec.owner}, factory ${rec.factory})`);
  } catch (e: any) {
    myVaultVerified = false;
    const bad = rec.vault;
    myVault = null;
    preferMine = false;
    guard = BLINDGUARD_ADDRESS as Address;
    try { window.localStorage.removeItem(MY_VAULT_STORAGE_KEY); } catch { /* ignore */ }
    renderGuardInfo();
    out(`Stored vault ${bad} FAILED onchain re-verification ` +
      `(${errText(e)}). Record discarded; active ` +
      `vault is the shared inspect-only vault. Create your own vault in Step 2.`);
    logLive(`Stored vault discarded after failed re-verification: ${bad}`);
  }
}
async function encryptForGuard(values: bigint[]) {
  needLive();
  // First FHE call downloads the public key + WASM — can take a while.
  out('Encrypting with Zama FHE (first call loads keys/WASM, please wait)…');
  return sdk!.encrypt({
    values: values.map((value) => ({ value, type: 'euint64' as const })),
    contractAddress: guard,
    userAddress: account!,
  });
}

function explorerLink(address: string): HTMLAnchorElement {
  const checksummed = getAddress(address);
  const link = document.createElement('a');
  link.href = `${EXPLORER}/address/${checksummed}`;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = checksummed;
  return link;
}

/** Deploy button is enabled only with a valid factory configured. */
function applyFactoryButtonState() {
  const btn = document.getElementById('deployMineBtn') as HTMLButtonElement | null;
  if (btn) btn.disabled = !isFactoryConfigured;
}

/** Re-render badge/address/source rows for the currently active vault. */
function renderGuardInfo() {
  const { source } = selectActiveVault(myVault, BLINDGUARD_ADDRESS, preferMine);
  $('liveModeBadge').textContent = isLiveConfigured
    ? `Live · BSC testnet 97 · ERC-7984 cUSDCMock · ${source === 'mine' ? 'your vault' : 'shared vault'} ${guard.slice(0, 6)}…${guard.slice(-4)}`
    : 'Demo mode — local simulation';
  if (!isLiveConfigured) return;
  $('contractAddr').replaceChildren(explorerLink(guard));
  $('vaultSource').textContent = source === 'mine'
    ? `YOUR vault (owner ${myVault!.owner}) — Steps 3–7 act on it${myVaultVerified ? '' : ' (re-verifying onchain…)'}`
    : 'Shared v12 vault — multisig-owned + timelocked (3600s), INSPECT-ONLY. ' +
      'Owner actions/shielding are blocked here; creating your own vault (Step 2) is REQUIRED to use BlindGuard.';
  const sourcify = document.createElement('a');
  sourcify.href = sourcifyUrl(getAddress(guard));
  sourcify.target = '_blank';
  sourcify.rel = 'noreferrer';
  sourcify.textContent = source === 'mine'
    ? 'Sourcify lookup (factory-created vault may be unverified there)'
    : 'Sourcify exact_match (creation + runtime) — verify source';
  $('sourcifyLink').replaceChildren(sourcify);
  $('myVaultAddr').replaceChildren(
    ...(myVault ? [explorerLink(myVault.vault)] : [document.createTextNode('none yet')]),
  );
  ($('useSharedBtn') as HTMLButtonElement).hidden = source !== 'mine';
  ($('useMineBtn') as HTMLButtonElement).hidden = !(myVault && source !== 'mine');
  applyFactoryButtonState();
}

export function initLive() {
  if (overrideWarning) {
    const banner = $('overrideBanner');
    banner.textContent = overrideWarning;
    banner.hidden = false;
  }
  // Factory row: configured address, loud config error, or setup help.
  if (isFactoryConfigured && FACTORY_ADDRESS) {
    $('factoryAddr').replaceChildren(explorerLink(FACTORY_ADDRESS));
  } else {
    $('factoryAddr').textContent = factoryConfig.error
      ? 'misconfigured (see below)'
      : 'not configured — VITE_FACTORY_ADDRESS unset';
    const help = $('factoryHelp');
    help.textContent = factoryConfig.error ?? FACTORY_NOT_CONFIGURED_HELP;
    help.hidden = false;
  }
  renderGuardInfo();
  if (isLiveConfigured) void refreshChainPanel();
  if (myVault) void verifyStoredVault();

  on('deployMineBtn', async () => {
    try {
      if (!isFactoryConfigured || !FACTORY_ADDRESS) {
        throw new Error(FACTORY_NOT_CONFIGURED_HELP);
      }
      if (!account || !walletClient) {
        throw new Error('Connect your wallet on BSC testnet first (Step 1) — you become the vault owner.');
      }
      const factory = getAddress(FACTORY_ADDRESS);
      confirmOrAbort(
        confirmCreateVaultMessage(factory, CUSDC_MOCK, account),
        'Deploy my BlindGuard');
      const code = await publicClient.getCode({ address: factory });
      if (!code || code === '0x') {
        throw new Error(`No contract code at factory ${factory} on BSC testnet — check VITE_FACTORY_ADDRESS. No transaction sent.`);
      }
      const hash = await walletClient.writeContract({
        address: factory, abi: blindGuardFactoryAbi, functionName: 'createVaultWithGuardian',
        args: [CUSDC_MOCK as Address, '0x0000000000000000000000000000000000000000' as Address], account, chain,
      });
      logLive(`createVault tx ${hash} — waiting for receipt…`);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assertReceiptSuccess(receipt, 'createVault', hash);
      // No address-bearing factory event; rediscover via
      // vaultsOfPage(you) and verify owner()/token() below.
      const page = await publicClient.readContract({
        address: factory, abi: blindGuardFactoryAbi, functionName: 'vaultsOfPage',
        args: [account, 0n, 1000n],
      }) as readonly string[];
      const vault = pickLatestVault(page);
      if (!vault) {
        throw new Error(
          `Factory ${factory} lists no vault for ${account} after tx ${hash}. ` +
          'Vault NOT stored/switched — check the tx on the explorer.');
      }
      // Verify before switching: right token, and YOU are the owner.
      const [token, owner] = await Promise.all([
        publicClient.readContract({ address: vault as Address, abi: blindGuardAbi, functionName: 'token' }),
        publicClient.readContract({ address: vault as Address, abi: blindGuardAbi, functionName: 'owner' }),
      ]);
      assertTokenMatches(token as string, CUSDC_MOCK);
      if ((owner as string).toLowerCase() !== account.toLowerCase()) {
        throw new Error(`New vault owner() is ${owner}, not your wallet ${account}. Vault NOT stored/switched.`);
      }
      myVault = {
        vault: getAddress(vault), owner: account, factory,
        chainId: CHAIN_ID, txHash: hash, createdAt: new Date().toISOString(),
      };
      try {
        window.localStorage.setItem(MY_VAULT_STORAGE_KEY, serializeMyVault(myVault));
      } catch { /* storage unavailable: vault still active for this session */ }
      preferMine = true;
      myVaultVerified = true; // owner/token/factory listing checked above
      guard = myVault.vault as Address;
      renderGuardInfo();
      void refreshChainPanel();
      out(`Your BlindGuard vault is live: ${guard}\nYou are the owner. Continue with Step 3 (set policy) — every live step now acts on YOUR vault.`);
      logLive(`My BlindGuard deployed: ${guard} (factory ${factory}, tx ${hash})`);
    } catch (e: any) { out(`Deploy my BlindGuard failed: ${errText(e)}`); }
  });

  on('useSharedBtn', async () => {
    preferMine = false; // record kept in localStorage; switch back anytime
    guard = BLINDGUARD_ADDRESS as Address;
    renderGuardInfo();
    void refreshChainPanel();
    out(`Switched to the shared INSPECT-ONLY vault ${guard} (multisig-owned, timelocked — owner actions and shielding are blocked). Your vault ${myVault?.vault ?? ''} is remembered — "Use my vault" switches back.`);
    logLive(`Active vault: shared inspect-only vault ${guard}`);
  });

  on('useMineBtn', async () => {
    if (!myVault) return;
    preferMine = true;
    guard = myVault.vault as Address;
    renderGuardInfo();
    void refreshChainPanel();
    out(`Active vault: YOUR BlindGuard ${guard} (owner ${myVault.owner}).`);
    logLive(`Active vault: my vault ${guard}`);
  });


  const setConnectState = (state: 'idle' | 'connecting' | 'connected', label: string, sub: string, pill: string) => {
    const btn = document.getElementById('connectBtn');
    if (!btn) return;
    btn.classList.toggle('is-connected', state === 'connected');
    btn.classList.toggle('is-connecting', state === 'connecting');
    const l = document.getElementById('connectLabel'); if (l) l.textContent = label;
    const su = document.getElementById('connectSub'); if (su) su.textContent = sub;
    const st = document.getElementById('connectState'); if (st) st.textContent = pill;
  };

  on('connectBtn', async () => {
    setConnectState('connecting', 'Connecting…', 'Approve the connection in your wallet', 'Connecting');
    try {
      const injected = (window as any).ethereum;
      const ethereum = injected?.providers?.find((p: any) => p?.isMetaMask) ?? injected;
      if (!ethereum) {
        // Phone Safari/Chrome have no injected wallet: offer wallet-app
        // deep links that reopen this page inside the wallet browser,
        // where window.ethereum exists and Connect works for real.
        const opts = document.getElementById('walletOpenOptions');
        if (opts) opts.hidden = false;
        setConnectState('idle', 'Connect Wallet BSC test', 'BSC testnet · chain 97', 'Not connected');
        out('No wallet in this browser. Tap "Open in MetaMask app" or "Open in Trust Wallet app" below, then tap Connect Wallet BSC test again inside the wallet app.');
        return;
      }
      const [addr] = (await ethereum.request({ method: 'eth_requestAccounts' })) as Address[];
      try {
        await ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: chainIdToHex(CHAIN_ID) }], // 97
        });
      } catch (e: any) {
        // Only offer add-chain when the chain is unknown (4902); a user
        // rejection (4001) must not immediately re-prompt (phase 8).
        if (e?.code !== 4902) throw e;
        await ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: chainIdToHex(CHAIN_ID),
            chainName: 'BNB Smart Chain Testnet',
            nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
            rpcUrls: [RPC_URL],
            blockExplorerUrls: [EXPLORER],
          }],
        });
      }
      const chainId = await ethereum.request({ method: 'eth_chainId' });
      assertChainId(chainId, CHAIN_ID);
      account = addr;
      const reset = () => {
        account = undefined; sdk = undefined; walletClient = undefined;
        setConnectState('idle', 'Connect Wallet BSC test', 'BSC testnet · chain 97', 'Not connected');
        out('Wallet account/chain changed — reconnect on BSC testnet.');
      };
      ethereum.removeAllListeners?.('accountsChanged');
      ethereum.removeAllListeners?.('chainChanged');
      ethereum.on?.('accountsChanged', reset);
      ethereum.on?.('chainChanged', reset);
      walletClient = createWalletClient({ account, chain, transport: custom(ethereum) });
      const fheChain = { ...bscTestnetFhe, network: RPC_URL } as const;
      sdk = new ZamaSDK(createConfig({
        chains: [fheChain],
        publicClient,
        walletClient,
        ethereum,
        relayers: { [CHAIN_ID]: web() },
      } as any));
      setConnectState('connected', 'Wallet connected', `${account.slice(0, 6)}…${account.slice(-4)} · BSC testnet · chain 97`, 'Connected');
      out(`Connected ${account} on BSC testnet.`);
      logLive(`Wallet connected: ${account}`);
    } catch (e: any) {
      setConnectState('idle', 'Connect Wallet BSC test', 'BSC testnet · chain 97', 'Not connected');
      out(`Connect failed: ${errText(e)}`);
    }
  });

  on('mintBtn', async () => {
    try {
      needLive();
      await assertGuardToken();
      const hash = await walletClient!.writeContract({
        address: USDC_MOCK as Address, abi: erc20Abi, functionName: 'mint',
        args: [account!, dollarsToBase(1000n)], account: account!, chain,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      assertReceiptSuccess(receipt, 'mint USDCMock', hash);
      logLive(`Minted 1,000 USDCMock (testnet) tx ${hash}`);
    } catch (e: any) { out(`Mint failed: ${errText(e)}`); }
  });

  on('shieldBtn', async () => {
    try {
      needLive();
      assertOwnVaultForAction(activeSource(), 'shield');
      await assertGuardToken();
      // Direct exact-amount approve + wrap (2 txs). The SDK shield helper
      // was observed polling eth_getTransactionByHash(topic0) forever
      // after a successful wrap on BSC testnet, so shield deterministically
      // here and verify both receipts before claiming success.
      const amount = dollarsToBase(1000n);
      const approveHash = await walletClient!.writeContract({
        address: USDC_MOCK as Address, abi: erc20Abi, functionName: 'approve',
        args: [CUSDC_MOCK as Address, amount], account: account!, chain,
      });
      logLive(`approve exact $1,000 to wrapper tx ${approveHash} — waiting for receipt…`);
      assertReceiptSuccess(
        await publicClient.waitForTransactionReceipt({ hash: approveHash }), 'approve', approveHash);
      const wrapHash = await walletClient!.writeContract({
        address: CUSDC_MOCK as Address, abi: wrapperAbi, functionName: 'wrap',
        args: [guard, amount], account: account!, chain,
      });
      logLive(`wrap/shield $1,000 into vault tx ${wrapHash} — waiting for receipt…`);
      assertReceiptSuccess(
        await publicClient.waitForTransactionReceipt({ hash: wrapHash }), 'wrap', wrapHash);
      logLive(`Shielded $1,000 into YOUR vault, receipt(s) successful: ${approveHash}, ${wrapHash}`);
    } catch (e: any) { out(`Shield failed: ${errText(e)}`); }
  });

  on('policyBtn', async () => {
    try {
      needLive();
      const spender = spenderAddr();
      assertTokenWhitelisted(CUSDC_MOCK);
      assertPolicySanity(dollarsToBase(50n), dollarsToBase(120n), POLICY_PERIOD_SECONDS);
      const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
      confirmOrAbort(
        confirmSetPolicyMessage(spender, dollarsToBase(50n), dollarsToBase(120n), expiry, POLICY_PERIOD_SECONDS),
        'Set policy');
      // v8 factory vaults require global cap before policy: set $200
      // first, but only when unset (re-setting a cap is timelocked).
      const capSet = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'globalCapSet' });
      if (!capSet) {
        const gc = await encryptForGuard([dollarsToBase(200n)]);
        await writeGuard('setGlobalCap', [gc.encryptedValues[0], gc.inputProof]);
      }
      const { encryptedValues, inputProof } = await encryptForGuard([dollarsToBase(50n), dollarsToBase(120n)]);
      const timelock = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'timelockDelay' });
      if (timelock > 0n) {
        // v10: setPolicy is timelocked — queue it, execute after ETA.
        await writeGuard('queueSetPolicyWithPeriod', [
          spender, encryptedValues[0], inputProof, encryptedValues[1], inputProof, expiry,
          BigInt(POLICY_PERIOD_SECONDS),
        ]);
        const eta = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingPolicyEta', args: [spender] });
        logLive(`Policy QUEUED for ${spender} ($50/tx, $120/${POLICY_PERIOD_SECONDS}s period; timelock ${timelock}s, ETA ${new Date(Number(eta) * 1000).toISOString()}). After the ETA use "Execute queued policy" below; policy is NOT active yet.`);
      } else {
        await writeGuard('setPolicyWithPeriod', [
          spender, encryptedValues[0], inputProof, encryptedValues[1], inputProof, expiry,
          BigInt(POLICY_PERIOD_SECONDS),
        ]);
        logLive(`Encrypted policy set for ${spender}: $50/tx, $120 per ${POLICY_PERIOD_SECONDS}s period, 7d expiry. Note: re-setting a policy resets spent but does NOT unfreeze — unfreeze explicitly if frozen/revoked.`);
      }
    } catch (e: any) { out(`Set policy failed: ${errText(e)}`); }
  });

  const spend = (dollars: bigint, label: string) => async () => {
    try {
      needLive();
      assertSpenderMatchesAccount(
        ($('spenderInput') as HTMLInputElement).value, account!);
      const { encryptedValues, inputProof } = await encryptForGuard([dollarsToBase(dollars)]);
      await writeGuard('requestSpend', [encryptedValues[0], inputProof]);
      logLive(`${label}: encrypted $${dollars} spend submitted — decrypt result to see pass/block`);
    } catch (e: any) { out(`${label} failed: ${errText(e)}`); }
  };
  on('liveLegitBtn', spend(40n, 'Legit swap'));
  on('liveDrainBtn', spend(900n, 'Butter-style drain'));

  on('liveDecryptBtn', async () => {
    try {
      needLive();
      const spender = spenderAddr();
      await writeGuard('grantBalanceView', []);
      const read = (functionName: string, args: unknown[] = []) =>
        publicClient.readContract({ address: guard, abi: blindGuardAbi as any, functionName: functionName as any, args: args as any }) as Promise<Hex>;
      const [balance, capTx, capPeriod, spent, lastResult, lastTransferred] = await Promise.all([
        read('vaultBalance'),
        (await read('policyCapHandles', [spender]))[0],
        (await read('policyCapHandles', [spender]))[1],
        (await read('policyCapHandles', [spender]))[2],
        read('lastResult', [spender]),
        read('lastTransferred', [spender]),
      ]);
      out('Decrypting (wallet may ask to sign a decryption permit)…');
      await sdk!.permits.grantPermit([guard, CUSDC_MOCK as Address]);
      const values = await sdk!.decryption.decryptValues(
        [balance, capTx, capPeriod, spent, lastResult, lastTransferred].map((encryptedValue) => ({
          encryptedValue: encryptedValue as any,
          contractAddress: guard,
        })),
      );
      const token = sdk!.createWrappedToken(CUSDC_MOCK as Address);
      const ownBalance = await token.balanceOf(account!);
      out(
        `Vault balance: ${fmt(BigInt(values[balance as any] ?? 0))}\n` +
        `Per-tx cap: ${fmt(BigInt(values[capTx as any] ?? 0))} · Period cap: ${fmt(BigInt(values[capPeriod as any] ?? 0))}\n` +
        `Spent: ${fmt(BigInt(values[spent as any] ?? 0))}\n` +
        `Last attempt: ${values[lastResult as any] ? 'passed' : 'blocked'} · moved ${fmt(BigInt(values[lastTransferred as any] ?? 0))}\n` +
        `Your cUSDCMock balance: ${fmt(ownBalance)}`,
      );
    } catch (e: any) { out(`Decrypt failed: ${errText(e)}`); }
  });

  on('liveFreezeBtn', async () => {
    try {
      const spender = spenderAddr();
      confirmOrAbort(confirmFreezeMessage(spender), 'Freeze');
      await writeGuard('freeze', [spender]);
      logLive(`Panic-froze ${spender}`);
    } catch (e: any) { out(`Freeze failed: ${errText(e)}`); }
  });
  on('liveRevokeBtn', async () => {
    try {
      const spender = spenderAddr();
      confirmOrAbort(confirmRevokeMessage(spender), 'Revoke');
      await writeGuard('revoke', [spender]);
      logLive(`Revoked policy for ${spender}`);
    } catch (e: any) { out(`Revoke failed: ${errText(e)}`); }
  });

  on('liveUnfreezeBtn', async () => {
    try {
      const spender = spenderAddr();
      const delay = await readTimelockDelay();
      if (delay > 0n) {
        // Direct unfreeze reverts TimelockRequired under a timelock.
        await queueSensitive(buildSensitiveAction(3, { spender }), 'queue');
        out(`Unfreeze QUEUED for ${spender} (timelock ${delay}s) — spender is STILL frozen. ` +
          `After the ETA use "Execute queued sensitive action" (kind 3) below.`);
        return;
      }
      await writeGuard('unfreeze', [spender]);
      logLive(`Unfroze ${spender} — spends allowed again within the existing policy (spent not reset)`);
    } catch (e: any) { out(`Unfreeze failed: ${errText(e)}`); }
  });
  on('unshieldBtn', async () => {
    try {
      needLive();
      const { encryptedValues, inputProof } = await encryptForGuard([dollarsToBase(100n)]);
      const timelock = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'timelockDelay' });
      if (timelock > 0n) {
        // v10: withdraw is timelocked — queue only, do not unshield yet.
        await writeGuard('queueWithdraw', [encryptedValues[0], inputProof]);
        const eta = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingWithdrawEta' });
        logLive(`Withdraw $100 QUEUED (timelock ${timelock}s, ETA ${new Date(Number(eta) * 1000).toISOString()}). After the ETA use "Execute queued withdraw" below, then unshield. Funds have NOT moved yet.`);
        return;
      }
      await writeGuard('withdraw', [encryptedValues[0], inputProof]);
      const wrapped = sdk!.createWrappedToken(CUSDC_MOCK as Address);
      const result: any = await wrapped.unshield(dollarsToBase(100n));
      const hashes = await assertSdkTxsSucceeded(result, 'unshield');
      logLive(`Withdrew + unshielded $100, receipt(s) successful: ${hashes.join(', ')}`);
    } catch (e: any) { out(`Unshield failed: ${errText(e)}`); }
  });

  const auditorAddr = () => checksummedAddr('auditorInput', 'auditor');
  on('liveGrantAuditorBtn', async () => {
    try {
      const spender = spenderAddr();
      const auditor = auditorAddr();
      const delay = await readTimelockDelay();
      if (delay > 0n) {
        // Direct grant reverts TimelockRequired under a timelock: queue
        // kind 5. Expiry = delay + 7 days, so executing promptly after
        // the ETA gives a ~7-day grant; executing late may hit expiry.
        const expiry = BigInt(Math.floor(Date.now() / 1000)) + delay + BigInt(7 * 86400);
        await queueSensitive(
          buildSensitiveAction(5, { auditor, spender, expiry }), 'queue');
        out(`Auditor grant QUEUED (timelock ${delay}s, expiry ${new Date(Number(expiry) * 1000).toISOString()}, ` +
          `includeBalance=false — NO vault balance). Auditor has NO access yet; execute kind 5 after the ETA.`);
        return;
      }
      const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
      confirmOrAbort(confirmGrantAuditorMessage(auditor, spender, expiry), 'Grant auditor');
      await writeGuard('grantAuditorScoped', [auditor, spender, expiry, false]); // no vault balance by default
      logLive('Auditor granted READ-ONLY caps/spent disclosure for 7 days, includeBalance=false — NO vault balance shared (cannot move funds)');
    } catch (e: any) { out(`Grant auditor failed: ${errText(e)}`); }
  });
  on('liveRevokeAuditorBtn', async () => {
    try {
      await writeGuard('revokeAuditor', [auditorAddr()]);
      logLive('Auditor revoked + policy handles auto-rotated (v10) — old snapshots stay decryptable, current caps/spent do not');
    } catch (e: any) { out(`Revoke auditor failed: ${errText(e)}`); }
  });
  on('liveAuditorDecryptBtn', async () => {
    try {
      needLive();
      const spender = spenderAddr();
      await writeGuard('refreshAuditorView', [account!]);
      const read = (functionName: string, args: unknown[] = []) =>
        publicClient.readContract({ address: guard, abi: blindGuardAbi as any, functionName: functionName as any, args: args as any }) as Promise<Hex>;
      // Grant was includeBalance=false: do NOT request the balance handle
      // (the auditor has no ACL on it; asking would fail/mislead).
      const [capTx, capPeriod, spent] = await Promise.all([
        (await read('policyCapHandles', [spender]))[0], (await read('policyCapHandles', [spender]))[1], (await read('policyCapHandles', [spender]))[2],
      ]);
      out('Decrypting as auditor (connected wallet must be the granted auditor)…');
      await sdk!.permits.grantPermit([guard, CUSDC_MOCK as Address]);
      const values = await sdk!.decryption.decryptValues(
        [capTx, capPeriod, spent].map((encryptedValue) => ({ encryptedValue: encryptedValue as any, contractAddress: guard })),
      );
      out(
        `Auditor read-only view (caps/spent only — vault balance NOT shared)\n` +
        `Per-tx cap: ${fmt(BigInt(values[capTx as any] ?? 0))} · Period cap: ${fmt(BigInt(values[capPeriod as any] ?? 0))}\n` +
        `Spent: ${fmt(BigInt(values[spent as any] ?? 0))}\n(no fund-movement rights, no balance access)`,
      );
    } catch (e: any) { out(`Auditor decrypt failed (grant active?): ${errText(e)}`); }
  });

  on('ephemeralBtn', async () => {
    // No key generation here: a one-time key shown nowhere safe is lost
    // forever, taking any funds sent to it. Judges paste addresses of
    // wallets they already control (spender = Step 6 account).
    out(
      'Paste the spender/router address of a wallet YOU control into the ' +
      'field above (you will reconnect as that account in Step 6). This ' +
      'page deliberately does NOT generate one-time private keys: an ' +
      'unexported generated key is unrecoverable and funds sent to its ' +
      'address would be lost. For a bound flow, paste your recipient ' +
      'address where the router asks for it — never use an address whose ' +
      'key you do not hold.');
    ($('spenderInput') as HTMLInputElement).focus();
  });

  // Timelock queue management: execute after ETA, or cancel everything.
  on('executePolicyBtn', async () => {
    try {
      const spender = spenderAddr();
      const eta = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingPolicyEta', args: [spender] });
      if (!eta) throw new Error(`No queued policy for ${spender} (pendingPolicyEta = 0). Queue it first in Step 3.`);
      if (BigInt(Math.floor(Date.now() / 1000)) < eta) {
        throw new Error(`Queued policy not executable yet — ETA ${new Date(Number(eta) * 1000).toISOString()}. Wait, then retry. No transaction sent.`);
      }
      await writeGuard('executeQueuedSetPolicy', [spender]);
      logLive(`Queued policy EXECUTED for ${spender} — now active. Next: Step 4 decrypt-verify.`);
    } catch (e: any) { out(`Execute queued policy failed: ${errText(e)}`); }
  });
  on('executeWithdrawBtn', async () => {
    try {
      const eta = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingWithdrawEta' });
      if (!eta) throw new Error('No queued withdraw (pendingWithdrawEta = 0). Queue it first in Step 7.');
      if (BigInt(Math.floor(Date.now() / 1000)) < eta) {
        throw new Error(`Queued withdraw not executable yet — ETA ${new Date(Number(eta) * 1000).toISOString()}. Wait, then retry. No transaction sent.`);
      }
      await writeGuard('executeQueuedWithdraw', []);
      logLive('Queued withdraw EXECUTED — $100 moved to your confidential balance; unshield it from your wallet/SDK if needed.');
    } catch (e: any) { out(`Execute queued withdraw failed: ${errText(e)}`); }
  });
  on('executeGlobalCapBtn', async () => {
    try {
      const eta = await publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingGlobalCapEta' });
      if (!eta) throw new Error('No queued global cap (pendingGlobalCapEta = 0).');
      if (BigInt(Math.floor(Date.now() / 1000)) < eta) {
        throw new Error(`Queued global cap not executable yet — ETA ${new Date(Number(eta) * 1000).toISOString()}. Wait, then retry. No transaction sent.`);
      }
      await writeGuard('executeQueuedGlobalCap', []);
      logLive('Queued global cap EXECUTED.');
    } catch (e: any) { out(`Execute queued global cap failed: ${errText(e)}`); }
  });
  on('cancelQueuedBtn', async () => {
    try {
      const spender = spenderAddr();
      confirmOrAbort(
        `Cancel queued timelock actions (global cap, reset, probe ` +
        `cooldown, withdraw, and queued caps/policy for spender:\n${spender})?\n\n` +
        `This does NOT cancel sensitive-action queue entries ` +
        `(queueSensitiveAction) — the contract has no cancel for them.\n` +
        `Nothing already executed is undone. Send 1 transaction?`,
        'Cancel queued actions');
      await writeGuard('cancelQueuedActions', [spender]);
      logLive(`Queued policy/withdraw/caps/global-cap actions cancelled (spender scope ${spender}); sensitive-action entries are NOT cleared by this.`);
    } catch (e: any) { out(`Cancel queued actions failed: ${errText(e)}`); }
  });
  on('enableTimelockBtn', async () => {
    try {
      needLive();
      const current = await readTimelockDelay();
      if (current >= 3600n) {
        out(`Timelock already enabled: ${current}s — no transaction sent.`);
        return;
      }
      confirmOrAbort(
        'Enable a 3600-second timelock on YOUR vault?\n\n' +
        'Sensitive actions (unfreeze, policy, auditor grant, guardian, ' +
        'ownership) will then queue first and execute only after the delay. ' +
        'The delay can only ever increase. Freeze/revoke stay instant. ' +
        'Send 1 transaction?',
        'Enable timelock');
      await writeGuard('enableTimelock', [3600n]);
      out('Timelock enabled: 3600s. Sensitive actions must now queue, wait, then execute.');
      logLive('Timelock enabled on my vault: 3600s');
    } catch (e: any) { out(`Enable timelock failed: ${errText(e)}`); }
  });
  on('queueStatusBtn', async () => {
    try {
      const spender = spenderAddr();
      const [delay, policyEta, withdrawEta, capsEta, globalCapEta] = await Promise.all([
        publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'timelockDelay' }),
        publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingPolicyEta', args: [spender] }),
        publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingWithdrawEta' }),
        publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingCapsEta', args: [spender] }),
        publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'pendingGlobalCapEta' }),
      ]);
      const show = (label: string, eta: bigint) =>
        `${label}: ${eta ? `queued, ETA ${new Date(Number(eta) * 1000).toISOString()}` : 'nothing queued'}`;
      out(`Timelock delay: ${delay}s\n${show('Policy', policyEta)}\n` +
        `${show('Withdraw', withdrawEta)}\n${show('Caps update', capsEta)}\n${show('Global cap', globalCapEta)}\n` +
        `Sensitive actions: no onchain ETA getter (hash-only queue) — ETA is queue time + timelock delay; ` +
        `this browser remembers the last queued parameters for exact resubmission.`);
    } catch (e: any) { out(`Queue status failed: ${errText(e)}`); }
  });

  // Sensitive-action timelock queue (queue / execute / cancel-by-requeue).
  const sensitiveParamsFromForm = async (): Promise<SensitiveActionParams> => {
    const kind = Number(($('sensitiveKind') as HTMLSelectElement).value);
    const targetRaw = ($('sensitiveTargetInput') as HTMLInputElement).value;
    const target = targetRaw.trim() ? checksummedAddr('sensitiveTargetInput', 'target') : '';
    if (kind === 5) {
      const delay = await readTimelockDelay();
      const expiry = BigInt(Math.floor(Date.now() / 1000)) + delay + BigInt(7 * 86400);
      return buildSensitiveAction(5, { auditor: auditorAddr(), spender: spenderAddr(), expiry });
    }
    if (kind === 1 || kind === 3) return buildSensitiveAction(kind, { spender: spenderAddr() });
    if (kind === 6 || kind === 7) return buildSensitiveAction(kind, { target });
    return buildSensitiveAction(kind, {});
  };
  on('queueSensitiveBtn', async () => {
    try {
      needLive();
      const params = await sensitiveParamsFromForm();
      const { eta } = await queueSensitive(params, 'queue');
      out(`${sensitiveActionLabel(params.kind)} QUEUED — nothing changed yet. ` +
        `Execute after ETA ~${eta} (within 7 days) with "Execute queued sensitive action".`);
    } catch (e: any) { out(`Queue sensitive action failed: ${errText(e)}`); }
  });
  on('executeSensitiveBtn', async () => {
    try {
      needLive();
      const kind = Number(($('sensitiveKind') as HTMLSelectElement).value);
      // Prefer the exact parameters stored at queue time (kind 5 expiry);
      // fall back to rebuilding from the form for deterministic kinds.
      let stored: SensitiveActionParams | null = null;
      try {
        stored = parseSensitiveAction(
          window.localStorage.getItem(SENSITIVE_QUEUE_STORAGE_KEY), guard, kind);
      } catch { stored = null; }
      const params = stored ?? (await sensitiveParamsFromForm());
      if (kind === 5 && !stored) {
        throw new Error(
          'No stored queued grantAuditor parameters in this browser, and a rebuilt expiry would not match the queued hash. ' +
          'Re-queue kind 5 here first, then execute after its ETA. No transaction sent.');
      }
      confirmOrAbort(confirmSensitiveActionMessage(params, 'execute'), `Execute ${sensitiveActionLabel(kind)}`);
      await writeGuard('executeQueuedSensitiveAction',
        [params.kind, params.a, params.b, params.c, params.expiry, params.flag]);
      try { window.localStorage.removeItem(SENSITIVE_QUEUE_STORAGE_KEY); } catch { /* ignore */ }
      logLive(`${sensitiveActionLabel(kind)} EXECUTED via sensitive-action queue.`);
      out(`${sensitiveActionLabel(kind)} executed.`);
    } catch (e: any) { out(`Execute sensitive action failed: ${errText(e)}`); }
  });
  on('cancelSensitiveBtn', async () => {
    try {
      needLive();
      const kind = Number(($('sensitiveKind') as HTMLSelectElement).value);
      let stored: SensitiveActionParams | null = null;
      try {
        stored = parseSensitiveAction(
          window.localStorage.getItem(SENSITIVE_QUEUE_STORAGE_KEY), guard, kind);
      } catch { stored = null; }
      const params = stored ?? (await sensitiveParamsFromForm());
      if (kind === 5 && !stored) {
        throw new Error(
          'No stored queued grantAuditor parameters in this browser to re-queue. ' +
          'Nothing sent; the onchain entry expires after ETA + 7 days.');
      }
      await queueSensitive(params, 'cancel');
      out(`${sensitiveActionLabel(kind)}: delay restarted by re-queueing the same hash. ` +
        `There is no true onchain cancel; it expires after the new ETA + 7 days if never executed.`);
    } catch (e: any) { out(`Cancel sensitive action failed: ${errText(e)}`); }
  });

  on('activityBtn', async () => { await refreshActivity(); });
}

async function refreshChainPanel() {
  try {
    const [owner, token] = await Promise.all([
      publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'owner' }),
      publicClient.readContract({ address: guard, abi: blindGuardAbi, functionName: 'token' }),
    ]);
    $('chainOut').textContent =
      `owner: ${owner}\ntoken (ERC-7984 cUSDCMock): ${token}\n` +
      'caps/spent/balance/expiry/freeze: encrypted handles — owner decrypt, granted auditor read-only decrypt via Zama SDK';
  } catch (e: any) {
    $('chainOut').textContent = `Read failed: ${errText(e)}`;
  }
}

/** Public activity feed from RPC logs (no indexer account needed). Amounts
 *  stay encrypted; only spender + timestamp are public, by design. */
async function refreshActivity() {
  if (!isLiveConfigured) {
    out('Activity feed activates after deployment.');
    return;
  }
  try {
    const latest = await publicClient.getBlockNumber();
    const logs = await publicClient.getLogs({
      address: guard,
      event: blindGuardAbi.find((x) => x.type === 'event') as any,
      fromBlock: latest > 50_000n ? latest - 50_000n : 0n,
      toBlock: 'latest',
    });
    $('liveLog').innerHTML = '';
    for (const log of logs.slice(-20).reverse()) {
      logLive(`Activity block ${(log as any).blockNumber} tx ${(log as any).transactionHash}`);
    }
    if (!logs.length) logLive('No Activity events onchain yet.');
  } catch (e: any) {
    out(`Activity read failed: ${errText(e)}`);
  }
}
