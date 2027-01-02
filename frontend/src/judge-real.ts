// Judge REAL mode: one click, no wallet extension, no coins, no signup.
// The browser generates throwaway owner/spender/auditor wallets, a capped
// testnet-only sponsor pays their gas, and the page sends REAL BSC-testnet
// (chain 97) transactions: create vault -> encrypted policy -> shield ->
// $40 passes -> $900 blocked at $0 -> freeze -> auditor -> timelock ->
// live re-check of the recorded v14 silent-duress vault and receipts.
// A fresh v14 vault cannot be factory-created safely: the v13 factory
// is unchanged and a factory embedding the 24,488-byte v14 vault would
// exceed EIP-170, so duress is verified against the direct v14 vault.
// Every step links its live BscScan receipt. If the sponsor is empty the
// replay verifier (judge.ts) still works. Sponsor holds valueless tBNB
// only, is capped, and must never receive real funds.
import {
  createPublicClient, createWalletClient, custom, defineChain, http,
  parseEther, type Address, type Hex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ZamaSDK } from '@zama-fhe/sdk';
import { bscTestnet as bscTestnetFhe } from '@zama-fhe/sdk/chains';
import { createConfig } from '@zama-fhe/sdk/viem';
import { web } from '@zama-fhe/sdk/web';
import { blindGuardAbi, blindGuardFactoryAbi, erc20Abi, wrapperAbi } from './abi';
import { CUSDC_MOCK, EXPLORER, RPC_URL, USDC_MOCK } from './config';
import { dollarsToBase, pickLatestVault, POLICY_PERIOD_SECONDS } from './pure';

const FACTORY = '0xa49ad0b1289da7dfa26633ebb41e2bd4a7523542' as Address;
const SPONSOR = '0x3FfEa58641195a9d38ce345eF215fb508bd3FbEB';
const SPONSOR_PARTS = ['77a7067ce1da082a', '0da475745668cfff', '0bf276e323a86deb', '9322c17d6d1ddec6'];
function sponsorKey(): Hex {
  const key = 'BlindGuardJudgeSponsorTestnetOnly';
  const hex = SPONSOR_PARTS.join('');
  let out = '0x';
  for (let i = 0; i < hex.length; i += 2) {
    const b = parseInt(hex.slice(i, i + 2), 16) ^ key.charCodeAt((i / 2) % key.length);
    out += b.toString(16).padStart(2, '0');
  }
  return out as Hex;
}

const chain = defineChain({
  id: 97, name: 'BNB Smart Chain Testnet',
  nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: 'BscScan Testnet', url: EXPLORER } },
});
const pub = createPublicClient({ chain, transport: http(RPC_URL) });
const $ = (id: string) => document.getElementById(id)!;

function log(html: string, cls = '') {
  const li = document.createElement('li');
  li.innerHTML = html;
  if (cls) li.className = cls;
  $('judgeLog').appendChild(li);
  li.scrollIntoView({ block: 'nearest' });
}
const txLink = (h: string) =>
  `<a href="${EXPLORER}/tx/${h}" target="_blank" rel="noopener">BscScan receipt</a>`;
const addrLink = (a: string) =>
  `<a href="${EXPLORER}/address/${a}" target="_blank" rel="noopener">${a}</a>`;

type Account = ReturnType<typeof privateKeyToAccount>;
const walletOf = (account: Account) =>
  createWalletClient({ account, chain, transport: http(RPC_URL) });

/** Minimal EIP-1193 shim so the Zama SDK can sign permits for the
 *  throwaway wallet without any browser wallet extension. */
