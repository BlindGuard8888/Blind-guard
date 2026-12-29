// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BlindGuard} from "../BlindGuard.sol";

/// @title OwnerExecutor — TEST ONLY (phase 9)
/// @notice Simulates an owner smart-contract account exposing a PUBLIC
///         execute() (the audit scenario: token callback -> anyone can
///         drive owner management calls mid-spend). Deploys BlindGuard so
///         it is the guard's owner.
contract OwnerExecutor {
    BlindGuard public guard;

    function createGuard(address token_) external returns (address) {
        guard = new BlindGuard(token_, address(0), address(0), false);
        return address(guard);
    }

    /// @notice Deliberately permissionless: worst-case owner account.
    function execute(address target, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory ret) = target.call(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        return ret;
    }
}

/// @title ManagementAttacker — TEST ONLY (phase 9)
/// @notice Armed with one management calldata; when the malicious token
///         calls back mid-transfer, it drives that call through the
///         owner executor and records whether it succeeded.
contract ManagementAttacker {
    address public ownerExecutor;
    address public guard;
    bytes public data;
    bool public attackAttempted;
    bool public attackSucceeded;

    function arm(address ownerExecutor_, address guard_, bytes calldata data_) external {
        ownerExecutor = ownerExecutor_;
        guard = guard_;
        data = data_;
        attackAttempted = false;
        attackSucceeded = false;
    }

    function attack() external {
        attackAttempted = true;
        (bool ok, ) = ownerExecutor.call(
            abi.encodeWithSignature("execute(address,bytes)", guard, data)
        );
        attackSucceeded = ok;
    }
}
