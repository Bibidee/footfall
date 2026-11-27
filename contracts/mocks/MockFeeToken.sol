// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @dev Test-only token that burns `feeBps` of every transfer once enabled (default 0), to
///      exercise balance-delta checks.
contract MockFeeToken is ERC20 {
    uint256 public feeBps;

    constructor() ERC20("Fee Token", "FEE") {}

    function setFeeBps(uint256 bps) external {
        feeBps = bps;
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value * feeBps / 10_000;
            super._update(from, address(0), fee);
            super._update(from, to, value - fee);
        } else {
            super._update(from, to, value);
        }
    }
}
