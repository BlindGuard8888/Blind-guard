// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984, IERC165} from "./interfaces/IERC7984.sol";

/// @title BlindGuard — Confidential Approval Firewall
/// @notice Born from the Butter Network Router V3 exploit (2026-12-24): a
///         standing, unlimited, PUBLIC ERC-20 approval let an attacker drain
///         wallets with no new victim signature. Public allowance limits do
///         not fix this — an attacker can read the limit and drain just
///         under it.
/// @notice BlindGuard: funds sit in a vault holding an ERC-7984 confidential
///         token (live: cUSDCMock on BNB Smart Chain testnet, chain 97)
///         behind an ENCRYPTED spending policy (per-tx cap, period cap,
///         expiry, whitelisted spender). A router requesting a spend submits
///         an encrypted amount; the contract checks it homomorphically
///         against encrypted caps and encrypted cumulative spent, and only
///         then settles with a real `confidentialTransfer` of the token.
///         A blocked attempt moves exactly zero tokens and reveals only
///         pass/fail — never which encrypted limit failed or how close
///         the attempt was. Probing is possible only as a public,
///         period-bounded binary oracle (see PROBING-ANALYSIS.md).
/// @dev Amounts are token base units; constructor requires a 6-decimals
///      ERC-7984 token. Fee-on-transfer tokens are accounted by gross
///      vault debit; tokens debiting MORE than the transfer amount or
///      rebasing balances are out of scope (use audited wrappers).
///      BlindGuard
///      protects funds inside the vault; it does NOT retroactively cancel
///      approvals already granted elsewhere — those must still be revoked.
/// @notice v14 silent duress: one spend entry point
///         (requestSpendWithCode) for both codes. The owner stores an
///         encrypted normal code and an encrypted duress code
///         (euint64, allowThis only — NO decrypt grant to owner,
///         guardian, spender or anyone) plus an encrypted total decoy
///         budget. The submitted code is compared on ciphertext with
///         FHE.eq. Normal code: the v13 policy checks apply. Duress
///         code: a forced amount (e.g. $900) settles only the decoy
///         remainder (total budget, e.g. $40 across all duress
///         spends), the main policy is sealed-frozen (v13 reason/
///         until handles, no auto-unfreeze), and an encrypted alert
///         counter increments for guardian + owner decrypt only.
///         A code matching neither settles exactly zero, with no
///         alert and no freeze. Once duress is configured the legacy
///         no-code spend paths settle exactly zero. The spender no
///         longer receives a decrypt grant for lastResult/
///         lastTransferred (owner only), so a coercer controlling
///         the spender wallet cannot read the settled amount from
///         the vault. Generic Activity event unchanged. Honest
///         limits: token-transfer events, calldata, timing and gas
///         remain public; the decoy pocket is bounded by the total
///         encrypted budget even across repeats and unfreezes.
/// @notice v11 metadata-minimized: one generic Activity event for every
///         management/spend action (no spender/auditor/initiator/
///         recipient/expiry in logs), no public relationship getters
///         (spenders/_auditorList/policyMeta/boundPolicy/auditorMeta
///         removed), expiry/period/freeze state encrypted with FHE and
///         checked homomorphically in spend (frozen/expired settle
///         exactly zero with the same event shape instead of distinct
///         reverts). Metadata is minimized, NOT erased: transaction
///         existence, timing, contract, gas payer, calldata addresses
///         and ERC-7984 from/to remain public on BSC.
/// @notice Fix pass 2026-12-29: timelock now also covers the remaining
///         sensitive owner actions when enabled — clearBoundPolicy /
///         setBoundPolicy, unfreeze / unfreezeAll, grantAuditor /
///         grantAuditorScoped, removing or replacing an existing
///         guardian, and transferOwnership (queue + execute; freeze,
///         revoke, revokeAuditor and first-time guardian stay instant
///         as tightening/panic paths). Every queued action expires
///         QUEUE_EXECUTION_WINDOW after its eta and remembers who
///         queued it (reset/probe-cooldown queues included). The bound
///         nonce is monotonic per spender and is NOT reset when the
///         bound policy is cleared/re-set, so a bound router can never
///         wedge ahead of a reset-to-zero vault nonce. Policy/auditor
///         expiry and periodDuration are range-checked against uint64
///         before the encrypted cast (no silent truncation).
/// @notice v10 hardening: timelock also covers setPolicy/setPolicyWithPeriod
///         and withdraw (queue + execute; freeze/freezeAll stay instant),
///         probe cooldown configurable up to 7 days and shortening it is
///         timelocked when a timelock is enabled, plain revokeAuditor now
///         auto-rotates the scoped policy handles (same as
///         revokeAuditorAndRotate), updateCaps rotates the spent handle,
///         queued actions remember who queued them (a new owner cannot
///         blind-execute amounts queued by the previous owner), and
///         redundant FHE.allow calls are skipped (intermediate period-reset
///         handle; unchanged balance handle on policy-only changes).
/// @notice v9 hardening: opt-in timelock for global-cap changes,
///         global-spent reset and cap updates (queue + execute after
///         delay; first global cap stays immediate so factory vaults can
///         bootstrap), per-spender probe cooldown (rate-limits the
///         binary pass/fail oracle; applies to every spend attempt),
///         auditor revoke-and-rotate (new caps/spent handles not shared
///         with the revoked auditor; old snapshots stay decryptable —
///         FHE ACL cannot un-grant), scoped auditor sharing with a
///         single balance-handle fetch per spend/policy (gas).
/// @notice v8 hardening: bound spends (initiator/recipient/deadline/nonce),
///         updateCaps preserving spent, paginated ownership refresh,
///         scoped auditors (balance opt-in), _guardian freeze only for
///         active spenders, mandatory global cap for factory vaults,
///         lastWithdrawn accounting, unified expiry boundary (>= expiry
///         is expired everywhere), minimum period duration.
/// @notice v7 additions: deployable per-user via BlindGuardFactory
///         (constructor takes an explicit owner), an optional encrypted
///         GLOBAL cap across all spenders, optional time-based period
///         reset per policy, two-step ownership transfer, and a
///         freeze-only _guardian role.
contract BlindGuard is ZamaMultiChainConfig {
    /// @notice The ERC-7984 confidential token this vault settles in.
    IERC7984 public immutable token;
    /// @notice Vault owner. Not immutable since v7: two-step transfer
    ///         (transferOwnership + acceptOwnership).
    address public owner;
    /// @notice Pending owner in a two-step transfer; zero when none.
    ///         A pending owner has NO powers until it accepts.
    address private _pendingOwner;
    /// @notice Freeze-only _guardian (v7): may freeze/freezeAll, nothing
    ///         else — no unfreeze, withdraw, policy or role management.
    ///         Zero when unset. Cleared on ownership transfer.
    address private _guardian;
    ebool private _frozenAllEnc;
    /// @notice v8: when true (factory-created vaults), setPolicy reverts
    ///         until an encrypted global cap is set. Direct deployments
    ///         may opt out explicitly in the constructor.
    bool public immutable globalCapRequired;
    /// @notice v9 opt-in timelock delay (seconds, 0 = disabled). Once
    ///         enabled it can only be increased, never shortened/removed.
    uint256 public timelockDelay;
    /// @notice v9 per-spender minimum seconds between spend attempts
    ///         (0 = disabled). Rate-limits probing; also delays legit
    ///         spends, so set deliberately (max 1 day).
    uint256 public probeCooldown;
    /// @notice v10: probe cooldown may be configured up to 7 days
    ///         (v9 capped it at 1 day). Lengthening is instant;
    ///         shortening/disabling is timelocked when timelock is on.
    uint256 public constant MAX_PROBE_COOLDOWN = 7 days;
    euint64 private _pendingGlobalCap;
    uint256 public pendingGlobalCapEta;
    address private _pendingGlobalCapQueuedBy;
    uint256 public pendingResetEta;
    address private _pendingResetQueuedBy;
    uint256 public pendingProbeCooldown;
    uint256 public pendingProbeCooldownEta;
    address private _pendingProbeCooldownQueuedBy;
    /// @notice Queued timelock actions must execute within this window
    ///         after their eta; afterwards they expire and must be
    ///         re-queued (a stale approval cannot fire months later).
    uint256 internal constant QUEUE_EXECUTION_WINDOW = 7 days;
    /// @dev Queued sensitive plaintext actions (fix pass), stored as a
    ///      hash commitment only: keccak256(abi.encode(kind,a,b,c,
    ///      expiry,flag)) -> {queuedBy, eta}. Execute resubmits the
    ///      exact parameters; a mismatch finds no queue entry. This
    ///      keeps BlindGuard (embedded in the factory creation code)
    ///      under the EIP-170 size limit.
    struct QueuedAction { address queuedBy; uint64 eta; }
    mapping(bytes32 => QueuedAction) private _queuedActions;
    uint8 private constant _ACT_CLEAR_BOUND = 1;
    // kind 2 reserved (was setBoundPolicy; see setBoundPolicy gate)
    uint8 private constant _ACT_UNFREEZE = 3;
    uint8 private constant _ACT_UNFREEZE_ALL = 4;
    uint8 private constant _ACT_GRANT_AUDITOR = 5;
    uint8 private constant _ACT_SET_GUARDIAN = 6;
    uint8 private constant _ACT_TRANSFER_OWNER = 7;
    /// @dev True when the pending-owner nomination was made with no
    ///      timelock or executed through the timelock queue. A
    ///      nomination made before the timelock was enabled cannot be
    ///      accepted until re-nominated through the queue.
    bool private _pendingOwnerTimelockCleared;
    struct PendingCaps { euint64 capPerTx; euint64 capPeriod; uint256 eta; bool exists; address queuedBy; }
    mapping(address => PendingCaps) private _pendingCaps;
    struct PendingPolicy {
        euint64 capPerTx; euint64 capPeriod; uint256 expiry;
        uint256 periodDuration; uint256 eta; bool exists; address queuedBy;
    }
    mapping(address => PendingPolicy) private _pendingPolicies;
    struct PendingWithdraw { euint64 amount; uint256 eta; bool exists; address queuedBy; }
    PendingWithdraw private _pendingWithdraw;
    // v10 FHE.allow gas cache: balance handle last shared with owner /
    // each auditor via a policy-only change (balance unchanged there).
    // Only ever set AFTER a successful FHE.allow of that exact handle,
    // and ACL grants cannot be un-granted, so skipping a repeat allow
    // of the same handle to the same address is safe. Spend/withdraw
    // change the balance handle, so the cache simply misses next time.
    bytes32 private _balanceSharedToOwnerHandle;
    mapping(address => bytes32) private _balanceSharedToAuditorHandle;
    euint64 private _lastWithdrawn;

    /// @notice Encrypted global cap across ALL spenders (v7). Unset
    ///         (uninitialized handle) = no global limit, v6 behaviour.
    ///         Owner-decryptable only; deliberately NOT shared with
    ///         auditors (their scope stays per-spender caps/spent).
    euint64 private _globalCap;
    /// @notice Encrypted cumulative gross outflow through requestSpend
    ///         since deployment / last resetGlobalSpent. Tracked whether
    ///         or not a global cap is set, so setting a cap later counts
    ///         past policy spends against it. Owner withdraw does NOT
    ///         count (it bypasses policy, like per-spender spent).
    euint64 private _globalSpent;
    bool private _locked; // reentrancy mutex: spend/withdraw AND all
    // management functions (phase 9: token callback must not drive
    // owner-contract execute() into freeze/setPolicy/... mid-spend)

    struct Policy {
        bool active;
        ebool frozenEnc; // v11 encrypted freeze flag
        euint64 freezeReasonEnc; // v13 encrypted reason code
        euint64 freezeUntilEnc; // v13 encrypted auto-unfreeze time, 0 = manual
        bool freezeManual; // v13 plain freeze() overrides sealed schedule
        euint64 expiryEnc; // v11 encrypted expiry (unix seconds)
        euint64 capPerTx; // encrypted
        euint64 capPeriod; // encrypted
        euint64 spent; // encrypted cumulative
        ebool lastResult; // pass/fail of last attempt, owner+spender decrypt
        euint64 lastTransferred; // actual token amount moved, owner+spender
        euint64 periodDurationEnc; // v11 encrypted, 0 = no auto-reset
        euint64 periodStartEnc; // v11 encrypted window start
        // v8 bound-spend binding (plaintext routing metadata):
        bool bound; // if true, legacy requestSpend reverts
        address boundInitiator; // only initiator the spender may act for
        address boundRecipient; // funds settle here, not to spender
        uint256 boundNonce; // next expected nonce (replay protection)
        uint256 lastSpendAt; // v9 probe-cooldown timestamp (plaintext)
        // v14 silent duress (all encrypted):
        euint64 normalCodeEnc; // allowThis only, nobody can decrypt
        euint64 duressCodeEnc; // allowThis only, nobody can decrypt
        euint64 decoyBudgetEnc; // total duress budget, owner decrypt
        euint64 decoySpentEnc; // cumulative decoy settled, owner decrypt
        euint64 duressAlertEnc; // alert counter, guardian+owner decrypt
    }

    mapping(address => Policy) private _policies;
    mapping(address => bool) private _everSpender;
    address[] private _spenders;

    /// @notice Auditor selective disclosure: READ-ONLY decrypt access to the
    ///         vault balance and a spender's caps/spent. An auditor can
    ///         never move funds, set policy, freeze or withdraw.
    /// @dev FHE ACL reality, stated honestly: `FHE.allow` grants on an
    ///      existing ciphertext handle CANNOT be un-granted onchain.
    ///      Revocation/expiry therefore stop FUTURE handles from being
    ///      shared (every spend/re-policy/withdraw creates new handles,
    ///      shared only with auditors active and unexpired at that
    ///      moment); handles already granted stay decryptable by that
    ///      auditor forever. Grant accordingly — short expiries, and
    ///      re-policy after revoking to rotate caps/spent handles.
    struct Auditor {
        bool active;
        uint256 expiry; // plaintext
        address spender; // policy scope (caps/spent of this spender)
        bool includeBalance; // v8: whole-vault balance is opt-in only
    }

    uint256 public constant MAX_AUDITORS = 3;
    mapping(address => Auditor) private _auditors;
    address[] private _auditorList;

    /// @notice v11: the ONLY application event. Identical shape for
    ///         policy/freeze/auditor/queue/spend/withdraw/ownership.
    event Activity(uint256 timestamp);

    error NotOwner();
    error NoPolicy();
    error PolicyFrozen();
    error PolicyExpired();
    error ZeroToken();
    error ZeroSpender();
    error InvalidExpiry();
    error ZeroAuditor();
    error AuditorIsOwner();
    error TooManyAuditors();
    error NoAuditor();
    error InvalidToken();
    error InvalidSpender();
    error InvalidAuditor();
    error AuditorIsSpender();
    error SpenderIsAuditor();
    error Reentrant();
    error EmptyProof();
    error InvalidOwner();
    error NotPendingOwner();
    error InvalidGuardian();
    error NotOwnerOrGuardian();
    error InvalidPeriod();
    error GlobalCapRequired();
    error BoundPolicyRequired();
    error BoundMismatch();
    error DeadlinePassed();
    error BadNonce();
    error NotActiveSpender();
    error TimelockRequired();
    error TimelockNotReady();
    error NoQueuedAction();
    error InvalidTimelock();
    error CooldownActive();
    error StaleQueuedAction();
    error QueuedActionExpired();
    error InvalidActionKind();

    /// @param token_ ERC-7984 token (6 decimals) this vault settles in.
    /// @param owner_ Vault owner; address(0) means msg.sender (direct
    ///        deployment). BlindGuardFactory passes the creating user,
    ///        so the factory itself never owns or controls the vault.
    constructor(address token_, address owner_, address _guardian_, bool requireGlobalCap_) {
        if (token_ == address(0)) revert ZeroToken();
        // Deployment safety: wiring a non-ERC-7984 token would brick the
        // vault (funds shielded in could never settle out). Require the
        // ERC-165 ERC-7984 interface id, verified live on cUSDCMock.
        try IERC165(token_).supportsInterface(0x4958f2a4) returns (bool ok) {
            if (!ok) revert InvalidToken();
        } catch {
            revert InvalidToken();
        }
        // Decimals fail-open guard (phase 8): frontend/policy amounts are
        // scaled for 6 decimals; wiring e.g. a 2-decimals token would
        // silently make caps 10,000x larger than intended.
        try IERC7984(token_).decimals() returns (uint8 dec) {
            if (dec != 6) revert InvalidToken();
        } catch {
            revert InvalidToken();
        }
        token = IERC7984(token_);
        address ownerAddr = owner_ == address(0) ? msg.sender : owner_;
        // Owner must be able to act: not the token, not the vault itself.
        if (ownerAddr == token_ || ownerAddr == address(this)) revert InvalidOwner();
        owner = ownerAddr;
        if (_guardian_ != address(0)) {
            if (_guardian_ == ownerAddr || _guardian_ == token_ || _guardian_ == address(this)) {
                revert InvalidGuardian();
            }
            _guardian = _guardian_;
        }
        globalCapRequired = requireGlobalCap_;
        _frozenAllEnc = FHE.asEbool(false);
        _allowToOwner(_frozenAllEnc);
        _lastWithdrawn = FHE.asEuint64(uint64(0));
        _allowToOwner(_lastWithdrawn);
        // Global spent starts at encrypted zero so it is owner-decryptable
        // and cumulative from deployment, cap or no cap.
        _globalSpent = FHE.asEuint64(uint64(0));
        _allowToOwner(_globalSpent);
    }

    modifier nonReentrant() {
        if (_locked) revert Reentrant();
        _locked = true;
        _;
        _locked = false;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @dev Freeze paths only: owner or the freeze-only _guardian.
    modifier onlyOwnerOrGuardian() {
        if (msg.sender != owner && msg.sender != _guardian) revert NotOwnerOrGuardian();
        _;
    }

    /// @dev v10 size/gas: one shared allowThis+allow(owner) sequence.
    function _allowToOwner(euint64 handle) internal {
        FHE.allowThis(handle);
        FHE.allow(handle, owner);
    }

    function _allowToOwner(ebool handle) internal {
        FHE.allowThis(handle);
        FHE.allow(handle, owner);
    }

    /// @dev v10: shared queued-action gate (exists/ready/stale-owner).
    function _checkQueued(uint256 eta, address queuedBy) internal view {
        if (eta == 0) revert NoQueuedAction();
        if (block.timestamp < eta) revert TimelockNotReady();
        if (block.timestamp > eta + QUEUE_EXECUTION_WINDOW) revert QueuedActionExpired();
        if (queuedBy != owner) revert StaleQueuedAction();
    }

    /// @notice Create/replace an encrypted spending policy for a router/spender.
    /// @dev Fund the vault by shielding into it: wrap USDCMock with
    ///      `cUSDCMock.wrap(address(blindGuard), amount)` or
    ///      `confidentialTransfer` cUSDCMock to this contract.
    /// @notice Legacy v6 entry point: no time-based period reset
    ///         (periodDuration = 0); spent resets only on re-policy.
    /// @dev Kept as its own function rather than an overload so existing
    ///      ABI consumers (frontend, viem write-by-name) keep resolving
    ///      `setPolicy` unambiguously.
    function setPolicy(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof,
        uint256 expiry
    ) external onlyOwner nonReentrant {
        if (timelockDelay > 0) revert TimelockRequired(); // v10: queueSetPolicy
        _setPolicy(spender, capPerTxInput, capPerTxProof, capPeriodInput, capPeriodProof, expiry, 0);
    }

    /// @notice v7: like setPolicy, plus a time-based period. Once
    ///         `periodDuration` seconds have elapsed since the current
    ///         window start, the next requestSpend lazily resets the
    ///         encrypted spent to zero and advances the window
    ///         (anchored: by whole multiples of periodDuration, so the
    ///         schedule does not drift with spender activity).
    function setPolicyWithPeriod(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof,
        uint256 expiry,
        uint256 periodDuration
    ) external onlyOwner nonReentrant {
        if (timelockDelay > 0) revert TimelockRequired(); // v10: queueSetPolicyWithPeriod
        if (periodDuration < 3600) revert InvalidPeriod(); // v8: min 1h period
        _setPolicy(
            spender, capPerTxInput, capPerTxProof, capPeriodInput, capPeriodProof, expiry, periodDuration
        );
    }

    function _setPolicy(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof,
        uint256 expiry,
        uint256 periodDuration
    ) internal {
        // Phase 9: empty proof = handle reuse (FHE.fromExternal accepts an
        // ACL-allowed existing handle with no proof). Legitimate SDK flows
        // always send a non-empty input proof; require one for every input.
        if (capPerTxProof.length == 0 || capPeriodProof.length == 0) revert EmptyProof();
        _applyPolicy(
            spender,
            FHE.fromExternal(capPerTxInput, capPerTxProof),
            FHE.fromExternal(capPeriodInput, capPeriodProof),
            expiry,
            periodDuration,
            false
        );
    }

    /// @dev Shared policy application for direct setPolicy and queued
    ///      (timelocked) execution. `capsPreAllowed` = cap handles were
    ///      already allowThis+allow(owner) when queued, so repeating
    ///      those FHE.allow calls at execute time is skipped (v10 gas).
    ///      Re-policy creates fresh cap/spent/result handles and shares
    ///      them only with auditors active at this moment — that is the
    ///      automatic handle rotation on re-policy (v10): a revoked or
    ///      expired auditor never receives the new handles.
    function _applyPolicy(
        address spender,
        euint64 capPerTx,
        euint64 capPeriod,
        uint256 expiry,
        uint256 periodDuration,
        bool capsPreAllowed
    ) internal {
        if (spender == address(0)) revert ZeroSpender();
        if (spender == address(token) || spender == address(this) || spender == owner) revert InvalidSpender();
        // Role separation (v7): the freeze-only _guardian must never also
        // be a spender it could freeze/unfreeze around its own spends.
        if (spender == _guardian) revert InvalidSpender();
        // Role separation: an active auditor can decrypt caps, so it must
        // never also be able to spend against them.
        Auditor storage aud = _auditors[spender];
        if (aud.active) revert SpenderIsAuditor();
        if (expiry <= block.timestamp) revert InvalidExpiry();
        // Fix pass: expiry/period are stored as encrypted uint64; reject
        // values that would silently truncate in the cast below.
        if (expiry > type(uint64).max) revert InvalidExpiry();
        if (periodDuration > type(uint64).max) revert InvalidPeriod();
        if (periodDuration != 0 && periodDuration < 3600) revert InvalidPeriod();
        if (globalCapRequired && !FHE.isInitialized(_globalCap)) revert GlobalCapRequired();
        Policy storage p = _policies[spender];
        if (!_everSpender[spender]) {
            _everSpender[spender] = true;
            _spenders.push(spender);
        }
        // Phase 9: setPolicy NEVER clears `frozen` — not for a pre-emptive
        // freeze (phase 8), not on re-policy, not after revoke. Lowering
        // caps while frozen must not silently unfreeze a spender an
        // attacker can back-run; the owner unfreezes explicitly. Spent
        // still resets (new period) and freezeAll is unaffected.
        p.active = true;
        p.expiryEnc = FHE.asEuint64(uint64(expiry));
        p.periodDurationEnc = FHE.asEuint64(uint64(periodDuration));
        p.periodStartEnc = FHE.asEuint64(uint64(block.timestamp));
        _allowToOwner(p.expiryEnc);
        _allowToOwner(p.periodDurationEnc);
        _allowToOwner(p.periodStartEnc);
        if (!FHE.isInitialized(p.frozenEnc)) {
            p.frozenEnc = FHE.asEbool(false);
            _allowToOwner(p.frozenEnc);
        }
        // v14: reason/until always initialized so a duress spend can
        // sealed-freeze via FHE.select in constant shape.
        if (!FHE.isInitialized(p.freezeReasonEnc)) {
            p.freezeReasonEnc = FHE.asEuint64(uint64(0));
            _allowToOwner(p.freezeReasonEnc);
            p.freezeUntilEnc = FHE.asEuint64(uint64(0));
            _allowToOwner(p.freezeUntilEnc);
        }
        p.capPerTx = capPerTx;
        p.capPeriod = capPeriod;
        p.spent = FHE.asEuint64(uint64(0));
        if (!capsPreAllowed) {
            _allowToOwner(p.capPerTx);
        _allowToOwner(p.capPeriod);
        }
        _allowToOwner(p.spent);
        // Clear stale result from any previous policy period.
        p.lastResult = FHE.asEbool(false);
        p.lastTransferred = FHE.asEuint64(uint64(0));
        // v14: result/actual amount are owner-decrypt only. The
        // spender (possibly coerced or compromised) gets no grant.
        _allowToOwner(p.lastResult);
        _allowToOwner(p.lastTransferred);
        _shareAfterPolicy(spender); // new handles: active auditors only
        emit Activity(block.timestamp);
    }

    /// @notice v8: change caps WITHOUT resetting spent or periodStart.
    ///         Tightening caps mid-period no longer re-arms a fresh
    ///         budget. Expiry/period/binding unchanged.
    function updateCaps(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof
    ) external onlyOwner nonReentrant {
        if (timelockDelay > 0) revert TimelockRequired();
        _updateCaps(spender, capPerTxInput, capPerTxProof, capPeriodInput, capPeriodProof);
    }

    function _updateCaps(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof
    ) internal {
        if (capPerTxProof.length == 0 || capPeriodProof.length == 0) revert EmptyProof();
        Policy storage p = _policies[spender];
        if (!p.active) revert NoPolicy();
        p.capPerTx = FHE.fromExternal(capPerTxInput, capPerTxProof);
        p.capPeriod = FHE.fromExternal(capPeriodInput, capPeriodProof);
        _allowToOwner(p.capPerTx);
        _allowToOwner(p.capPeriod);
        _rotateSpentHandle(spender); // v10: spent handle rotates too
        _shareAfterPolicy(spender);
        emit Activity(block.timestamp);
    }

    /// @notice v8: bind a spender (e.g. a router contract) to one
    ///         initiator + recipient. Bound spenders can ONLY spend via
    ///         requestSpendBound with matching initiator/recipient, a
    ///         future deadline and the exact next nonce; funds settle
    ///         to the recipient. Whitelisting a generic multicall then
    ///         no longer lets strangers pull: they cannot forge the
    ///         bound initiator check inside the router sample, and any
    ///         direct legacy requestSpend reverts.
    function setBoundPolicy(address spender, address initiator, address recipient)
        external
        onlyOwner
        nonReentrant
    {
        // Fix pass: REPLACING an existing binding redirects where
        // funds settle, so under a timelock it must first clear the
        // old binding through the queue (kind 1), then set the new
        // one. A first-time bind stays instant: an unbound spender
        // could already spend to itself, and a bound router only
        // passes its immutable initiator/recipient, so a first bind
        // cannot redirect funds beyond the existing policy caps.
        if (timelockDelay > 0 && _policies[spender].bound) revert TimelockRequired();
        _setBoundPolicy(spender, initiator, recipient);
    }

    function _setBoundPolicy(address spender, address initiator, address recipient) internal {
        Policy storage p = _policies[spender];
        if (!p.active) revert NoPolicy();
        if (initiator == address(0) || recipient == address(0)) revert BoundMismatch();
        if (recipient == address(token) || recipient == address(this)) revert BoundMismatch();
        p.bound = true;
        p.boundInitiator = initiator;
        p.boundRecipient = recipient;
        // Fix pass: boundNonce is deliberately NOT reset. It is
        // monotonic per spender for the life of the vault; resetting
        // it on clear/re-bind wedged a bound router (whose own nonce
        // only moves forward) permanently ahead of the vault.
        emit Activity(block.timestamp);
    }

    function clearBoundPolicy(address spender) external onlyOwner nonReentrant {
        // Fix pass: unbinding re-opens the legacy requestSpend path,
        // so it must wait out the timelock when one is enabled.
        if (timelockDelay > 0) revert TimelockRequired();
        _clearBoundPolicy(spender);
    }

    function _clearBoundPolicy(address spender) internal {
        Policy storage p = _policies[spender];
        p.bound = false;
        p.boundInitiator = address(0);
        p.boundRecipient = address(0);
        // boundNonce intentionally preserved (monotonic, see above).
        emit Activity(block.timestamp);
    }

    /// @notice Set/replace the encrypted GLOBAL cap: cumulative policy
    ///         outflow across ALL spenders may not exceed it. Checked
    ///         homomorphically in requestSpend alongside per-spender caps.
    /// @dev Does NOT reset globalSpent: raising the cap extends the same
    ///      cumulative budget, lowering it below globalSpent blocks all
    ///      further positive spends (fail-closed) until the owner raises
    ///      it or calls resetGlobalSpent. Setting an encrypted zero is a
    ///      soft freeze of positive spends. There is no "unset": once
    ///      set, raise the cap to effectively disable it. Owner-only
    ///      decrypt; auditors are not given global handles.
    function setGlobalCap(externalEuint64 capInput, bytes calldata capProof)
        external
        onlyOwner
        nonReentrant
    {
        if (capProof.length == 0) revert EmptyProof(); // phase 9: no handle reuse
        // v9: first cap immediate (bootstrap); changes timelocked if enabled.
        if (timelockDelay > 0 && FHE.isInitialized(_globalCap)) revert TimelockRequired();
        _globalCap = FHE.fromExternal(capInput, capProof);
        _allowToOwner(_globalCap);
        emit Activity(block.timestamp);
    }

    /// @notice Start a new global budget epoch: encrypted globalSpent
    ///         back to zero. Explicit and owner-only, so a cap change
    ///         never silently re-arms the full budget.
    function resetGlobalSpent() external onlyOwner nonReentrant {
        if (timelockDelay > 0) revert TimelockRequired();
        _resetGlobalSpent();
    }

    function _resetGlobalSpent() internal {
        _globalSpent = FHE.asEuint64(uint64(0));
        _allowToOwner(_globalSpent);
        emit Activity(block.timestamp);
    }

    // --- v9: timelock queue + probe cooldown ---------------------------
    /// @notice Enable/increase the timelock. Irreversible by design:
    ///         delay must exceed the current one (1h..30d). Applies to
    ///         global-cap CHANGES, global-spent reset, updateCaps,
    ///         and (v10) setPolicy/setPolicyWithPeriod, withdraw, and
    ///         shortening the probe cooldown. Freeze/freezeAll/revoke stay
    ///         instant (panic path must never wait). Bootstrap order:
    ///         set the first global cap + policies BEFORE enabling the
    ///         timelock, or queue them like everything else.
    function enableTimelock(uint256 delay) external onlyOwner nonReentrant {
        if (delay < 3600 || delay > 30 days || delay <= timelockDelay) revert InvalidTimelock();
        timelockDelay = delay;
        emit Activity(block.timestamp);
    }

    /// @notice Set the probe cooldown (0..7 days, v10). Lengthening is
    ///         instant (tightening). Shortening/disabling while a
    ///         timelock is enabled must go through queueProbeCooldown,
    ///         so a compromised owner key cannot instantly re-open
    ///         fast binary-oracle probing.
    function setProbeCooldown(uint256 cooldown) external onlyOwner nonReentrant {
        if (cooldown > MAX_PROBE_COOLDOWN) revert InvalidTimelock();
        if (timelockDelay > 0 && cooldown < probeCooldown) revert TimelockRequired();
        probeCooldown = cooldown;
        emit Activity(block.timestamp);
    }

    function queueProbeCooldown(uint256 cooldown) external onlyOwner nonReentrant {
        if (cooldown > MAX_PROBE_COOLDOWN) revert InvalidTimelock();
        pendingProbeCooldown = cooldown;
        pendingProbeCooldownEta = block.timestamp + timelockDelay;
        _pendingProbeCooldownQueuedBy = owner;
        emit Activity(block.timestamp);
    }

    function executeQueuedProbeCooldown() external onlyOwner nonReentrant {
        _checkQueued(pendingProbeCooldownEta, _pendingProbeCooldownQueuedBy);
        probeCooldown = pendingProbeCooldown;
        pendingProbeCooldownEta = 0;
        emit Activity(block.timestamp);
    }

    /// @notice v10: queue a setPolicy (legacy, no period) for execution
    ///         after the timelock delay. Expiry must outlive the delay.
    function queueSetPolicy(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof,
        uint256 expiry
    ) external onlyOwner nonReentrant {
        _queuePolicy(spender, capPerTxInput, capPerTxProof, capPeriodInput, capPeriodProof, expiry, 0);
    }

    function queueSetPolicyWithPeriod(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof,
        uint256 expiry,
        uint256 periodDuration
    ) external onlyOwner nonReentrant {
        if (periodDuration < 3600) revert InvalidPeriod();
        _queuePolicy(spender, capPerTxInput, capPerTxProof, capPeriodInput, capPeriodProof, expiry, periodDuration);
    }

    function _queuePolicy(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof,
        uint256 expiry,
        uint256 periodDuration
    ) internal {
        if (capPerTxProof.length == 0 || capPeriodProof.length == 0) revert EmptyProof();
        if (spender == address(0)) revert ZeroSpender();
        uint256 eta = block.timestamp + timelockDelay;
        if (expiry <= eta) revert InvalidExpiry();
        if (expiry > type(uint64).max) revert InvalidExpiry();
        if (periodDuration > type(uint64).max) revert InvalidPeriod();
        PendingPolicy storage pp = _pendingPolicies[spender];
        pp.capPerTx = FHE.fromExternal(capPerTxInput, capPerTxProof);
        pp.capPeriod = FHE.fromExternal(capPeriodInput, capPeriodProof);
        _allowToOwner(pp.capPerTx);
        _allowToOwner(pp.capPeriod);
        pp.expiry = expiry;
        pp.periodDuration = periodDuration;
        pp.eta = eta;
        pp.exists = true;
        pp.queuedBy = owner;
        emit Activity(block.timestamp);
    }

    function executeQueuedSetPolicy(address spender) external onlyOwner nonReentrant {
        PendingPolicy storage pp = _pendingPolicies[spender];
        _checkQueued(pp.exists ? pp.eta : 0, pp.queuedBy);
        euint64 queuedCapPerTx = pp.capPerTx;
        euint64 queuedCapPeriod = pp.capPeriod;
        uint256 expiry = pp.expiry;
        uint256 periodDuration = pp.periodDuration;
        pp.exists = false;
        pp.eta = 0;
        // Full _applyPolicy validation runs at execute time (roles,
        // expiry, global-cap requirement may have changed since queue).
        _applyPolicy(spender, queuedCapPerTx, queuedCapPeriod, expiry, periodDuration, true);
    }

    function pendingPolicyEta(address spender) external view returns (uint256) {
        return _pendingPolicies[spender].exists ? _pendingPolicies[spender].eta : 0;
    }

    /// @notice v10: queue a withdraw for execution after the timelock.
    ///         The encrypted amount is owner-decryptable while queued.
    function queueWithdraw(externalEuint64 input, bytes calldata proof) external onlyOwner nonReentrant {
        if (proof.length == 0) revert EmptyProof();
        _pendingWithdraw.amount = FHE.fromExternal(input, proof);
        _allowToOwner(_pendingWithdraw.amount);
        _pendingWithdraw.eta = block.timestamp + timelockDelay;
        _pendingWithdraw.exists = true;
        _pendingWithdraw.queuedBy = owner;
        emit Activity(block.timestamp);
    }

    function executeQueuedWithdraw() external onlyOwner nonReentrant {
        _checkQueued(_pendingWithdraw.exists ? _pendingWithdraw.eta : 0, _pendingWithdraw.queuedBy);
        euint64 amount = _pendingWithdraw.amount;
        _pendingWithdraw.exists = false;
        _pendingWithdraw.eta = 0;
        _withdraw(amount);
    }

    function pendingWithdrawEta() external view returns (uint256) {
        return _pendingWithdraw.exists ? _pendingWithdraw.eta : 0;
    }

    function queueGlobalCap(externalEuint64 capInput, bytes calldata capProof)
        external onlyOwner nonReentrant
    {
        if (capProof.length == 0) revert EmptyProof();
        _pendingGlobalCap = FHE.fromExternal(capInput, capProof);
        _allowToOwner(_pendingGlobalCap);
        pendingGlobalCapEta = block.timestamp + timelockDelay;
        _pendingGlobalCapQueuedBy = owner;
        emit Activity(block.timestamp);
    }

    function executeQueuedGlobalCap() external onlyOwner nonReentrant {
        _checkQueued(pendingGlobalCapEta, _pendingGlobalCapQueuedBy);
        _globalCap = _pendingGlobalCap;
        pendingGlobalCapEta = 0;
        emit Activity(block.timestamp);
    }

    function queueResetGlobalSpent() external onlyOwner nonReentrant {
        pendingResetEta = block.timestamp + timelockDelay;
        _pendingResetQueuedBy = owner;
        emit Activity(block.timestamp);
    }

    function executeQueuedReset() external onlyOwner nonReentrant {
        _checkQueued(pendingResetEta, _pendingResetQueuedBy);
        pendingResetEta = 0;
        _resetGlobalSpent();
    }

    function queueUpdateCaps(
        address spender,
        externalEuint64 capPerTxInput,
        bytes calldata capPerTxProof,
        externalEuint64 capPeriodInput,
        bytes calldata capPeriodProof
    ) external onlyOwner nonReentrant {
        if (capPerTxProof.length == 0 || capPeriodProof.length == 0) revert EmptyProof();
        if (!_policies[spender].active) revert NoPolicy();
        PendingCaps storage pc = _pendingCaps[spender];
        pc.capPerTx = FHE.fromExternal(capPerTxInput, capPerTxProof);
        pc.capPeriod = FHE.fromExternal(capPeriodInput, capPeriodProof);
        _allowToOwner(pc.capPerTx);
        _allowToOwner(pc.capPeriod);
        pc.eta = block.timestamp + timelockDelay;
        pc.exists = true;
        pc.queuedBy = owner;
        emit Activity(block.timestamp);
    }

    function executeQueuedUpdateCaps(address spender) external onlyOwner nonReentrant {
        PendingCaps storage pc = _pendingCaps[spender];
        _checkQueued(pc.exists ? pc.eta : 0, pc.queuedBy);
        Policy storage p = _policies[spender];
        if (!p.active) revert NoPolicy();
        p.capPerTx = pc.capPerTx;
        p.capPeriod = pc.capPeriod;
        pc.exists = false;
        pc.eta = 0;
        _rotateSpentHandle(spender); // v10
        _shareAfterPolicy(spender);
        emit Activity(block.timestamp);
    }

    function cancelQueuedActions(address spender) external onlyOwner nonReentrant {
        pendingGlobalCapEta = 0;
        pendingResetEta = 0;
        pendingProbeCooldownEta = 0;
        _pendingWithdraw.exists = false;
        _pendingWithdraw.eta = 0;
        if (spender != address(0)) {
            _pendingCaps[spender].exists = false;
            _pendingCaps[spender].eta = 0;
            _pendingPolicies[spender].exists = false;
            _pendingPolicies[spender].eta = 0;
        }
        emit Activity(block.timestamp);
    }

    // --- Fix pass: timelock queue for sensitive plaintext actions ----
    // Direct calls revert TimelockRequired while a timelock is enabled;
    // queue the action hash here, execute after the delay (and within
    // QUEUE_EXECUTION_WINDOW) resubmitting the exact parameters.
    // Freeze/freezeAll/revoke/revokeAuditor stay instant (panic path).
    // Hash-commitment storage instead of a named queue per action:
    // BlindGuard is embedded in BlindGuardFactory's creation code and
    // the factory must stay under the EIP-170 size limit.
    //
    // kind: 1 clearBoundPolicy   a=spender
    //       2 reserved           (re-binding: queue kind 1, then set)
    //       3 unfreeze           a=spender
    //       4 unfreezeAll        (a/b/c ignored, use address(0))
    //       5 grantAuditor       a=auditor b=spender expiry flag=includeBalance
    //       6 setGuardian        a=new guardian (0 = remove)
    //       7 transferOwnership  a=new owner (then acceptOwnership)
    // Unused fields must be zero/false at both queue and execute, or
    // the hash will not match. For kind 5 pick an expiry comfortably
    // beyond delay + execution window, or execute will revert
    // InvalidExpiry. Re-queueing the same hash restarts its delay.

    // actionHash = keccak256(abi.encode(kind, a, b, c, expiry, flag))
    // computed offchain by the owner/frontend (no onchain helper:
    // factory size limit). Cancel by re-queueing (restarts delay) or
    // letting the queue entry expire.
    function queueSensitiveAction(bytes32 actionHash) external onlyOwner nonReentrant {
        QueuedAction storage qa = _queuedActions[actionHash];
        qa.queuedBy = owner;
        qa.eta = uint64(block.timestamp + timelockDelay);
        emit Activity(block.timestamp);
    }

    function executeQueuedSensitiveAction(
        uint8 kind, address a, address b, address c, uint256 expiry, bool flag
    ) external onlyOwner nonReentrant {
        bytes32 actionHash = keccak256(abi.encode(kind, a, b, c, expiry, flag));
        QueuedAction memory qa = _queuedActions[actionHash];
        _checkQueued(qa.eta, qa.queuedBy);
        delete _queuedActions[actionHash];
        if (kind == _ACT_CLEAR_BOUND) _clearBoundPolicy(a);
        else if (kind == _ACT_UNFREEZE) _unfreeze(a);
        else if (kind == _ACT_UNFREEZE_ALL) _unfreezeAll();
        else if (kind == _ACT_GRANT_AUDITOR) _grantAuditor(a, b, expiry, flag);
        else if (kind == _ACT_SET_GUARDIAN) _setGuardian(a);
        else if (kind == _ACT_TRANSFER_OWNER) _transferOwnership(a, true);
        else revert InvalidActionKind();
    }
    // No eta getter for these queues (factory size limit): eta is
    // queue-block timestamp + timelockDelay, both public offchain.

    function pendingCapsEta(address spender) external view returns (uint256) {
        return _pendingCaps[spender].exists ? _pendingCaps[spender].eta : 0;
    }

    /// @dev Lazy period rollover, called at the start of requestSpend
    ///      (after plaintext revert checks). Reset is anchored: the
    ///      window advances by whole multiples of periodDuration.
    ///      Subtraction form avoids periodStart + duration overflow for
    ///      huge durations. Note the spent VIEW stays stale (previous
    ///      period) until the next requestSpend triggers this.
    function _maybeResetPeriod(Policy storage p, address spender) internal {
        spender; // v11: no period event / spender in logs
        if (!FHE.isInitialized(p.periodDurationEnc)) return;
        euint64 nowEnc = FHE.asEuint64(uint64(block.timestamp));
        euint64 elapsed = FHE.sub(nowEnc, p.periodStartEnc);
        ebool resetNeeded = FHE.and(
            FHE.ge(elapsed, p.periodDurationEnc),
            FHE.ne(p.periodDurationEnc, FHE.asEuint64(uint64(0)))
        );
        p.spent = FHE.select(resetNeeded, FHE.asEuint64(uint64(0)), p.spent);
        // v11: window re-anchors to the triggering spend (encrypted
        // anchored multiples would need encrypted division; drift is
        // documented and only ever delays the next reset).
        p.periodStartEnc = FHE.select(resetNeeded, nowEnc, p.periodStartEnc);
        FHE.allowThis(p.periodStartEnc);
        FHE.allow(p.periodStartEnc, owner);
    }

    /// @notice v14: configure silent duress for an active spender
    ///         policy. Codes are encrypted euint64 values compared on
    ///         ciphertext at spend time; they receive allowThis ONLY
    ///         (no decrypt grant to anyone, including the owner).
    ///         Use two different high-entropy codes: if both codes
    ///         are equal the duress path wins (fail-safe decoy +
    ///         freeze). decoyBudget is the TOTAL amount all duress
    ///         spends together may ever settle (not per transaction);
    ///         re-configuring codes/budget preserves decoySpent and
    ///         the alert counter, and unfreezing never resets them.
    ///         Configure before enabling a timelock is not required:
    ///         the owner can already withdraw everything, so this
    ///         adds no power beyond the owner key.
    function setDuressPolicy(
        address spender,
        externalEuint64 normalCodeInput,
        bytes calldata normalCodeProof,
        externalEuint64 duressCodeInput,
        bytes calldata duressCodeProof,
        externalEuint64 decoyBudgetInput,
        bytes calldata decoyBudgetProof
    ) external onlyOwner nonReentrant {
        if (normalCodeProof.length == 0 || duressCodeProof.length == 0 || decoyBudgetProof.length == 0) {
            revert EmptyProof();
        }
        Policy storage p = _policies[spender];
        if (!p.active) revert NoPolicy();
        p.normalCodeEnc = FHE.fromExternal(normalCodeInput, normalCodeProof);
        FHE.allowThis(p.normalCodeEnc); // nobody can decrypt the code
        p.duressCodeEnc = FHE.fromExternal(duressCodeInput, duressCodeProof);
        FHE.allowThis(p.duressCodeEnc); // nobody can decrypt the code
        p.decoyBudgetEnc = FHE.fromExternal(decoyBudgetInput, decoyBudgetProof);
        _allowToOwner(p.decoyBudgetEnc);
        if (!FHE.isInitialized(p.decoySpentEnc)) {
            // Distinct operations, not asEuint64(0) twice: trivial
            // encryptions (and identical operations) of the same
            // value share one handle, so an alert grant would also
            // decrypt the decoy-spent handle. sub(1,1) vs add(0,0)
            // give separate handles and separate ACLs.
            p.decoySpentEnc = FHE.sub(FHE.asEuint64(uint64(1)), FHE.asEuint64(uint64(1)));
            _allowToOwner(p.decoySpentEnc);
            p.duressAlertEnc = FHE.add(FHE.asEuint64(uint64(0)), FHE.asEuint64(uint64(0)));
            _allowToOwner(p.duressAlertEnc);
            if (_guardian != address(0)) FHE.allow(p.duressAlertEnc, _guardian);
        }
        emit Activity(block.timestamp);
    }

    /// @notice Router/spender requests a spend of an encrypted amount, paid
    ///         to itself in the vault's ERC-7984 token if policy allows.
    /// @dev All limit checks are homomorphic. The settled amount is
    ///      `FHE.select(ok, amount, 0)`, so a failed check settles a real
    ///      confidential transfer of exactly zero and leaks nothing beyond
    ///      the binary result. The event is identical for pass and block.
    function requestSpend(externalEuint64 input, bytes calldata proof) external nonReentrant {
        Policy storage p = _policies[msg.sender];
        if (p.bound) revert BoundPolicyRequired(); // v8: no legacy bypass
        _spend(input, proof, msg.sender, externalEuint64.wrap(bytes32(0)), proof, false);
    }

    /// @notice v14: THE spend function once duress is configured.
    ///         Normal and duress codes both enter here, in the same
    ///         wallet, with the same shape and the same generic
    ///         Activity event; only the encrypted code differs.
    function requestSpendWithCode(
        externalEuint64 input,
        bytes calldata proof,
        externalEuint64 codeInput,
        bytes calldata codeProof
    ) external nonReentrant {
        Policy storage p = _policies[msg.sender];
        if (p.bound) revert BoundPolicyRequired();
        _spend(input, proof, msg.sender, codeInput, codeProof, true);
    }

    /// @notice v8 bound spend: spender contract calls with the initiator
    ///         it acts for, the recipient, deadline and nonce. All must
    ///         match the owner-set binding; nonce increments on every
    ///         accepted call (pass or encrypted block), so a captured
    ///         call cannot replay.
    function requestSpendBound(
        externalEuint64 input,
        bytes calldata proof,
        address initiator,
        address recipient,
        uint256 deadline,
        uint256 nonce
    ) external nonReentrant {
        Policy storage p = _policies[msg.sender];
        if (!p.bound) revert BoundMismatch();
        if (initiator != p.boundInitiator || recipient != p.boundRecipient) revert BoundMismatch();
        if (block.timestamp > deadline) revert DeadlinePassed();
        if (nonce != p.boundNonce) revert BadNonce();
        p.boundNonce = nonce + 1;
        _spend(input, proof, recipient, externalEuint64.wrap(bytes32(0)), proof, false);
    }

    /// @notice v14 bound spend with code (normal or duress, same
    ///         entry point). Code proof userAddress = spender/router.
    function requestSpendBoundWithCode(
        externalEuint64 input,
        bytes calldata proof,
        externalEuint64 codeInput,
        bytes calldata codeProof,
        address initiator,
        address recipient,
        uint256 deadline,
        uint256 nonce
    ) external nonReentrant {
        Policy storage p = _policies[msg.sender];
        if (!p.bound) revert BoundMismatch();
        if (initiator != p.boundInitiator || recipient != p.boundRecipient) revert BoundMismatch();
        if (block.timestamp > deadline) revert DeadlinePassed();
        if (nonce != p.boundNonce) revert BadNonce();
        p.boundNonce = nonce + 1;
        _spend(input, proof, recipient, codeInput, codeProof, true);
    }

    function _spend(
        externalEuint64 input,
        bytes calldata proof,
        address payee,
        externalEuint64 codeInput,
        bytes calldata codeProof,
        bool hasCode
    ) internal {
        Policy storage p = _policies[msg.sender];
        if (!p.active) revert NoPolicy();
        if (proof.length == 0) revert EmptyProof(); // phase 9: no handle reuse
        if (hasCode && codeProof.length == 0) revert EmptyProof();
        // v9 probe cooldown: every accepted attempt (pass or encrypted
        // block) starts the clock, bounding binary-oracle probing rate.
        if (probeCooldown > 0 && p.lastSpendAt != 0
            && block.timestamp < p.lastSpendAt + probeCooldown) revert CooldownActive();
        p.lastSpendAt = block.timestamp;
        _maybeResetPeriod(p, msg.sender); // v7 lazy period rollover

        euint64 amount = FHE.fromExternal(input, proof);
        // v11 constant-shape: frozen / frozenAll / expired are encrypted
        // checks folded into `ok`; they settle exactly zero with the
        // same Activity event as any cap block, no distinct revert.
        // v13 sealed freeze: frozen blocks unless the encrypted
        // auto-unfreeze time (non-zero) has passed. Reason and unlock
        // time stay ciphertext; only pass/blocked-at-0 is public.
        ebool autoOpen = p.freezeManual
            ? FHE.asEbool(false)
            : FHE.and(
                FHE.gt(p.freezeUntilEnc, FHE.asEuint64(uint64(0))),
                FHE.le(p.freezeUntilEnc, FHE.asEuint64(uint64(block.timestamp)))
            );
        ebool okState = FHE.not(FHE.and(p.frozenEnc, FHE.not(autoOpen)));
        okState = FHE.and(okState, FHE.not(_frozenAllEnc));
        okState = FHE.and(okState, FHE.lt(FHE.asEuint64(uint64(block.timestamp)), p.expiryEnc));
        // Overflow-safe period check: never compute spent+amount (euint64
        // addition wraps). Require spent <= capPeriod first, then compare
        // amount against the remaining headroom capPeriod - spent.
        ebool ok = FHE.and(okState, FHE.le(amount, p.capPerTx));
        ok = FHE.and(ok, FHE.le(p.spent, p.capPeriod));
        ok = FHE.and(ok, FHE.le(amount, FHE.sub(p.capPeriod, p.spent)));
        // v7 global cap, same overflow-safe headroom form. Unset cap =
        // no global limit (v6 behaviour). A global block is
        // indistinguishable from any other encrypted block.
        if (FHE.isInitialized(_globalCap)) {
            ok = FHE.and(ok, FHE.le(_globalSpent, _globalCap));
            ok = FHE.and(ok, FHE.le(amount, FHE.sub(_globalCap, _globalSpent)));
        }
        euint64 balBefore = token.confidentialBalanceOf(address(this));
        ok = FHE.and(ok, FHE.le(amount, balBefore));

        // v14 silent duress: compare the submitted code against both
        // encrypted codes on ciphertext. Before configuration the
        // legacy no-code path is the normal path and the code path
        // settles zero; after configuration only the code path can
        // settle (legacy no-code settles zero, same shape/event).
        bool duressEnabled = FHE.isInitialized(p.normalCodeEnc);
        ebool isDuress = FHE.asEbool(false);
        ebool isNormal = FHE.asEbool(!hasCode && !duressEnabled);
        euint64 decoyCap = FHE.asEuint64(uint64(0));
        if (duressEnabled && hasCode) {
            euint64 code = FHE.fromExternal(codeInput, codeProof);
            isDuress = FHE.eq(code, p.duressCodeEnc);
            // Duress wins if the owner set both codes equal.
            isNormal = FHE.and(FHE.eq(code, p.normalCodeEnc), FHE.not(isDuress));
            // Decoy remainder of the TOTAL encrypted budget.
            euint64 remaining = FHE.select(
                FHE.le(p.decoySpentEnc, p.decoyBudgetEnc),
                FHE.sub(p.decoyBudgetEnc, p.decoySpentEnc),
                FHE.asEuint64(uint64(0))
            );
            decoyCap = FHE.select(FHE.le(amount, remaining), amount, remaining);
            if (FHE.isInitialized(balBefore)) {
                decoyCap = FHE.select(FHE.le(decoyCap, balBefore), decoyCap, balBefore);
            } else {
                decoyCap = FHE.asEuint64(uint64(0));
            }
        }
        // Normal path needs the normal code AND every v13 check.
        // Duress path needs the duress code and an unexpired policy;
        // it deliberately ignores caps and freeze state because the
        // decoy pocket is bounded by its total budget, while the
        // main funds are sealed-frozen by the duress spend itself.
        ebool okNormal = FHE.and(ok, isNormal);
        ebool okDuress = FHE.and(
            isDuress,
            FHE.lt(FHE.asEuint64(uint64(block.timestamp)), p.expiryEnc)
        );

        // Settle in the real ERC-7984 token: full amount on the
        // normal path, decoy remainder on the duress path, else
        // exactly zero (wrong code, blocked, frozen, legacy no-code
        // after configuration).
        euint64 settle = FHE.select(
            isDuress,
            FHE.select(okDuress, decoyCap, FHE.asEuint64(uint64(0))),
            FHE.select(okNormal, amount, FHE.asEuint64(uint64(0)))
        );
        euint64 accounted;
        euint64 grossAccounted;
        if (FHE.isInitialized(balBefore)) {
            FHE.allowTransient(settle, address(token));
            euint64 transferred = token.confidentialTransfer(payee, settle);

            // Defence in depth against a token that misreports
            // `transferred`: account at most the settled amount, so spent
            // can never wrap or inflate beyond what policy authorised.
            accounted = FHE.select(FHE.le(transferred, settle), transferred, settle);
            // Phase 8 (fee-on-transfer): account spent by GROSS vault
            // debit, not token-reported net. A fee token reporting net
            // would otherwise let gross outflow exceed the period cap.
            // Delta is clamped to settle (debit-more-than-amount tokens
            // are out of scope, see header); spent+delta <= capPeriod.
            euint64 balAfter = token.confidentialBalanceOf(address(this));
            euint64 delta = FHE.select(FHE.le(balAfter, balBefore), FHE.sub(balBefore, balAfter), FHE.asEuint64(uint64(0)));
            grossAccounted = FHE.select(FHE.le(delta, settle), delta, settle);
            // Honest tokens: delta == accounted. Fee tokens: delta > net.
            // Partial tokens: delta == accounted (vault debited only part).
            grossAccounted = FHE.select(FHE.le(accounted, grossAccounted), grossAccounted, accounted);
        } else {
            // Phase 9: never-shielded vault. OZ ERC-7984 reverts
            // ERC7984ZeroBalance on transfer from an uninitialized
            // balance instead of settling zero — that revert would
            // distinguish "vault empty/never funded" from an encrypted
            // block. Skip the token call and settle zero in-accounting:
            // ok already required amount <= balBefore (uninitialized
            // reads as 0), so amount > 0 yields lastResult=false and
            // amount == 0 yields true, exactly like an initialized
            // zero-balance vault. spent/lastTransferred stay 0.
            accounted = FHE.asEuint64(uint64(0));
            grossAccounted = accounted;
        }
        if (duressEnabled) {
            // Constant shape for normal / duress / wrong code: every
            // configured spend rotates these handles; only a duress
            // match changes their values. Alert: guardian + owner
            // decrypt only. Decoy spent: owner only. Sealed freeze:
            // frozen with encrypted reason 14 and no auto-unfreeze
            // (until = 0), reusing the v13 freeze handles.
            p.duressAlertEnc = FHE.add(
                p.duressAlertEnc,
                FHE.select(isDuress, FHE.asEuint64(uint64(1)), FHE.asEuint64(uint64(0)))
            );
            _allowToOwner(p.duressAlertEnc);
            if (_guardian != address(0)) FHE.allow(p.duressAlertEnc, _guardian);
            p.decoySpentEnc = FHE.add(
                p.decoySpentEnc,
                FHE.select(isDuress, grossAccounted, FHE.asEuint64(uint64(0)))
            );
            _allowToOwner(p.decoySpentEnc);
            p.frozenEnc = FHE.or(p.frozenEnc, isDuress);
            _allowToOwner(p.frozenEnc);
            p.freezeReasonEnc = FHE.select(
                isDuress, FHE.asEuint64(uint64(14)), p.freezeReasonEnc
            );
            _allowToOwner(p.freezeReasonEnc);
            p.freezeUntilEnc = FHE.select(
                isDuress, FHE.asEuint64(uint64(0)), p.freezeUntilEnc
            );
            _allowToOwner(p.freezeUntilEnc);
        }
        p.spent = FHE.add(p.spent, grossAccounted);
        // v7: global cumulative tracks the same gross debit, cap or no
        // cap. grossAccounted <= settle <= global headroom when a cap is
        // set, so this addition cannot wrap past the cap.
        _globalSpent = FHE.add(_globalSpent, grossAccounted);
        _allowToOwner(_globalSpent);
        // Owner-only result: normal path settled the full amount,
        // or duress path settled a non-zero decoy amount in full.
        p.lastResult = FHE.or(
            FHE.and(okNormal, FHE.eq(accounted, amount)),
            FHE.and(
                okDuress,
                FHE.and(FHE.gt(decoyCap, FHE.asEuint64(uint64(0))), FHE.eq(accounted, decoyCap))
            )
        );
        p.lastTransferred = accounted;

        _allowToOwner(p.spent);
        // v14: no spender decrypt grant for result / actual amount.
        _allowToOwner(p.lastResult);
        _allowToOwner(p.lastTransferred);
        _shareAfterSpend(msg.sender); // new spent/balance handles only
        emit Activity(block.timestamp);
    }

    /// @notice Owner withdraws vault tokens (bypasses spender policy).
    ///         v10: with a timelock enabled this reverts; use
    ///         queueWithdraw + executeQueuedWithdraw instead.
    function withdraw(externalEuint64 input, bytes calldata proof) external onlyOwner nonReentrant {
        if (timelockDelay > 0) revert TimelockRequired();
        if (proof.length == 0) revert EmptyProof(); // phase 9: no handle reuse
        _withdraw(FHE.fromExternal(input, proof));
    }

    function _withdraw(euint64 amount) internal {
        // Phase 9: graceful zero from a never-shielded vault (OZ ERC-7984
        // would revert ERC7984ZeroBalance); nothing can move either way.
        euint64 moved = FHE.asEuint64(uint64(0));
        if (FHE.isInitialized(token.confidentialBalanceOf(address(this)))) {
            FHE.allowTransient(amount, address(token));
            euint64 transferred = token.confidentialTransfer(owner, amount);
            // v8: record actual moved (clamped to requested), so a
            // partial/zero withdraw is owner-decryptable, not silent.
            moved = FHE.select(FHE.le(transferred, amount), transferred, amount);
        }
        _lastWithdrawn = moved;
        _allowToOwner(_lastWithdrawn);
        _shareBalanceWithAuditors(); // new balance handle
        emit Activity(block.timestamp);
    }

    /// @notice Grant the owner decrypt access to the vault's token balance
    ///         handle (the token ACL-grants balances to the holder, i.e.
    ///         this contract; this forwards view access to the owner EOA).
    function grantBalanceView() external onlyOwner nonReentrant {
        FHE.allow(token.confidentialBalanceOf(address(this)), owner);
        emit Activity(block.timestamp);
    }

    /// @notice Grant an auditor READ-ONLY selective disclosure: decrypt
    ///         access to the vault balance plus `spender`'s encrypted
    ///         caps/spent, until `expiry`. The auditor gains no ability
    ///         to move funds or manage policy. See Auditor struct docs
    ///         for the honest ACL revocation limitation.
    /// @notice Legacy grant: includes whole-vault balance (explicit
    ///         back-compat). Prefer grantAuditorScoped with
    ///         includeBalance=false (v8 default in frontend).
    function grantAuditor(address auditor, address spender, uint256 expiry)
        external
        onlyOwner
        nonReentrant
    {
        // Fix pass: granting decrypt access is sensitive; timelocked
        // when enabled (queueSensitiveAction kind 5). Revoke stays instant.
        if (timelockDelay > 0) revert TimelockRequired();
        _grantAuditor(auditor, spender, expiry, true);
    }

    function grantAuditorScoped(address auditor, address spender, uint256 expiry, bool includeBalance)
        external
        onlyOwner
        nonReentrant
    {
        if (timelockDelay > 0) revert TimelockRequired();
        _grantAuditor(auditor, spender, expiry, includeBalance);
    }

    function _grantAuditor(address auditor, address spender, uint256 expiry, bool includeBalance) internal {
        if (auditor == address(0)) revert ZeroAuditor();
        if (auditor == owner) revert AuditorIsOwner();
        if (auditor == address(token) || auditor == address(this)) revert InvalidAuditor();
        // Role separation (v7): _guardian freezes, auditor decrypts —
        // never the same address (freeze timing informed by caps).
        if (auditor == _guardian) revert InvalidAuditor();
        // Role separation: an active spender must never decrypt the caps
        // it spends against (that would defeat the firewall).
        // Active, unexpired spender must never audit. An EXPIRED spender
        // may audit another scope (phase 8 asymmetry fix), but never
        // its own scope (would decrypt its own caps).
        Policy storage ap = _policies[auditor];
        if (ap.active) revert AuditorIsSpender(); // v11 conservative
        if (spender == auditor) revert AuditorIsSpender();
        if (spender == address(0)) revert ZeroSpender();
        if (expiry <= block.timestamp) revert InvalidExpiry();
        if (expiry > type(uint64).max) revert InvalidExpiry(); // fix pass: no absurd/truncating expiry
        _pruneAuditors(); // keep _auditorList bounded (see below)
        Auditor storage a = _auditors[auditor];
        bool alreadyCounted = a.active && a.expiry > block.timestamp;
        if (!alreadyCounted && _activeAuditorCount() >= MAX_AUDITORS) {
            revert TooManyAuditors();
        }
        if (!_isListedAuditor(auditor)) _auditorList.push(auditor);
        a.active = true;
        a.expiry = expiry;
        a.spender = spender;
        a.includeBalance = includeBalance;
        _shareWithAuditor(auditor);
        emit Activity(block.timestamp);
    }

    /// @notice Re-share current handles with an active, unexpired auditor
    ///         (e.g. policy was set after the grant). Owner or the
    ///         auditor themselves may call; expiry/revocation enforced.
    function refreshAuditorView(address auditor) external nonReentrant {
        if (msg.sender != owner && msg.sender != auditor) revert NotOwner();
        Auditor storage a = _auditors[auditor];
        if (!a.active || a.expiry <= block.timestamp) revert NoAuditor();
        _shareWithAuditor(auditor);
        emit Activity(block.timestamp);
    }

    /// @notice Revoke an auditor: future handles stop being shared and
    ///         (v10) the scoped policy's caps/spent handles rotate
    ///         automatically, so the revoked auditor cannot read current
    ///         caps/spent either. Handles already granted remain
    ///         decryptable as old snapshots (FHE ACL cannot un-grant).
    function revokeAuditor(address auditor) external onlyOwner nonReentrant {
        _revokeAuditorAndRotate(auditor);
    }

    /// @notice v9: revoke an auditor AND rotate the scoped spender's
    ///         caps/spent to fresh handles (FHE.add(handle,0)) shared
    ///         only with owner + still-active in-scope auditors. The
    ///         revoked auditor keeps decrypting OLD snapshots forever
    ///         (ACL cannot un-grant) but cannot read current/future
    ///         caps/spent. Balance handle belongs to the token and
    ///         cannot be rotated here; it changes on next spend/withdraw.
    function revokeAuditorAndRotate(address auditor) external onlyOwner nonReentrant {
        _revokeAuditorAndRotate(auditor);
    }

    function _revokeAuditorAndRotate(address auditor) internal {
        Auditor storage a = _auditors[auditor];
        if (!a.active) revert NoAuditor();
        address spender = a.spender;
        a.active = false;
        _removeAuditor(auditor);
        // _rotatePolicyHandles emits the single Activity for this call.
        if (_policies[spender].active) _rotatePolicyHandles(spender);
        else emit Activity(block.timestamp);
    }

    function rotatePolicyHandles(address spender) external onlyOwner nonReentrant {
        if (!_policies[spender].active) revert NoPolicy();
        _rotatePolicyHandles(spender);
    }

    /// @dev v10: fresh spent handle (same value), owner-allowed; callers
    ///      share it with still-active in-scope auditors afterwards.
    function _rotateSpentHandle(address spender) internal {
        Policy storage p = _policies[spender];
        p.spent = FHE.add(p.spent, FHE.asEuint64(uint64(0)));
        _allowToOwner(p.spent);
    }

    /// @dev v10 gas: skip repeat FHE.allow of an unchanged balance
    ///      handle already shared with the owner via a policy change.
    function _allowBalanceToOwnerCached(euint64 bal) internal {
        bytes32 h = euint64.unwrap(bal);
        if (h != bytes32(0) && h == _balanceSharedToOwnerHandle) return;
        FHE.allow(bal, owner);
        _balanceSharedToOwnerHandle = h;
    }

    function _allowBalanceToAuditorCached(euint64 bal, address auditor) internal {
        bytes32 h = euint64.unwrap(bal);
        if (h != bytes32(0) && h == _balanceSharedToAuditorHandle[auditor]) return;
        FHE.allow(bal, auditor);
        _balanceSharedToAuditorHandle[auditor] = h;
    }

    function _rotatePolicyHandles(address spender) internal {
        Policy storage p = _policies[spender];
        euint64 zero = FHE.asEuint64(uint64(0));
        p.capPerTx = FHE.add(p.capPerTx, zero);
        p.capPeriod = FHE.add(p.capPeriod, zero);
        p.spent = FHE.add(p.spent, zero);
        _allowToOwner(p.capPerTx);
        _allowToOwner(p.capPeriod);
        _allowToOwner(p.spent);
        _shareAfterPolicy(spender);
        emit Activity(block.timestamp);
    }


    /// @dev _auditorList is iterated on every spend/withdraw, so it MUST
    ///      stay bounded: revoked auditors are removed immediately and
    ///      expired entries pruned on each grant. Without this, years of
    ///      auditor churn would grow spend gas without limit (phase-5
    ///      audit finding A1/A2).
    function _removeAuditor(address auditor) internal {
        for (uint256 i = 0; i < _auditorList.length; i++) {
            if (_auditorList[i] == auditor) {
                _auditorList[i] = _auditorList[_auditorList.length - 1];
                _auditorList.pop();
                return;
            }
        }
    }

    function _pruneAuditors() internal {
        uint256 i = 0;
        while (i < _auditorList.length) {
            Auditor storage a = _auditors[_auditorList[i]];
            if (!a.active || a.expiry <= block.timestamp) {
                _auditorList[i] = _auditorList[_auditorList.length - 1];
                _auditorList.pop();
            } else {
                i++;
            }
        }
    }

    function _isListedAuditor(address auditor) internal view returns (bool) {
        for (uint256 i = 0; i < _auditorList.length; i++) {
            if (_auditorList[i] == auditor) return true;
        }
        return false;
    }

    function _activeAuditorCount() internal view returns (uint256 count) {
        for (uint256 i = 0; i < _auditorList.length; i++) {
            Auditor storage a = _auditors[_auditorList[i]];
            if (a.active && a.expiry > block.timestamp) count++;
        }
    }

    function _shareWithAuditor(address auditor) internal {
        Auditor storage a = _auditors[auditor];
        if (!a.active || a.expiry <= block.timestamp) return;
        if (a.includeBalance) FHE.allow(token.confidentialBalanceOf(address(this)), auditor);
        Policy storage p = _policies[a.spender];
        if (p.active) {
            FHE.allow(p.capPerTx, auditor);
            FHE.allow(p.capPeriod, auditor);
            FHE.allow(p.spent, auditor);
        }
    }

    /// @dev After setPolicy: caps/spent handles are new, so in-scope
    ///      auditors need them; every active auditor gets the balance
    ///      handle (balance disclosure is vault-wide BY DESIGN — see
    ///      README who-decrypts table; caps/spent stay scoped).
    function _shareAfterPolicy(address spender) internal {
        // v9 gas: only auditors in scope for THIS spender, or who opted
        // into balance, need fresh handles; others were re-allowed the
        // same handles on every policy change before.
        euint64 bal = token.confidentialBalanceOf(address(this));
        _allowBalanceToOwnerCached(bal); // v10: balance unchanged here
        for (uint256 i = 0; i < _auditorList.length; i++) {
            Auditor storage a = _auditors[_auditorList[i]];
            if (!a.active || a.expiry <= block.timestamp) continue;
            if (a.spender != spender && !a.includeBalance) continue;
            if (a.includeBalance) _allowBalanceToAuditorCached(bal, _auditorList[i]);
            if (a.spender == spender) {
                Policy storage p = _policies[spender];
                if (p.active) {
                    FHE.allow(p.capPerTx, _auditorList[i]);
                    FHE.allow(p.capPeriod, _auditorList[i]);
                    FHE.allow(p.spent, _auditorList[i]);
                }
            }
        }
    }

    /// @dev After a spend only spent + balance handles are new (caps
    ///      unchanged). Sharing only new handles cuts the per-spend
    ///      auditor gas tax paid by the spender (phase 8: ~83k gas per
    ///      auditor per spend when caps were re-allowed every time).
    function _shareAfterSpend(address spender) internal {
        euint64 bal = token.confidentialBalanceOf(address(this)); // v9: fetch once
        FHE.allow(bal, owner);
        for (uint256 i = 0; i < _auditorList.length; i++) {
            address auditor = _auditorList[i];
            Auditor storage a = _auditors[auditor];
            if (!a.active || a.expiry <= block.timestamp) continue;
            if (a.includeBalance) FHE.allow(bal, auditor);
            if (a.spender == spender) {
                FHE.allow(_policies[spender].spent, auditor);
            }
        }
    }

    function _shareBalanceWithAuditors() internal {
        euint64 bal = token.confidentialBalanceOf(address(this));
        FHE.allow(bal, owner);
        for (uint256 i = 0; i < _auditorList.length; i++) {
            address auditor = _auditorList[i];
            Auditor storage a = _auditors[auditor];
            if (a.active && a.expiry > block.timestamp && a.includeBalance) {
                FHE.allow(bal, auditor);
            }
        }
    }

    /// @notice Panic freeze one spender instantly. Owner or _guardian.
    function freeze(address spender) external onlyOwnerOrGuardian nonReentrant {
        // v8: _guardian may freeze only an ACTIVE spender (no freeze-grief
        // of arbitrary/future addresses). Owner keeps pre-emptive freeze.
        if (msg.sender == _guardian && msg.sender != owner) {
            Policy storage gp = _policies[spender];
            if (!gp.active) revert NotActiveSpender();
        }
        _policies[spender].frozenEnc = FHE.asEbool(true);
        _allowToOwner(_policies[spender].frozenEnc);
        _policies[spender].freezeManual = true;
        emit Activity(block.timestamp);
    }

    /// @notice v13 sealed freeze: encrypted reason code + encrypted
    ///         auto-unfreeze time (unix seconds, 0 = manual only).
    ///         Outsiders see only the generic
    ///         Activity event and spends settling zero.
    function freezeSealed(
        address spender,
        externalEuint64 reasonInput,
        bytes calldata reasonProof,
        externalEuint64 untilInput,
        bytes calldata untilProof
    ) external onlyOwnerOrGuardian nonReentrant {
        if (msg.sender == _guardian && msg.sender != owner && !_policies[spender].active) {
            revert NotActiveSpender();
        }
        if (reasonProof.length == 0 || untilProof.length == 0) revert EmptyProof();
        Policy storage p = _policies[spender];
        p.freezeManual = false;
        p.frozenEnc = FHE.asEbool(true);
        _allowToOwner(p.frozenEnc);
        p.freezeReasonEnc = FHE.fromExternal(reasonInput, reasonProof);
        _allowToOwner(p.freezeReasonEnc);
        p.freezeUntilEnc = FHE.fromExternal(untilInput, untilProof);
        _allowToOwner(p.freezeUntilEnc);
        emit Activity(block.timestamp);
    }

    /// @notice Unfreeze one spender without resetting its spent total.
    ///         Re-setting the policy starts a new period (spent resets)
    ///         but does NOT unfreeze (phase 9) — this call is the only
    ///         way back from a freeze/revoke.
    function unfreeze(address spender) external onlyOwner nonReentrant {
        // Fix pass: unfreezing re-arms a spender; timelocked when
        // enabled (queueSensitiveAction kind 3). Freeze itself stays instant.
        if (timelockDelay > 0) revert TimelockRequired();
        _unfreeze(spender);
    }

    function _unfreeze(address spender) internal {
        _policies[spender].frozenEnc = FHE.asEbool(false);
        _allowToOwner(_policies[spender].frozenEnc);
        emit Activity(block.timestamp);
    }

    /// @notice Panic freeze everything. Owner or _guardian.
    function freezeAll() external onlyOwnerOrGuardian nonReentrant {
        _frozenAllEnc = FHE.asEbool(true);
        _allowToOwner(_frozenAllEnc);
        emit Activity(block.timestamp);
    }

    function unfreezeAll() external onlyOwner nonReentrant {
        if (timelockDelay > 0) revert TimelockRequired();
        _unfreezeAll();
    }

    function _unfreezeAll() internal {
        _frozenAllEnc = FHE.asEbool(false);
        _allowToOwner(_frozenAllEnc);
        emit Activity(block.timestamp);
    }

    /// @notice Revoke a spender's policy entirely (one-click revoke).
    function revoke(address spender) external onlyOwner nonReentrant {
        _policies[spender].active = false;
        _policies[spender].frozenEnc = FHE.asEbool(true);
        _allowToOwner(_policies[spender].frozenEnc);
        emit Activity(block.timestamp);
    }

    // --- v7: two-step ownership transfer + freeze-only _guardian ---------

    /// @notice Step 1: nominate a new owner. The pending owner has no
    ///         powers until it calls acceptOwnership; the current owner
    ///         keeps full control meanwhile and may overwrite the
    ///         nomination. (No cancel-to-zero: nominate a different
    ///         address, or simply never let the pending owner accept.)
    /// @dev A spender/auditor/_guardian may be nominated: becoming owner
    ///      grants no power beyond owner itself (owner can already
    ///      withdraw everything and decrypt caps). Guardian and auditor
    ///      roles are cleared on accept (see below).
    function transferOwnership(address newOwner) external onlyOwner nonReentrant {
        // Fix pass: ownership nomination is timelocked when enabled
        // (queueSensitiveAction kind 7 + execute, then acceptOwnership).
        if (timelockDelay > 0) revert TimelockRequired();
        // Not timelock-cleared: if a timelock is enabled after this
        // nomination, acceptOwnership blocks until re-nominated via queue.
        _transferOwnership(newOwner, false);
    }

    function _transferOwnership(address newOwner, bool timelockCleared) internal {
        if (
            newOwner == address(0) || newOwner == owner || newOwner == address(token)
                || newOwner == address(this)
        ) revert InvalidOwner();
        _pendingOwner = newOwner;
        _pendingOwnerTimelockCleared = timelockCleared;
        emit Activity(block.timestamp);
    }

    /// @notice Step 2: pending owner accepts. Grants the new owner FHE
    ///         decrypt ACL on the CURRENT handles: vault balance, global
    ///         cap/spent, and every spender's caps/spent/last result.
    ///         Future handles are shared with the new owner only (all
    ///         sharing code reads `owner`).
    /// @dev Honest ACL limitation, same as auditors: handles already
    ///      granted to the OLD owner stay decryptable by them forever —
    ///      FHE.allow cannot be un-granted. Re-policy / spend / withdraw
    ///      rotate handles to new ones the old owner cannot decrypt.
    ///      Guardian and auditors appointed by the old owner are cleared
    ///      (fail-safe: a stale _guardian could freeze-grief the new
    ///      owner; stale auditors would keep receiving future handles).
    ///      Spender policies and freeze state persist unchanged.
    ///      Gas note: iterates `spenders`, so accept cost grows with the
    ///      number of spenders ever policied.
    function acceptOwnership() external nonReentrant {
        if (msg.sender != _pendingOwner) revert NotPendingOwner();
        // Fix pass: a nomination made before the timelock was enabled
        // must be re-nominated through the queue before it can accept.
        if (timelockDelay > 0 && !_pendingOwnerTimelockCleared) revert TimelockRequired();
        address newOwner = msg.sender;
        owner = newOwner;
        _pendingOwner = address(0);
        _pendingOwnerTimelockCleared = false;

        if (_guardian != address(0)) {
            _guardian = address(0);
        }
        for (uint256 i = 0; i < _auditorList.length; i++) {
            address auditor = _auditorList[i];
            if (_auditors[auditor].active) {
                _auditors[auditor].active = false;
            }
        }
        delete _auditorList;

        FHE.allow(token.confidentialBalanceOf(address(this)), newOwner);
        if (FHE.isInitialized(_globalCap)) FHE.allow(_globalCap, newOwner);
        FHE.allow(_globalSpent, newOwner);
        FHE.allow(_lastWithdrawn, newOwner);
        if (FHE.isInitialized(_frozenAllEnc)) FHE.allow(_frozenAllEnc, newOwner);
        // v8: do NOT iterate all spenders here (unbounded gas could brick
        // ownership transfer). New owner calls refreshOwnershipHandles
        // in batches; future handles already go to the new owner.
        emit Activity(block.timestamp);
    }

    /// @notice v8: share current per-spender handles with the CURRENT
    ///         owner, in a bounded batch [start, start+count).
    function refreshOwnershipHandles(uint256 start, uint256 count) external onlyOwner nonReentrant {
        uint256 end = start + count;
        if (end > _spenders.length) end = _spenders.length;
        for (uint256 i = start; i < end; i++) {
            Policy storage p = _policies[_spenders[i]];
            // v14: budget/decoy-spent/alert refresh to the new owner;
            // the codes are deliberately absent (nobody decrypts them).
            euint64[12] memory hs = [p.capPerTx, p.capPeriod, p.spent, p.lastTransferred,
                p.expiryEnc, p.periodDurationEnc, p.periodStartEnc, p.freezeReasonEnc, p.freezeUntilEnc,
                p.decoyBudgetEnc, p.decoySpentEnc, p.duressAlertEnc];
            for (uint256 j = 0; j < hs.length; j++) {
                if (FHE.isInitialized(hs[j])) FHE.allow(hs[j], owner);
            }
            if (FHE.isInitialized(p.lastResult)) FHE.allow(p.lastResult, owner);
            if (FHE.isInitialized(p.frozenEnc)) FHE.allow(p.frozenEnc, owner);
        }
        emit Activity(block.timestamp);
    }

    /// @notice Set/replace the freeze-only _guardian; address(0) removes
    ///         it. The _guardian may call freeze/freezeAll and nothing
    ///         else: unfreeze, withdraw, setPolicy, setGlobalCap,
    ///         revoke, auditor/role management and ownership transfer
    ///         all remain owner-only.
    /// @dev Role separation: _guardian cannot be the owner, token, vault,
    ///      an active unexpired spender, or an active unexpired auditor
    ///      (mirrored in _setPolicy/grantAuditor).
    function setGuardian(address _guardian_) external onlyOwner nonReentrant {
        // Fix pass: removing or replacing an EXISTING guardian is
        // timelocked when enabled (queueSensitiveAction kind 6), so a compromised
        // owner key cannot instantly strip the freeze-only guardian.
        // Setting the first guardian (tightening) stays instant.
        if (timelockDelay > 0 && _guardian != address(0) && _guardian_ != _guardian) {
            revert TimelockRequired();
        }
        _setGuardian(_guardian_);
    }

    function _setGuardian(address _guardian_) internal {
        if (_guardian_ != address(0)) {
            if (_guardian_ == owner || _guardian_ == address(token) || _guardian_ == address(this)) {
                revert InvalidGuardian();
            }
            Policy storage gp = _policies[_guardian_];
            if (gp.active) revert InvalidGuardian(); // v11 conservative
            Auditor storage ga = _auditors[_guardian_];
            if (ga.active && ga.expiry > block.timestamp) revert InvalidGuardian();
        }
        _guardian = _guardian_;
        // v14: a newly set guardian can decrypt current alert
        // counters (future handles are shared at each spend). A
        // removed guardian keeps old snapshots only; FHE ACL cannot
        // un-grant already-shared handles.
        if (_guardian_ != address(0)) {
            for (uint256 i = 0; i < _spenders.length; i++) {
                euint64 alert = _policies[_spenders[i]].duressAlertEnc;
                if (FHE.isInitialized(alert)) FHE.allow(alert, _guardian_);
            }
        }
        emit Activity(block.timestamp);
    }

    // --- Views: plaintext metadata + encrypted handles (ACL-gated decrypt) --

    /// @notice Vault balance handle in the ERC-7984 token (encrypted).
    function vaultBalance() external view returns (euint64) {
        return token.confidentialBalanceOf(address(this));
    }




    /// @notice v13 merged cap handles: (capPerTx, capPeriod, spent).
    function policyCapHandles(address spender) external view returns (euint64, euint64, euint64) {
        Policy storage p = _policies[spender];
        return (p.capPerTx, p.capPeriod, p.spent);
    }

    function lastResult(address spender) external view returns (ebool) {
        return _policies[spender].lastResult;
    }

    function lastTransferred(address spender) external view returns (euint64) {
        return _policies[spender].lastTransferred;
    }

    /// @notice Next expected bound-spend nonce for a spender. Monotonic
    ///         per spender and never reset by clear/re-bind (fix pass),
    ///         so a bound router can compare/sync against it instead of
    ///         wedging on a nonce mismatch.
    function boundNonce(address spender) external view returns (uint256) {
        return _policies[spender].boundNonce;
    }


    /// @notice Whether an encrypted global cap has been set.
    function globalCapSet() external view returns (bool) {
        return FHE.isInitialized(_globalCap);
    }







    /// @notice v13 merged global handles: (globalCap, globalSpent,
    ///         lastWithdrawn, frozenAll).
    function globalHandles() external view returns (euint64, euint64, euint64, ebool) {
        return (_globalCap, _globalSpent, _lastWithdrawn, _frozenAllEnc);
    }

    /// @notice v13 merged state handles: (expiry, frozen, freezeReason,
    ///         freezeUntil, periodDuration, periodStart).
    function policyStateHandles(address spender)
        external
        view
        returns (euint64, ebool, euint64, euint64, euint64, euint64)
    {
        Policy storage p = _policies[spender];
        return (p.expiryEnc, p.frozenEnc, p.freezeReasonEnc, p.freezeUntilEnc,
            p.periodDurationEnc, p.periodStartEnc);
    }

    /// @notice v14 duress handles: (normalCode, duressCode,
    ///         decoyBudget, decoySpent, duressAlert). Handles are
    ///         public; decrypt is ACL-gated: codes nobody, budget and
    ///         decoy spent owner only, alert guardian + owner only.
    function duressHandles(address spender)
        external
        view
        returns (euint64, euint64, euint64, euint64, euint64)
    {
        Policy storage p = _policies[spender];
        return (p.normalCodeEnc, p.duressCodeEnc, p.decoyBudgetEnc,
            p.decoySpentEnc, p.duressAlertEnc);
    }
}
