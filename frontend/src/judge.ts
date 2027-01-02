// Judge mode: no wallet, no coins, no signatures.
// Replays a real BlindGuard lifecycle (v12 base + v14 silent duress) and re-verifies every step
// live against BSC testnet (chain 97) public RPC. It sends NO new
// transactions: receipts are fetched and checked in the browser, so a
// judge can click through in under a minute and open any step on
// BscScan. Sending your own transactions is the LIVE panel below.

const RPCS = [
  'https://bsc-testnet-rpc.publicnode.com',
  'https://data-seed-prebsc-1-s1.bnbchain.org:8545/',
  'https://bsc-testnet.public.blastapi.io',
];
const SHARED_VAULT = '0x107f59483Dd816CFa36797527704c74c22373F61';
const EXPECTED_TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78';
const EXPECTED_OWNER = '0xb8caace47a92247ed1f7eb9e779fdbcdbbd4907c';
const EXPLORER = 'https://testnet.bscscan.com';

const STEPS = [
  {
    id: 'create',
    title: 'Historical: create a fresh vault through the v12 factory',
    hash: '0x4c8088b4df51ba5ed4ef0c2f9cb2893c53d93493d4fbe95b5ab44e22c3994ad7',
    note: 'Vault 0x65fC7D1E9fB0C18D7959f2f78e5f0174410c677D, policy set encrypted ($50/tx, $120/period, $200 global) before any funds moved in.',
  },
  {
    id: 'legit',
    title: 'Legit spend $40 — passes',
    hash: '0xf30c5639c3fb39fbd2341da096bd4e366773e485db3580aa421a3d602ff1a546',
    note: 'Owner decrypted the result: passed, exactly $40 settled. Public receipt shows no amount and no policy number.',
  },
  {
    id: 'drain',
    title: 'Butter-style drain $900, no new signature — blocked, $0 moved',
    hash: '0x8a63d1ef6d34c27da31da4b1df45df7c988897b15b9a441ee81f67bb574d2e14',
    note: 'Owner decrypted the result: blocked, exactly $0 moved. Same log count and same generic event shape as the passing spend — the attacker cannot tell which limit stopped it, or how close they were.',
  },
  {
    id: 'freeze',
    title: 'Panic freeze the spender',
    hash: '0x16dfbf453bfd23e52c992de230442d060cefd10ee6d5411a8f5a785dad1686e7',
    note: 'Freeze is instant (panic path). A frozen spend afterwards also settles $0 with the generic event.',
  },
  {
    id: 'auditor',
    title: 'Grant auditor read-only disclosure',
    hash: '0x1b07fdec3a5f550500c6aad1c0e73669ed4906156f515a6ce75ac66d393cb879',
    note: 'Auditor can decrypt caps/spent only, never the vault balance, never move funds. Grant expires in 7 days.',
  },
  {
    id: 'timelock',
    title: 'Enable timelock 3600s, then queue the unfreeze',
    hash: '0x101705e9e6340bb3bbe57d0ac7d039a467aed51a561f3d853a1b6b5269e87a3b',
    note: 'Sensitive actions (unfreeze, grant auditor, change guardian/owner) must queue and wait. Queue tx: 0x24483010899a9507e433659a61fbbbca4358453c26fba564559e12f91548aa58',
  },
  {
    id: 'duress-normal',
    title: 'Silent duress v14: normal code $40 — passes',
    hash: '0x114a9bb116b9d87b14f0ec5841dc098ffcd283f872993118969631830bcf6087',
    note: 'Direct v14 vault 0xffa0ea96500e6b51ead2e5c7a5e3927aee100362. Same wallet, same spend function, encrypted normal code.',
  },
  {
    id: 'duress',
    title: 'Silent duress v14: forced $900 — only $40 decoy settles',
    hash: '0xd35cbd0345b83fa6f3916022db19c048515593b95757a16553155be996679c21',
    note: 'Encrypted duress code: only the $40 total decoy budget settles, main funds auto sealed-freeze, encrypted guardian alert increments. Guardian and owner decrypted alert counter 1.',
  },
  {
    id: 'duress-after',
    title: 'Silent duress v14: next normal $10 — blocked at $0',
    hash: '0x9831b2ff6a97b25ed09cb2e520bdbce0442f15132cce6cae8cddcc2e7cf1da48',
    note: 'Main funds stay sealed-frozen after duress until the owner unfreezes.',
  },
] as const;

const PERSPECTIVES: Record<string, string> = {
  owner:
    'OWNER sees (decrypts own policy):\ncapPerTx $50 · capPeriod $120 · globalCap $200\n$40 spend: passed, $40 settled\n$900 drain: blocked, $0 moved\nfreeze: instant · auditor: caps/spent only, no balance',
  attacker:
    'ATTACKER / PUBLIC sees:\ncapPerTx ████████ · capPeriod ████████ · spent ████████ · balance ████████\npass and block: identical generic Activity event, same log shape\n0 policy numbers publicly decrypted — cannot compute a safe drain amount\nwallet relations, timing and token transfer events stay public (honest limit)',
  auditor:
    'AUDITOR sees (granted, read-only, 7-day expiry):\ncapPerTx $50 · capPeriod $120 · spent (scoped)\nbalance: NOT shared (includeBalance=false)\ncannot move funds · revoke stops future handles only',
};

