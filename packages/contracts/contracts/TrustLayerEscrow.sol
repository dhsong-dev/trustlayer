// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ITrustLayerEscrow} from "./interfaces/ITrustLayerEscrow.sol";

/**
 * @title TrustLayerEscrow
 * @notice AI 에이전트 간 USDC 에스크로 컨트랙트
 * @dev Base Sepolia 체인에서 동작. 0.5% 수수료 모델.
 */
contract TrustLayerEscrow is ITrustLayerEscrow, ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    // ============================================
    // Constants
    // ============================================

    /// @notice 수수료율: 50 basis points = 0.5%
    uint256 public constant FEE_BASIS_POINTS = 50;

    /// @notice basis points 분모
    uint256 public constant BASIS_POINTS_DENOMINATOR = 10000;

    // ============================================
    // State
    // ============================================

    /// @notice USDC 토큰 주소
    IERC20 public immutable usdc;

    /// @notice 수수료 수취 주소
    address public feeCollector;

    /// @notice 에스크로 카운터 (다음 ID)
    uint256 private _nextEscrowId;

    /// @notice 에스크로 저장소
    mapping(uint256 => Escrow) private _escrows;

    // ============================================
    // Constructor
    // ============================================

    /**
     * @param usdcAddress USDC 토큰 컨트랙트 주소
     * @param initialOwner 컨트랙트 오너 (중재자)
     */
    constructor(address usdcAddress, address initialOwner) Ownable(initialOwner) {
        require(usdcAddress != address(0), "Invalid USDC address");
        usdc = IERC20(usdcAddress);
        feeCollector = initialOwner;
    }

    // ============================================
    // Modifiers
    // ============================================

    modifier escrowExists(uint256 escrowId) {
        require(escrowId < _nextEscrowId, "Escrow does not exist");
        _;
    }

    // ============================================
    // Mutative Functions
    // ============================================

    /// @inheritdoc ITrustLayerEscrow
    function createEscrow(
        address seller,
        uint256 amount,
        bytes32 taskHash,
        uint256 deadline
    ) external nonReentrant returns (uint256 escrowId) {
        require(amount > 0, "Amount must be greater than 0");
        require(seller != address(0), "Seller cannot be zero address");
        require(seller != msg.sender, "Seller cannot be buyer");
        require(deadline > block.timestamp, "Deadline must be in the future");

        escrowId = _nextEscrowId++;

        // Effects: 상태 변경 먼저
        _escrows[escrowId] = Escrow({
            buyer: msg.sender,
            seller: seller,
            amount: amount,
            taskHash: taskHash,
            resultHash: bytes32(0),
            status: EscrowStatus.Funded,
            deadline: deadline,
            createdAt: block.timestamp,
            disputeReason: ""
        });

        // Interactions: 외부 호출 마지막
        usdc.safeTransferFrom(msg.sender, address(this), amount);

        emit EscrowCreated(escrowId, msg.sender, seller, amount, taskHash, deadline);
    }

    /// @inheritdoc ITrustLayerEscrow
    function submitResult(
        uint256 escrowId,
        bytes32 resultHash
    ) external escrowExists(escrowId) nonReentrant {
        Escrow storage escrow = _escrows[escrowId];

        require(msg.sender == escrow.seller, "Only seller can submit");
        require(escrow.status == EscrowStatus.Funded, "Escrow not in Funded status");
        require(resultHash != bytes32(0), "Result hash cannot be empty");

        escrow.resultHash = resultHash;
        escrow.status = EscrowStatus.ResultSubmitted;

        emit ResultSubmitted(escrowId, resultHash);
    }

    /// @inheritdoc ITrustLayerEscrow
    function approveAndRelease(
        uint256 escrowId
    ) external escrowExists(escrowId) nonReentrant {
        Escrow storage escrow = _escrows[escrowId];

        require(msg.sender == escrow.buyer, "Only buyer can approve");
        require(escrow.status == EscrowStatus.ResultSubmitted, "Escrow not in ResultSubmitted status");

        // Effects
        escrow.status = EscrowStatus.Released;

        uint256 fee = _calculateFee(escrow.amount);
        uint256 sellerAmount = escrow.amount - fee;

        // Interactions
        usdc.safeTransfer(escrow.seller, sellerAmount);
        if (fee > 0) {
            usdc.safeTransfer(feeCollector, fee);
        }

        emit EscrowReleased(escrowId, sellerAmount, fee);
    }

    /// @inheritdoc ITrustLayerEscrow
    function dispute(
        uint256 escrowId,
        string calldata reason
    ) external escrowExists(escrowId) nonReentrant {
        Escrow storage escrow = _escrows[escrowId];

        require(
            msg.sender == escrow.buyer || msg.sender == escrow.seller,
            "Only buyer or seller can dispute"
        );
        require(
            escrow.status == EscrowStatus.Funded ||
            escrow.status == EscrowStatus.ResultSubmitted,
            "Cannot dispute in current status"
        );

        escrow.status = EscrowStatus.Disputed;
        escrow.disputeReason = reason;

        emit DisputeRaised(escrowId, msg.sender, reason);
    }

    /// @inheritdoc ITrustLayerEscrow
    function refund(
        uint256 escrowId
    ) external escrowExists(escrowId) nonReentrant {
        Escrow storage escrow = _escrows[escrowId];

        require(block.timestamp > escrow.deadline, "Deadline not yet passed");
        require(escrow.status == EscrowStatus.Funded, "Escrow not in Funded status");

        // Effects
        escrow.status = EscrowStatus.Refunded;

        // Interactions
        usdc.safeTransfer(escrow.buyer, escrow.amount);

        emit EscrowRefunded(escrowId, escrow.amount);
    }

    /// @inheritdoc ITrustLayerEscrow
    function resolveDispute(
        uint256 escrowId,
        uint256 buyerPercent
    ) external escrowExists(escrowId) nonReentrant onlyOwner {
        Escrow storage escrow = _escrows[escrowId];

        require(escrow.status == EscrowStatus.Disputed, "Escrow not in Disputed status");
        require(buyerPercent <= 100, "Buyer percent must be 0-100");

        // Effects
        escrow.status = EscrowStatus.Resolved;

        uint256 fee = _calculateFee(escrow.amount);
        uint256 distributable = escrow.amount - fee;
        uint256 buyerAmount = (distributable * buyerPercent) / 100;
        uint256 sellerAmount = distributable - buyerAmount;

        // Interactions
        if (buyerAmount > 0) {
            usdc.safeTransfer(escrow.buyer, buyerAmount);
        }
        if (sellerAmount > 0) {
            usdc.safeTransfer(escrow.seller, sellerAmount);
        }
        if (fee > 0) {
            usdc.safeTransfer(feeCollector, fee);
        }

        emit DisputeResolved(escrowId, buyerAmount, sellerAmount);
    }

    // ============================================
    // Admin Functions
    // ============================================

    /**
     * @notice 수수료 수취 주소 변경
     * @param newFeeCollector 새 수수료 수취 주소
     */
    function setFeeCollector(address newFeeCollector) external onlyOwner {
        require(newFeeCollector != address(0), "Invalid fee collector");
        feeCollector = newFeeCollector;
    }

    // ============================================
    // View Functions
    // ============================================

    /// @inheritdoc ITrustLayerEscrow
    function getEscrow(
        uint256 escrowId
    ) external view escrowExists(escrowId) returns (Escrow memory) {
        return _escrows[escrowId];
    }

    /// @inheritdoc ITrustLayerEscrow
    function getEscrowCount() external view returns (uint256) {
        return _nextEscrowId;
    }

    /// @inheritdoc ITrustLayerEscrow
    function getFeeCollector() external view returns (address) {
        return feeCollector;
    }

    // ============================================
    // Internal
    // ============================================

    /**
     * @dev 수수료 계산: (amount * 50) / 10000
     * @param amount 원금
     * @return fee 수수료
     */
    function _calculateFee(uint256 amount) internal pure returns (uint256) {
        return (amount * FEE_BASIS_POINTS) / BASIS_POINTS_DENOMINATOR;
    }
}
