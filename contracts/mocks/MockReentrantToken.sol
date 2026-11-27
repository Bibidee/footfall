// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @dev Test-only hostile token. During transfer/transferFrom it calls back into a target
///      with configured calldata and records whether the re-entrant call succeeded.
contract MockReentrantToken is ERC20 {
    address public hookTarget;
    bytes public payload;
    bool public armed;
    bool public attacked;
    bool public attackSucceeded;

    constructor() ERC20("Hostile", "EVIL") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address target_, bytes calldata payload_) external {
        hookTarget = target_;
        payload = payload_;
        armed = true;
        attacked = false;
        attackSucceeded = false;
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (armed && from != address(0) && to != address(0)) {
            armed = false;
            attacked = true;
            (bool ok,) = hookTarget.call(payload);
            attackSucceeded = ok;
        }
    }
}
