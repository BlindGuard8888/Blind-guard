// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {BlindGuard} from "./BlindGuard.sol";

/// @title BoundSpendRouter — sample bound spender/router (v8)
/// @notice Demonstrates the safe whitelist pattern: this router is the
///         policy spender, but it only acts for ONE initiator, settles
///         only to ONE recipient, and every call carries deadline+nonce
///         checked both here and in BlindGuard.requestSpendBound.
///         FHE input proof must be created with userAddress = this
///         router (msg.sender to the vault) and contractAddress = vault.
///         A stranger calling through this router (or a generic
///         multicall) cannot pull: initiator is msg.sender here, and
///         the vault binding must match exactly.
/// @notice Nonce-desync fix (2026-12-29): the vault's bound nonce is
///         monotonic per spender and is NOT reset when the bound policy
///         is cleared/re-set, so clearing and re-binding this same
///         router resumes at the next nonce instead of wedging forever
///         (router ahead of a reset-to-zero vault). If the two ever
///         diverge anyway (e.g. the spender also called the vault
///         directly), the initiator can call syncNonce to move this
///         router's counter FORWARD to the vault's boundNonce — never
///         backward, so a captured call can never become replayable.
contract BoundSpendRouter {
    BlindGuard private immutable _guard;
    address private immutable _initiator;
    address private immutable _recipient;
    uint256 private _nextNonce;

    event Activity(uint256 timestamp);

    error NotInitiator();
    error DeadlinePassed();
    error BadNonce();
    error InvalidAddress();

    constructor(address guard_, address initiator_, address recipient_) {
        if (guard_ == address(0) || initiator_ == address(0) || recipient_ == address(0)) {
            revert InvalidAddress();
        }
        if (recipient_ == guard_) revert InvalidAddress();
        _guard = BlindGuard(guard_);
        _initiator = initiator_;
        _recipient = recipient_;
    }

    function execute(
        externalEuint64 input,
        bytes calldata proof,
        uint256 deadline,
        uint256 nonce
    ) external {
        if (msg.sender != _initiator) revert NotInitiator();
        if (block.timestamp > deadline) revert DeadlinePassed();
        if (nonce != _nextNonce) revert BadNonce();
        _nextNonce = nonce + 1;
        _guard.requestSpendBound(input, proof, _initiator, _recipient, deadline, nonce);
    }

    /// @notice v14: bound spend carrying an encrypted code (normal
    ///         or duress, same entry point and shape). The code proof
    ///         must be created with userAddress = this router.
    function executeWithCode(
        externalEuint64 input,
        bytes calldata proof,
        externalEuint64 codeInput,
        bytes calldata codeProof,
        uint256 deadline,
        uint256 nonce
    ) external {
        if (msg.sender != _initiator) revert NotInitiator();
        if (block.timestamp > deadline) revert DeadlinePassed();
        if (nonce != _nextNonce) revert BadNonce();
        _nextNonce = nonce + 1;
        _guard.requestSpendBoundWithCode(
            input, proof, codeInput, codeProof, _initiator, _recipient, deadline, nonce
        );
    }

    /// @notice Next nonce this router will accept. Compare with
    ///         BlindGuard.boundNonce(address(this)) on the vault.
    function nextNonce() external view returns (uint256) {
        return _nextNonce;
    }

    /// @notice Move the router nonce forward to `nonce` (initiator
    ///         only, forward only). Recovery path if the vault nonce
    ///         advanced without this router; cannot rewind, so it can
    ///         never resurrect a replayable nonce.
    function syncNonce(uint256 nonce) external {
        if (msg.sender != _initiator) revert NotInitiator();
        if (nonce < _nextNonce) revert BadNonce();
        _nextNonce = nonce;
        emit Activity(block.timestamp);
    }
}