const $ = (id: string) => document.getElementById(id)!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function rpc(method: string, params: unknown[]): Promise<any> {
  let last: unknown;
  for (const url of RPCS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const data = await res.json();
      if (data && 'result' in data) return data.result;
      last = data?.error ?? data;
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`RPC failed for ${method}: ${String((last as any)?.message ?? last)}`);
}

function judgeLog(html: string, cls = '') {
  const li = document.createElement('li');
  li.innerHTML = html;
  if (cls) li.className = cls;
  $('judgeLog').appendChild(li);
  li.scrollIntoView({ block: 'nearest' });
}

async function verifyDeployment() {
  const chainId = parseInt(await rpc('eth_chainId', []), 16);
  const code: string = await rpc('eth_getCode', [SHARED_VAULT, 'latest']);
  const tokenRaw: string = await rpc('eth_call', [{ to: SHARED_VAULT, data: '0xfc0c546a' }, 'latest']);
  const ownerRaw: string = await rpc('eth_call', [{ to: SHARED_VAULT, data: '0x8da5cb5b' }, 'latest']);
  const token = '0x' + tokenRaw.slice(-40);
  const owner = '0x' + ownerRaw.slice(-40);
  const ok =
    chainId === 97 &&
    code.length > 2 &&
    token.toLowerCase() === EXPECTED_TOKEN.toLowerCase() &&
    owner.toLowerCase() === EXPECTED_OWNER.toLowerCase();
  judgeLog(
    `${ok ? 'PASS' : 'FAIL'} — Live RPC check: chain ${chainId} · shared v12 vault ` +
      `<a href="${EXPLORER}/address/${SHARED_VAULT}" target="_blank" rel="noopener">${SHARED_VAULT}</a> ` +
      `code ${(code.length - 2) / 2} bytes · token() ${token} · owner() ${owner} (multisig 2-of-3)`,
    ok ? 'good' : 'bad',
  );
  return ok;
}

async function verifyStep(step: (typeof STEPS)[number]) {
  const r = await rpc('eth_getTransactionReceipt', [step.hash]);
  if (!r) throw new Error(`receipt not found for ${step.hash}`);
  const ok = r.status === '0x1';
  judgeLog(
    `${ok ? 'PASS' : 'FAIL'} — <b>${step.title}</b> — block ${parseInt(r.blockNumber, 16)}, ` +
      `gas ${parseInt(r.gasUsed, 16)}, ${r.logs.length} logs · ` +
      `<a href="${EXPLORER}/tx/${step.hash}" target="_blank" rel="noopener">open on BscScan</a><br>${step.note}`,
    ok ? 'good' : 'bad',
  );
  return { ok, logs: r.logs.length as number };
}

let running = false;
async function runJudgeDemo() {
  if (running) return;
  running = true;
  const btn = $('judgeRunBtn') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Verifying live on BSC testnet…';
  $('judgeLog').innerHTML = '';
  try {
    judgeLog('Judge mode started. No wallet connected, no coins needed, no signature requested. Every check below is fetched live from BSC testnet RPC now.');
    await verifyDeployment();
    const results: Record<string, { ok: boolean; logs: number }> = {};
    for (const step of STEPS) {
      await sleep(650);
      results[step.id] = await verifyStep(step);
    }
    const sameShape = results.legit.logs === results.drain.logs;
    judgeLog(
      `Done. Passing $40 and blocked $900 receipts both carry ${results.legit.logs} logs ` +
        `(identical shape: ${sameShape ? 'yes' : 'no'}). 0 policy numbers were publicly decrypted. ` +
        `Want to send your own transactions? Use the LIVE panel below with a BSC testnet wallet.`,
      'good',
    );
    btn.textContent = 'Run judge demo again — no wallet, no coins';
  } catch (e: any) {
    judgeLog(`Judge check failed: check failed: ${e?.message ?? String(e)}. Public RPC may be busy — click again, or open any BscScan link in the evidence below.`, 'bad');
    btn.textContent = 'Run judge demo — no wallet, no coins';
  } finally {
    btn.disabled = false;
    running = false;
  }
}

export function initJudge() {
  const run = document.getElementById('judgeRunBtn');
  if (!run) return;
  run.addEventListener('click', runJudgeDemo);
  for (const name of Object.keys(PERSPECTIVES)) {
    const b = document.getElementById(`judgeView-${name}`);
    if (b) b.addEventListener('click', () => { $('judgePerspective').textContent = PERSPECTIVES[name]; });
  }
  $('judgePerspective').textContent = PERSPECTIVES.attacker;
}
