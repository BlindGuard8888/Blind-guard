// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/// @title Minimal ERC-7984 confidential fungible token interface
/// @notice Subset of EIP-7984 (interface id 0x4958f2a4) used by BlindGuard.
///         The live BSC-testnet cUSDCMock
///         (0xbD875FBC6048461f703691793049Da082CeF9e78) was verified onchain
///         to return supportsInterface(0x4958f2a4) == true, name
///         "Confidential USDC (Mock)", symbol "cUSDCMock", decimals 6,
///         underlying USDCMock 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC.
interface IERC165 {
    function supportsInterface(bytes4 interfaceId) external view returns (bool);
}

interface IERC7984 {
    event ConfidentialTransfer(address indexed from, address indexed to, euint64 amount);
    event OperatorSet(address indexed holder, address indexed spender, uint48 until);

    function name() external view returns (string memory);
    function symbol() external view returns (string memory);
    function decimals() external view returns (uint8);
    function contractURI() external view returns (string memory);
    function confidentialBalanceOf(address account) external view returns (euint64);
    function isOperator(address holder, address spender) external view returns (bool);
    function setOperator(address spender, uint48 until) external;

    /// @notice Transfer an existing encrypted handle. Caller must grant the
    ///         token transient ACL access to `amount` first
    ///         (FHE.allowTransient(amount, token)).
    /// @return transferred The amount actually moved (may be less if the
    ///         caller's confidential balance is insufficient).
    function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred);

    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64 transferred);

    function confidentialTransferFrom(
        address from,
        address to,
        euint64 amount
    ) external returns (euint64 transferred);

    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64 transferred);
}

/// @notice ERC-7984 ERC-20 wrapper surface (shield / unshield), as exposed by
///         the live cUSDCMock wrapper on BSC testnet.
interface IERC7984Wrapper is IERC7984 {
    function underlying() external view returns (address);
    function rate() external view returns (uint256);
    /// @notice Shield: pull `amount` of underlying ERC-20 from caller and mint
    ///         confidential tokens to `to`.
    function wrap(address to, uint256 amount) external returns (euint64);
    /// @notice Unshield: burn confidential tokens and release underlying.
    function unwrap(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (bytes32 requestId);
}
