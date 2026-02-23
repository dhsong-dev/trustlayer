// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ITrustLayerEscrow
 * @notice AI 에이전트 간 USDC 에스크로 인터페이스
 */
interface ITrustLayerEscrow {
    // ============================================
    // Enums
    // ============================================

    enum EscrowStatus {
        Created,        // 0 — 미사용 (createEscrow 시 바로 Funded)
        Funded,         // 1
        ResultSubmitted,// 2
        Approved,       // 3 — 미사용 (approveAndRelease로 바로 Released)
        Disputed,       // 4
        Released,       // 5
        Refunded,       // 6
        Resolved        // 7
    }

    // ============================================
    // Structs
    // ============================================

    struct Escrow {
        address buyer;
        address seller;
        uint256 amount;
        bytes32 taskHash;
        bytes32 resultHash;
        EscrowStatus status;
        uint256 deadline;
        uint256 createdAt;
        string disputeReason;
    }

    // ============================================
    // Events
    // ============================================

    event EscrowCreated(
        uint256 indexed escrowId,
        address indexed buyer,
        address indexed seller,
        uint256 amount,
        bytes32 taskHash,
        uint256 deadline
    );

    event ResultSubmitted(
        uint256 indexed escrowId,
        bytes32 resultHash
    );

    event EscrowReleased(
        uint256 indexed escrowId,
        uint256 sellerAmount,
        uint256 feeAmount
    );

    event EscrowRefunded(
        uint256 indexed escrowId,
        uint256 buyerAmount
    );

    event DisputeRaised(
        uint256 indexed escrowId,
        address indexed raisedBy,
        string reason
    );

    event DisputeResolved(
        uint256 indexed escrowId,
        uint256 buyerAmount,
        uint256 sellerAmount
    );

    // ============================================
    // Mutative Functions
    // ============================================

    /**
     * @notice 에스크로 생성 및 USDC 락업
     * @param seller 판매자 주소
     * @param amount USDC 금액 (6 decimals raw)
     * @param taskHash 작업 설명의 keccak256 해시
     * @param deadline 마감 unix timestamp
     * @return escrowId 생성된 에스크로 ID
     */
    function createEscrow(
        address seller,
        uint256 amount,
        bytes32 taskHash,
        uint256 deadline
    ) external returns (uint256 escrowId);

    /**
     * @notice 판매자가 작업 결과 제출
     * @param escrowId 에스크로 ID
     * @param resultHash 결과 데이터의 keccak256 해시
     */
    function submitResult(uint256 escrowId, bytes32 resultHash) external;

    /**
     * @notice 구매자가 결과 승인 및 대금 릴리즈
     * @param escrowId 에스크로 ID
     */
    function approveAndRelease(uint256 escrowId) external;

    /**
     * @notice 분쟁 제기 (구매자 또는 판매자)
     * @param escrowId 에스크로 ID
     * @param reason 분쟁 사유
     */
    function dispute(uint256 escrowId, string calldata reason) external;

    /**
     * @notice 데드라인 초과 시 환불 (누구나 호출 가능)
     * @param escrowId 에스크로 ID
     */
    function refund(uint256 escrowId) external;

    /**
     * @notice 분쟁 중재 (owner만)
     * @param escrowId 에스크로 ID
     * @param buyerPercent 구매자 몫 (0~100)
     */
    function resolveDispute(uint256 escrowId, uint256 buyerPercent) external;

    // ============================================
    // View Functions
    // ============================================

    /**
     * @notice 에스크로 데이터 조회
     * @param escrowId 에스크로 ID
     * @return 에스크로 전체 데이터
     */
    function getEscrow(uint256 escrowId) external view returns (Escrow memory);

    /**
     * @notice 총 에스크로 수 조회
     * @return 총 에스크로 카운트
     */
    function getEscrowCount() external view returns (uint256);

    /**
     * @notice 수수료 수취 주소 조회
     * @return 수수료 수취 주소
     */
    function getFeeCollector() external view returns (address);
}
