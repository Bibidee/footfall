// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice A minimal contract wallet, standing in for any smart-contract account (a multisig such as Safe, an ERC-4337 account): one owner
///         key makes it execute arbitrary calls, and it can receive tokens and native currency. Used only by tests, to show that Footfall
///         treats a contract wallet like any other address in every role (funder, builder, merchant, customer).
contract MockSmartWallet {
    address public immutable OWNER;

    constructor(address owner_) {
        OWNER = owner_;
    }

    receive() external payable {}

    function execute(address to, uint256 value, bytes calldata data) external returns (bytes memory result) {
        require(msg.sender == OWNER, "not owner");
        bool ok;
        (ok, result) = to.call{value: value}(data);
        if (!ok) {
            // Bubble the callee's revert data up unchanged so the caller sees the contract's own error.
            // solhint-disable-next-line no-inline-assembly
            assembly {
                revert(add(result, 32), mload(result))
            }
        }
    }
}
