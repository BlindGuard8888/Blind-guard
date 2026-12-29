// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "../interfaces/IERC7984.sol";

/// @title PartialTransferERC7984 — TEST ONLY (mutation-killer mock)
/// @notice Like MockERC7984, but every transfer moves at most 10_000_000
///         base units (10 USD at 6 decimals) and honestly returns the
///         partial amount moved. Used to prove BlindGuard's lastResult
///         reflects accounted == amount, not merely the policy check.
contract PartialTransferERC7984 is IERC7984, ZamaMultiChainConfig {
    /// @notice Mirrors OZ ERC7984: transfer from a never-funded
    ///         (uninitialized-balance) sender reverts (phase 9).
    error ERC7984ZeroBalance(address account);

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    function name() external pure returns (string memory) { return "Partial (Mock)"; }
    function symbol() external pure returns (string memory) { return "cUSDCMock"; }
    function decimals() external pure returns (uint8) { return 6; }
    function contractURI() external pure returns (string memory) { return ""; }
    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == 0x4958f2a4 || interfaceId == 0x01ffc9a7;
    }
    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }
    function isOperator(address holder, address spender) public view returns (bool) {
        return _operators[holder][spender] >= block.timestamp;
    }
    function setOperator(address spender, uint48 until) external {
        _operators[msg.sender][spender] = until;
        emit OperatorSet(msg.sender, spender, until);
    }
    function mint(address to, externalEuint64 encryptedAmount, bytes calldata inputProof) external {
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        _balances[to] = FHE.add(_balances[to], amount);
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);
    }
    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        return _transfer(msg.sender, to, amount);
    }
    function confidentialTransfer(address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external returns (euint64)
    {
        return _transfer(msg.sender, to, FHE.fromExternal(encryptedAmount, inputProof));
    }
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64) {
        require(isOperator(from, msg.sender), "not operator");
        return _transfer(from, to, amount);
    }
    function confidentialTransferFrom(address from, address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external returns (euint64)
    {
        require(isOperator(from, msg.sender), "not operator");
        return _transfer(from, to, FHE.fromExternal(encryptedAmount, inputProof));
    }
    function _transfer(address from, address to, euint64 amount) internal returns (euint64 transferred) {
        if (!FHE.isInitialized(_balances[from])) revert ERC7984ZeroBalance(from);
        euint64 cap = FHE.asEuint64(uint64(10_000_000)); // moves at most 10 USD
        euint64 wanted = FHE.select(FHE.le(amount, cap), amount, cap);
        ebool enough = FHE.le(wanted, _balances[from]);
        transferred = FHE.select(enough, wanted, _balances[from]);
        _balances[from] = FHE.sub(_balances[from], transferred);
        _balances[to] = FHE.add(_balances[to], transferred);
        FHE.allowThis(_balances[from]);
        FHE.allow(_balances[from], from);
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);
        FHE.allowThis(transferred);
        FHE.allow(transferred, from);
        FHE.allow(transferred, to);
        emit ConfidentialTransfer(from, to, transferred);
    }
}
