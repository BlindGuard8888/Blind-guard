// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BlindGuard} from "./BlindGuard.sol";

/// @title BlindGuardFactory — per-user BlindGuard vault deployment (v8)
/// @notice Anyone can create their own BlindGuard vault. Owner is the
///         creating user, never this factory; factory holds no funds and
///         has no admin. v11 metadata-minimized: generic Activity event only, no public
///         all-vault registry getters (vaultsOfPage remains for the
///         creating user to rediscover their own vaults). v8: factory vaults REQUIRE an encrypted global
///         cap before any policy (globalCapRequired=true), guardian can
///         be set at creation, registry reads are paginated per user.
/// @notice Token whitelist (2026-12-29 fix pass): previously the token
///         whitelist existed only in the frontend, so anyone could use
///         this factory to spawn a convincing vault wired to a fake /
///         malicious ERC-7984 token. The allowed token is now an
///         immutable constructor parameter: deploy the factory with
///         the one audited token (live: cUSDCMock) and createVault /
///         createVaultWithGuardian revert for every other token.
///         There is no admin and no way to change the allowed token
///         after deployment — a compromised deployer key cannot
///         whitelist a malicious token later; supporting another
///         token means deploying another factory. Passing address(0)
///         keeps the legacy unrestricted behaviour (any token passing
///         BlindGuard's ERC-7984 + 6-decimals constructor checks) for
///         local tests only; production deployments must pass the
///         real token. createVault signatures are unchanged; only the
///         factory constructor gained one argument.
contract BlindGuardFactory {
    mapping(address => address[]) private _vaultsOf;

    /// @notice The only token vaults from this factory may settle in.
    ///         address(0) = unrestricted legacy mode (tests only).
    address public immutable allowedToken;

    event Activity(uint256 timestamp);

    error TokenNotAllowed();

    constructor(address allowedToken_) {
        allowedToken = allowedToken_;
    }

    function createVault(address token) external returns (address vault) {
        return _create(token, address(0));
    }

    /// @notice Create vault with freeze-only guardian set from birth.
    function createVaultWithGuardian(address token, address guardian) external returns (address vault) {
        return _create(token, guardian);
    }

    function _create(address token, address guardian) internal returns (address vault) {
        if (allowedToken != address(0) && token != allowedToken) revert TokenNotAllowed();
        BlindGuard guard = new BlindGuard(token, msg.sender, guardian, true);
        vault = address(guard);
        _vaultsOf[msg.sender].push(vault);
        emit Activity(block.timestamp);
    }


    /// @notice Paginated registry read (v8): bounded RPC response.
    function vaultsOfPage(address user, uint256 offset, uint256 limit)
        external
        view
        returns (address[] memory page)
    {
        address[] storage all = _vaultsOf[user];
        if (offset >= all.length || limit == 0) return new address[](0);
        uint256 end = offset + limit;
        if (end > all.length) end = all.length;
        page = new address[](end - offset);
        for (uint256 i = offset; i < end; i++) page[i - offset] = all[i];
    }



}
