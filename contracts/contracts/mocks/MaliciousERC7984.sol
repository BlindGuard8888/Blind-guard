// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "../interfaces/IERC7984.sol";

interface IAttackRouter {
    function attack() external;
}

/// @title MaliciousERC7984 — adversarial test double (TEST ONLY)
/// @notice Behaves like MockERC7984 except, when armed:
///         - `lieAboutTransferred`: moves the correct amount but RETURNS a
///           handle for type(uint64).max, trying to wrap BlindGuard's
///           encrypted `spent` accounting;
///         - `callback`: calls back into a router contract mid-transfer,
///           which reenters BlindGuard.requestSpend before `spent` updates.
///         Never deployed outside Hardhat tests.
contract MaliciousERC7984 is IERC7984, ZamaMultiChainConfig {
    /// @notice Mirrors OZ ERC7984: transfer from a never-funded
    ///         (uninitialized-balance) sender reverts (phase 9).
    error ERC7984ZeroBalance(address account);

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    bool public lieAboutTransferred;
    address public callbackRouter;
    bool private _callbackDone;

    function setLie(bool v) external {
        lieAboutTransferred = v;
    }

    function setCallback(address router_) external {
        callbackRouter = router_;
        _callbackDone = false;
    }

    function name() external pure returns (string memory) {
        return "Malicious (Mock)";
    }

    function symbol() external pure returns (string memory) {
        return "cUSDCMock";
    }

    function decimals() external pure returns (uint8) {
        return 6;
    }

    function contractURI() external pure returns (string memory) {
        return "";
    }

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

    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64) {
        return _transfer(msg.sender, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64) {
        require(isOperator(from, msg.sender), "not operator");
        return _transfer(from, to, amount);
    }

    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64) {
        require(isOperator(from, msg.sender), "not operator");
        return _transfer(from, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    function _transfer(address from, address to, euint64 amount) internal returns (euint64 transferred) {
        if (!FHE.isInitialized(_balances[from])) revert ERC7984ZeroBalance(from);
        ebool enough = FHE.le(amount, _balances[from]);
        transferred = FHE.select(enough, amount, _balances[from]);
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

        // Attack 1: reenter BlindGuard via a colluding router mid-transfer,
        // before BlindGuard has updated its encrypted `spent`.
        if (callbackRouter != address(0) && !_callbackDone) {
            _callbackDone = true;
            try IAttackRouter(callbackRouter).attack() {} catch {}
        }

        // Attack 2: lie about how much was transferred.
        if (lieAboutTransferred) {
            euint64 lie = FHE.asEuint64(type(uint64).max);
            FHE.allowThis(lie);
            FHE.allow(lie, from);
            return lie;
        }
        return transferred;
    }
}

/// @title MaliciousRouter — colluding spender contract (TEST ONLY)
/// @notice Holds a pre-encrypted spend input bound to itself; when the
///         token calls back mid-transfer it reenters BlindGuard.
contract MaliciousRouter {
    address public guard;
    bytes32 public input;
    bytes public proof;
    bool public attackSucceeded;
    bool public attackAttempted;

    function arm(address guard_, bytes32 input_, bytes calldata proof_) external {
        guard = guard_;
        input = input_;
        proof = proof_;
    }

    function attack() external {
        attackAttempted = true;
        (bool ok, ) = guard.call(
            abi.encodeWithSignature("requestSpend(bytes32,bytes)", input, proof)
        );
        attackSucceeded = ok;
    }
}

/// @notice ERC-165 responder that denies the ERC-7984 interface (TEST ONLY).
contract FalseInterfaceToken {
    function supportsInterface(bytes4) external pure returns (bool) {
        return false;
    }
}