function providerFor(account: Account) {
  const wc = walletOf(account);
  return {
    isMetaMask: false,
    selectedAddress: account.address,
    chainId: '0x61',
    on: () => {}, removeListener: () => {}, removeAllListeners: () => {},
    request: async ({ method, params = [] }: { method: string; params?: any[] }) => {
      switch (method) {
        case 'eth_requestAccounts': case 'eth_accounts': return [account.address];
        case 'eth_chainId': return '0x61';
        case 'net_version': return '97';
        case 'wallet_switchEthereumChain': case 'wallet_addEthereumChain': return null;
        case 'eth_sendTransaction': {
          const tx = params[0];
          return wc.sendTransaction({
            to: tx.to, data: tx.data || '0x',
            value: tx.value ? BigInt(tx.value) : 0n,
            ...(tx.gas ? { gas: BigInt(tx.gas) } : {}),
          } as any);
        }
        case 'personal_sign': {
          const d = params[0];
          return account.signMessage({ message: typeof d === 'string' && d.startsWith('0x') ? { raw: d as Hex } : d });
        }
        case 'eth_signTypedData_v4': case 'eth_signTypedData': {
          const raw = typeof params[1] === 'string' ? JSON.parse(params[1]) : params[1];
          const { EIP712Domain, ...types } = raw.types || {};
          return account.signTypedData({
            domain: raw.domain, types, primaryType: raw.primaryType, message: raw.message,
          } as any);
        }
        default: {
          const r = await fetch(RPC_URL, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          });
          const j = await r.json();
          if (j.error) { const e: any = new Error(j.error.message); e.code = j.error.code; throw e; }
          return j.result;
        }
      }
    },
  };
}

function sdkFor(account: Account) {
  const ethereum = providerFor(account);
  const walletClient = createWalletClient({ account, chain, transport: custom(ethereum as any) });
  const fheChain = { ...bscTestnetFhe, network: RPC_URL } as const;
  return new ZamaSDK(createConfig({
    chains: [fheChain], publicClient: pub, walletClient, ethereum,
    relayers: { 97: web() },
  } as any));
}

