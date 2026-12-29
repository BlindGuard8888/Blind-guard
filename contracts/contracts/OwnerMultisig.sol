// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title OwnerMultisig — minimal m-of-n owner for a BlindGuard vault (v9 sample)
/// @notice Testnet sample showing how a vault owner can be a multisig
///         instead of one EOA key: transferOwnership(multisig), then the
///         multisig executes acceptOwnership, and every owner action
///         (setGlobalCap, freeze, withdraw, queue/execute timelock...)
///         needs `threshold` owner confirmations. Production should use
///         an audited multisig (e.g. Safe); this sample is deliberately
///         small and has no modules.
/// @notice Hardening (2026-12-29 fix pass): confirm/execute/revoke on a
///         tx id that was never submitted revert (previously confirm
///         created a phantom tx in empty storage and execute could call
///         address(0)); submissions expire after TX_TTL so a stale
///         approval cannot be executed months later; an owner can
///         revoke their own confirmation before execution; owner
///         rotation and threshold changes are possible but ONLY as a
///         self-call executed through this multisig itself
///         (addOwner/removeOwner/replaceOwner/changeThreshold), so no
///         single owner can reconfigure the signer set. Confirmations
///         are re-counted over the CURRENT owner set at execute time,
///         so a removed owner's old confirmation no longer counts.
contract OwnerMultisig {
    /// @notice A submitted tx must be executed within this window.
    uint256 public constant TX_TTL = 7 days;
    /// @notice Bounds the owner loops in execute/rotation.
    uint256 public constant MAX_OWNERS = 20;

    address[] private _owners;
    mapping(address => bool) private _isOwner;
    uint256 private _threshold;
    uint256 private _txCount;

    struct Tx {
        address to;
        uint256 value;
        bytes data;
        bool executed;
        uint256 confirmations;
        uint256 expiresAt;
    }

    mapping(uint256 => Tx) private _txs;
    mapping(uint256 => mapping(address => bool)) private _confirmed;

    event Activity(uint256 timestamp);

    error NotOwner();
    error BadThreshold();
    error AlreadyConfirmed();
    error NotConfirmed();
    error AlreadyExecuted();
    error NotEnoughConfirmations();
    error CallFailed();
    error NoSuchTx();
    error TxExpired();
    error InvalidTarget();
    error OnlySelfCall();
    error InvalidOwner();
    error OwnerExists();
    error OwnerNotFound();

    constructor(address[] memory owners_, uint256 threshold_) {
        if (owners_.length == 0 || owners_.length > MAX_OWNERS) revert BadThreshold();
        if (threshold_ == 0 || threshold_ > owners_.length) revert BadThreshold();
        for (uint256 i = 0; i < owners_.length; i++) {
            address o = owners_[i];
            if (o == address(0) || _isOwner[o]) revert BadThreshold();
            _isOwner[o] = true;
            _owners.push(o);
        }
        _threshold = threshold_;
    }

    modifier onlyOwner() {
        if (!_isOwner[msg.sender]) revert NotOwner();
        _;
    }

    /// @dev Rotation/threshold functions: reachable only when this
    ///      contract calls itself via an executed multisig tx.
    modifier onlySelf() {
        if (msg.sender != address(this)) revert OnlySelfCall();
        _;
    }

    function submit(address to, uint256 value, bytes calldata data)
        external
        onlyOwner
        returns (uint256 id)
    {
        if (to == address(0)) revert InvalidTarget();
        id = _txCount++;
        Tx storage t = _txs[id];
        t.to = to;
        t.value = value;
        t.data = data;
        t.expiresAt = block.timestamp + TX_TTL;
        emit Activity(block.timestamp);
        _confirm(id);
    }

    function confirm(uint256 id) external onlyOwner {
        _confirm(id);
    }

    function _confirm(uint256 id) internal {
        Tx storage t = _existingTx(id);
        if (t.executed) revert AlreadyExecuted();
        if (block.timestamp > t.expiresAt) revert TxExpired();
        if (_confirmed[id][msg.sender]) revert AlreadyConfirmed();
        _confirmed[id][msg.sender] = true;
        t.confirmations++;
        emit Activity(block.timestamp);
    }

    /// @notice Withdraw your own confirmation before execution (e.g.
    ///         the tx was submitted in error or terms changed).
    function revokeConfirmation(uint256 id) external onlyOwner {
        Tx storage t = _existingTx(id);
        if (t.executed) revert AlreadyExecuted();
        if (!_confirmed[id][msg.sender]) revert NotConfirmed();
        _confirmed[id][msg.sender] = false;
        t.confirmations--;
        emit Activity(block.timestamp);
    }

    function execute(uint256 id) external onlyOwner returns (bytes memory) {
        Tx storage t = _existingTx(id);
        if (t.executed) revert AlreadyExecuted();
        if (block.timestamp > t.expiresAt) revert TxExpired();
        // Re-count over the current owner set: a confirmation from an
        // owner who has since been removed must not help reach the
        // threshold. (_owners is capped at MAX_OWNERS.)
        uint256 current;
        for (uint256 i = 0; i < _owners.length; i++) {
            if (_confirmed[id][_owners[i]]) current++;
        }
        if (current < _threshold) revert NotEnoughConfirmations();
        t.executed = true;
        (bool ok, bytes memory ret) = t.to.call{value: t.value}(t.data);
        if (!ok) revert CallFailed();
        emit Activity(block.timestamp);
        return ret;
    }

    function _existingTx(uint256 id) internal view returns (Tx storage t) {
        if (id >= _txCount) revert NoSuchTx();
        t = _txs[id];
    }

    // --- Owner rotation / threshold: self-call only -------------------

    function addOwner(address newOwner) external onlySelf {
        if (newOwner == address(0)) revert InvalidOwner();
        if (_isOwner[newOwner]) revert OwnerExists();
        if (_owners.length >= MAX_OWNERS) revert BadThreshold();
        _isOwner[newOwner] = true;
        _owners.push(newOwner);
        emit Activity(block.timestamp);
    }

    function removeOwner(address oldOwner) external onlySelf {
        if (!_isOwner[oldOwner]) revert OwnerNotFound();
        // Never strand the multisig below its own threshold.
        if (_owners.length - 1 < _threshold) revert BadThreshold();
        _removeFromList(oldOwner);
        emit Activity(block.timestamp);
    }

    function replaceOwner(address oldOwner, address newOwner) external onlySelf {
        if (!_isOwner[oldOwner]) revert OwnerNotFound();
        if (newOwner == address(0)) revert InvalidOwner();
        if (_isOwner[newOwner]) revert OwnerExists();
        for (uint256 i = 0; i < _owners.length; i++) {
            if (_owners[i] == oldOwner) {
                _owners[i] = newOwner;
                break;
            }
        }
        _isOwner[oldOwner] = false;
        _isOwner[newOwner] = true;
        emit Activity(block.timestamp);
    }

    function changeThreshold(uint256 newThreshold) external onlySelf {
        if (newThreshold == 0 || newThreshold > _owners.length) revert BadThreshold();
        _threshold = newThreshold;
        emit Activity(block.timestamp);
    }

    function _removeFromList(address oldOwner) internal {
        for (uint256 i = 0; i < _owners.length; i++) {
            if (_owners[i] == oldOwner) {
                _owners[i] = _owners[_owners.length - 1];
                _owners.pop();
                break;
            }
        }
        _isOwner[oldOwner] = false;
    }

    // --- Views ----------------------------------------------------------

    function owners() external view returns (address[] memory) {
        return _owners;
    }

    function threshold() external view returns (uint256) {
        return _threshold;
    }

    function isOwner(address account) external view returns (bool) {
        return _isOwner[account];
    }

    function txCount() external view returns (uint256) {
        return _txCount;
    }

    function isConfirmed(uint256 id, address account) external view returns (bool) {
        return id < _txCount && _confirmed[id][account];
    }

    function getTx(uint256 id)
        external
        view
        returns (
            address to,
            uint256 value,
            bytes memory data,
            bool executed,
            uint256 confirmations,
            uint256 expiresAt
        )
    {
        Tx storage t = _existingTx(id);
        return (t.to, t.value, t.data, t.executed, t.confirmations, t.expiresAt);
    }

    receive() external payable {}
}
