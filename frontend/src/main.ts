import { initJudge } from './judge';
import { initJudgeReal } from './judge-real';
import { initLive } from './live';
import { attemptDemoSpend, createDemoState, demoAttackerEvent, resetDemoState } from './pure';

// Demo-mode state is a simplified simulation of BlindGuard.sol cap checks: encrypted caps/spent/balance,
// homomorphic checks, generic events. Onchain panel below reads the real contract.
const state = createDemoState();

const $ = (id: string) => document.getElementById(id)!;
const logEl = $('log');
const attackerLogEl = $('attackerLog');

/** Demo result log — owner/demo only, NOT what an attacker observes. */
function log(msg: string, cls = '') {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()}  ${msg}`;
  if (cls) li.className = cls;
  logEl.prepend(li);
}
/** Attacker view — the identical public event, pass or block. */
function attackerLog(msg: string) {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()}  ${msg}`;
  attackerLogEl.prepend(li);
}
function render() {
  const enc = '🔒 encrypted';
  $('balance').textContent = state.decrypted ? `$${state.balance.toFixed(2)}` : enc;
  $('capTx').textContent = state.decrypted ? `$${state.capTx}` : enc;
  $('capPeriod').textContent = state.decrypted ? `$${state.capPeriod}` : enc;
  $('spent').textContent = state.decrypted ? `$${state.spent.toFixed(2)}` : enc;
  $('status').textContent = state.frozen ? '🧊 FROZEN by owner' : '🟢 active';
  $('auditorStatus').textContent = state.auditor ? '👁️ read-only · expires in 7 days · cannot move funds' : '🚫 none';
  $('auditorView').textContent = state.auditor
    ? `auditor sees (read-only): capPerTx $${state.capTx} · capPeriod $${state.capPeriod} · spent $${state.spent.toFixed(2)} · balance NOT shared (includeBalance=false)`
    : 'auditor sees: nothing (no grant)';
}
function attempt(amount: number, who: string) {
  // Identical public event for pass and block — attacker view only.
  attackerLog(demoAttackerEvent(who));
  const result = attemptDemoSpend(state, amount);
  if (!result.ok && result.blockedBy === 'frozen') return log('⛔ BLOCKED — policy frozen', 'bad');
  if (result.ok) {
    log(`✅ $${amount} spend executed (amount was encrypted onchain)`, 'good');
  } else {
    log(`⛔ BLOCKED — attacker learns only "no", not which limit or how close`, 'bad');
  }
  render();
}

$('legitBtn').onclick = () => attempt(40, 'router');
$('drainBtn').onclick = () => attempt(900, 'router (compromised)');
$('slowBtn').onclick = () => attempt(50, 'router (probing)');
$('strangerBtn').onclick = () => {
  // Frozen/expired settle zero with generic Activity event; only NoPolicy reverts.
  attackerLog('tx reverted (NoPolicy) — whitelist state is public by design');
  log('⛔ REVERT NoPolicy — spender not whitelisted', 'bad');
};
$('decryptBtn').onclick = () => {
  state.decrypted = !state.decrypted;
  log(state.decrypted ? '🔓 Owner decrypted own policy (ACL: owner only)' : '🔒 Policy hidden again');
  render();
};
$('freezeBtn').onclick = () => {
  state.frozen = !state.frozen;
  log(state.frozen ? '🧊 Owner panic-froze the router — instant, no approval to chase' : '🟢 Router unfrozen');
  render();
};
$('resetBtn').onclick = () => {
  resetDemoState(state);
  logEl.innerHTML = '';
  attackerLogEl.innerHTML = '';
  log('Demo reset: $1,000 vault, encrypted policy set for router');
  render();
};
for (const [input, val, key] of [
  ['capTxInput', 'capTxVal', 'capTx'],
  ['capPeriodInput', 'capPeriodVal', 'capPeriod'],
] as const) {
  ($(input) as HTMLInputElement).oninput = (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    $(val).textContent = String(v);
    (state as any)[key] = v;
    render();
  };
}
log('Demo ready: $1,000 vault, encrypted policy set for router');
render();


$('grantAuditorBtn').onclick = () => {
  state.auditor = true;
  log('👁️ Owner granted auditor READ-ONLY disclosure (caps/spent only, no balance, 7d expiry, no fund movement)');
  render();
};
$('revokeAuditorBtn').onclick = () => {
  state.auditor = false;
  log('🚫 Auditor revoked — future handles stop being shared (already-granted handles cannot be un-granted onchain)');
  render();
};

initJudge();
initJudgeReal();
initLive();