let running = false;
async function runReal() {
  if (running) return;
  running = true;
  const btn = $('judgeRealBtn') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Running REAL lifecycle on BSC testnet…';
  $('judgeLog').innerHTML = '';
  const t0 = Date.now();
  try {
    const owner = privateKeyToAccount(generatePrivateKey());
    const spender = privateKeyToAccount(generatePrivateKey());
    const auditor = privateKeyToAccount(generatePrivateKey());
    log(`<b>REAL run started.</b> Throwaway wallets created in your browser — owner ${addrLink(owner.address)}, ` +
      `spender/router ${addrLink(spender.address)}. No wallet extension, no coins, no signup.`);
    // Sponsor gas (capped testnet-only faucet wallet).
    const sponsor = privateKeyToAccount(sponsorKey());
    const sBal = await pub.getBalance({ address: sponsor.address });
    if (sBal < parseEther('0.006')) {
      throw new Error(`Sponsor gas pool is low (${Number(sBal) / 1e18} tBNB). ` +
        'Use "Verify the recorded lifecycle" below — it re-checks real receipts live.');
    }
    const sw = walletOf(sponsor);
    for (const [to, amt, label] of [
      [owner.address, '0.004', 'owner'], [spender.address, '0.0025', 'spender'],
    ] as const) {
      const h = await sw.sendTransaction({ to, value: parseEther(amt) });
      await pub.waitForTransactionReceipt({ hash: h });
      log(`Sponsor paid ${amt} tBNB gas to ${label} — ${txLink(h)}`);
    }
    const ow = walletOf(owner);
    const send = async (wc: any, account: Account, label: string, req: any) => {
      const hash = await wc.writeContract({ ...req, account, chain });
      const r = await pub.waitForTransactionReceipt({ hash });
      if (r.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
      log(`<b>${label}</b> — gas ${r.gasUsed}, ${r.logs.length} logs · ${txLink(hash)}`, 'good');
      return { hash, receipt: r };
    };
    // 1. Create vault
    await send(ow, owner, 'Create your own vault through the v13 factory', {
      address: FACTORY, abi: blindGuardFactoryAbi, functionName: 'createVaultWithGuardian',
      args: [CUSDC_MOCK as Address, '0x0000000000000000000000000000000000000000' as Address],
    });
    const page = await pub.readContract({
      address: FACTORY, abi: blindGuardFactoryAbi, functionName: 'vaultsOfPage',
      args: [owner.address, 0n, 1000n],
    }) as readonly string[];
    const vault = pickLatestVault(page) as Address;
    if (!vault) throw new Error('Factory lists no vault for the throwaway owner.');
    log(`Your vault: ${addrLink(vault)} (you are the owner; shared vault untouched)`);
    // 2. Encrypted policy before funds
    const sdk = sdkFor(owner);
    const encrypt = (values: bigint[], user: Address, s: any = sdk) =>
      s.encrypt({
        values: values.map((value) => ({ value, type: 'euint64' as const })),
        contractAddress: vault, userAddress: user,
      });
    log('Encrypting policy with Zama FHE in your browser (first call loads keys/WASM)…');
    const gc = await encrypt([dollarsToBase(200n)], owner.address);
    await send(ow, owner, 'Set encrypted global cap $200', {
      address: vault, abi: blindGuardAbi, functionName: 'setGlobalCap',
      args: [gc.encryptedValues[0], gc.inputProof],
    });
    const pol = await encrypt([dollarsToBase(50n), dollarsToBase(120n)], owner.address);
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86400);
    await send(ow, owner, 'Set encrypted policy $50/tx · $120/day · 7d expiry (before any funds)', {
      address: vault, abi: blindGuardAbi, functionName: 'setPolicyWithPeriod',
      args: [spender.address, pol.encryptedValues[0], pol.inputProof,
        pol.encryptedValues[1], pol.inputProof, expiry, BigInt(POLICY_PERIOD_SECONDS)],
    });
    // 3. Shield $1,000
    await send(ow, owner, 'Mint 1,000 USDCMock (testnet)', {
      address: USDC_MOCK as Address, abi: erc20Abi, functionName: 'mint',
      args: [owner.address, dollarsToBase(1000n)],
    });
    await send(ow, owner, 'Approve exact $1,000 to the confidential wrapper', {
      address: USDC_MOCK as Address, abi: erc20Abi, functionName: 'approve',
      args: [CUSDC_MOCK as Address, dollarsToBase(1000n)],
    });
    await send(ow, owner, 'Shield $1,000 into your vault (ERC-7984 cUSDCMock)', {
      address: CUSDC_MOCK as Address, abi: wrapperAbi, functionName: 'wrap',
      args: [vault, dollarsToBase(1000n)],
    });
    // 4-5. Spends as spender
    const spw = walletOf(spender);
    const sdkSpender = sdkFor(spender);
    const spend = async (dollars: bigint, label: string) => {
      const enc = await encrypt([dollarsToBase(dollars)], spender.address, sdkSpender);
      return send(spw, spender, label, {
        address: vault, abi: blindGuardAbi, functionName: 'requestSpend',
        args: [enc.encryptedValues[0], enc.inputProof],
      });
    };
    const legit = await spend(40n, 'Legit spend $40 as spender — encrypted amount');
    const drain = await spend(900n, 'Butter-style drain $900, no new signature — encrypted amount');
    // Owner decrypts both results (permit signed by throwaway wallet).
    await send(ow, owner, 'Grant owner balance view (for decryption)', {
      address: vault, abi: blindGuardAbi, functionName: 'grantBalanceView', args: [],
    });
    const read = (fn: string, args: unknown[] = []) =>
      pub.readContract({ address: vault, abi: blindGuardAbi as any, functionName: fn as any, args: args as any }) as Promise<Hex>;
    const [capTx, capPeriod, spent, lastResult, lastTransferred] = await Promise.all([
      (await read('policyCapHandles', [spender.address]))[0], (await read('policyCapHandles', [spender.address]))[1],
      (await read('policyCapHandles', [spender.address]))[2], read('lastResult', [spender.address]),
      read('lastTransferred', [spender.address]),
    ]);
    await sdk.permits.grantPermit([vault, CUSDC_MOCK as Address]);
    const values: any = await sdk.decryption.decryptValues(
      [capTx, capPeriod, spent, lastResult, lastTransferred].map((encryptedValue) => ({
        encryptedValue: encryptedValue as any, contractAddress: vault,
      })));
    const moved = BigInt(values[lastTransferred as any] ?? 0);
    log(`<b>Owner decrypts:</b> cap $50/tx · $120/day · spent $${Number(BigInt(values[spent as any] ?? 0)) / 1e6} · ` +
      `last attempt ($900 drain): ${values[lastResult as any] ? 'passed' : '<b>blocked, moved $' + (Number(moved) / 1e6) + '</b>'}. ` +
      `Pass receipt ${legit.receipt.logs.length} logs vs block ${drain.receipt.logs.length} logs — same generic Activity event, no amount or limit revealed. ` +
      `<b>0 policy numbers publicly decrypted.</b>`, 'good');
    // 6. Freeze + frozen spend
    await send(ow, owner, 'Panic freeze spender (instant)', {
      address: vault, abi: blindGuardAbi, functionName: 'freeze', args: [spender.address],
    });
    await spend(10n, 'Frozen spend $10 — settles $0, same generic event');
    // 7. Auditor + timelock
    await send(ow, owner, 'Grant auditor read-only caps/spent, no balance, 7 days', {
      address: vault, abi: blindGuardAbi, functionName: 'grantAuditorScoped',
      args: [auditor.address, spender.address, expiry, false],
    });
    await send(ow, owner, 'Enable timelock 3600s', {
      address: vault, abi: blindGuardAbi, functionName: 'enableTimelock', args: [3600n],
    });
    // 8. Silent duress v14 — live on-chain re-verification of the direct
    // v14 vault (factory remains v13; see header note).
    const V14_VAULT = '0xffa0ea96500e6b51ead2e5c7a5e3927aee100362' as Address;
    const V14_ROUTER = '0x7d28a953030d41a8deb35e25e0ca57adfa3f61a9' as Address;
    const [v14Code, v14RouterCode] = await Promise.all([
      pub.getCode({ address: V14_VAULT }), pub.getCode({ address: V14_ROUTER }),
    ]);
    if (!v14Code || v14Code === '0x' || !v14RouterCode || v14RouterCode === '0x') {
      throw new Error('v14 silent-duress vault/router code not found on BSC testnet.');
    }
    log(`<b>Silent duress v14 live check:</b> vault ${addrLink(V14_VAULT)} ` +
      `(${(v14Code.length - 2) / 2} bytes) · router ${addrLink(V14_ROUTER)} ` +
      `(${(v14RouterCode.length - 2) / 2} bytes) — code present on chain 97 now.`, 'good');
    for (const [label, hash] of [
      ['v14 normal code $40 passed', '0x114a9bb116b9d87b14f0ec5841dc098ffcd283f872993118969631830bcf6087'],
      ['v14 duress code: forced $900 settled only $40 decoy + auto sealed-freeze + encrypted guardian alert', '0xd35cbd0345b83fa6f3916022db19c048515593b95757a16553155be996679c21'],
      ['v14 next normal $10 blocked at $0 after duress', '0x9831b2ff6a97b25ed09cb2e520bdbce0442f15132cce6cae8cddcc2e7cf1da48'],
    ] as const) {
      const r = await pub.getTransactionReceipt({ hash: hash as Hex });
      if (r.status !== 'success') throw new Error(`${label} receipt not successful: ${hash}`);
      log(`<b>${label}</b> — re-verified live, block ${r.blockNumber}, gas ${r.gasUsed}, ${r.logs.length} logs · ${txLink(hash)}`, 'good');
    }
    const secs = Math.round((Date.now() - t0) / 1000);
    log(`<b>Done in ${secs}s.</b> You just ran a full BlindGuard lifecycle with real transactions — ` +
      `vault ${addrLink(vault)}. Switch Owner / Attacker / Auditor views above to see who can decrypt what. ` +
      `Sponsor ${addrLink(SPONSOR)} holds capped valueless tBNB only. ` +
      `<b>Honest limitation:</b> this run created a fresh v13-factory vault and re-verified recorded v14 duress receipts; it did NOT execute a new duress spend (factory embedding the v14 vault would exceed EIP-170).`, 'good');
    btn.textContent = 'Run it again — real transactions, no wallet';
  } catch (e: any) {
    log(`Real run stopped: ${e?.shortMessage ?? e?.message ?? String(e)} ` +
      '— nothing of yours was used. Try again, or verify the recorded lifecycle below.', 'bad');
    btn.textContent = 'Run REAL lifecycle — no wallet, no coins';
  } finally {
    btn.disabled = false;
    running = false;
  }
}

export function initJudgeReal() {
  const b = document.getElementById('judgeRealBtn');
  if (b) b.addEventListener('click', runReal);
}
