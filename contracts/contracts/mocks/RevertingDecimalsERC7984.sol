// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title RevertingDecimalsERC7984 — TEST ONLY
/// @notice Claims ERC-7984 via ERC-165 but decimals() reverts. Used to
///         prove BlindGuard's constructor catch path rejects it.
contract RevertingDecimalsERC7984 {
    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == 0x4958f2a4 || interfaceId == 0x01ffc9a7;
    }

    function decimals() external pure returns (uint8) {
        revert("no decimals");
    }
}
