// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title MockUSDC
 * @notice 테스트용 USDC 목업. 누구나 mint 가능.
 */
contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    /**
     * @notice USDC는 6 decimals
     */
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /**
     * @notice 테스트용 민팅
     * @param to 수령 주소
     * @param amount 금액 (6 decimals)
     */
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
