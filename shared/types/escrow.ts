/**
 * TrustLayer Escrow Types
 * 
 * 이 파일은 모든 에이전트가 공유하는 인터페이스 정의입니다.
 * Architect Agent만 수정할 수 있습니다.
 * 다른 에이전트는 import만 합니다.
 */

// ============================================
// Enums
// ============================================

export enum EscrowStatus {
  Created = 0,
  Funded = 1,
  ResultSubmitted = 2,
  Approved = 3,
  Disputed = 4,
  Released = 5,
  Refunded = 6,
  Resolved = 7,
}

export enum DisputeReason {
  QualityIssue = "QUALITY_ISSUE",
  Incomplete = "INCOMPLETE",
  WrongResult = "WRONG_RESULT",
  NoDelivery = "NO_DELIVERY",
  Other = "OTHER",
}

// ============================================
// Core Data Types
// ============================================

/** On-chain 에스크로 데이터 */
export interface EscrowData {
  id: string;
  buyer: string;
  seller: string;
  amount: string;          // USDC amount (human readable, e.g. "10.00")
  amountRaw: string;       // USDC amount (raw, 6 decimals, e.g. "10000000")
  taskHash: string;        // keccak256 of task description
  resultHash: string | null;
  status: EscrowStatus;
  deadline: number;        // unix timestamp
  createdAt: number;       // unix timestamp
  fee: string;             // fee amount (human readable)
  disputeReason: string | null;
}

// ============================================
// API Request Types
// ============================================

export interface CreateEscrowRequest {
  seller: string;          // 0x address
  amount: string;          // "$10.00" 형태 또는 "10.00"
  taskDescription: string; // 작업 설명 (해시 생성용)
  deadlineHours: number;   // 마감까지 시간 (hours)
}

export interface SubmitResultRequest {
  resultHash: string;      // keccak256 of result data
  resultUrl?: string;      // optional: 결과물 URL
}

export interface DisputeRequest {
  reason: DisputeReason;
  description: string;     // 상세 사유
}

export interface ResolveDisputeRequest {
  buyerPercent: number;    // 0-100, 구매자 몫 %
}

export interface ListEscrowsQuery {
  buyer?: string;
  seller?: string;
  status?: EscrowStatus;
  page?: number;
  limit?: number;
}

// ============================================
// API Response Types
// ============================================

export interface CreateEscrowResponse {
  escrowId: string;
  txHash: string;
  status: EscrowStatus;
  deadline: number;
  amount: string;
  fee: string;
}

export interface TxResponse {
  txHash: string;
  status: EscrowStatus;
}

export interface ListEscrowsResponse {
  escrows: EscrowData[];
  total: number;
  page: number;
  limit: number;
}

export interface HealthResponse {
  ok: boolean;
  blockNumber: number;
  contractAddress: string;
  network: string;
  timestamp: number;
}

export interface ErrorResponse {
  error: string;
  code: string;
  details?: string;
}

// ============================================
// API Routes
// ============================================

export const API_ROUTES = {
  CREATE:   "POST /escrow/create",       // x402 결제 필요 ($0.01)
  GET:      "GET /escrow/:id",           // 무료
  SUBMIT:   "POST /escrow/:id/submit",   // 판매자만
  APPROVE:  "POST /escrow/:id/approve",  // 구매자만
  DISPUTE:  "POST /escrow/:id/dispute",  // 양쪽 다
  RESOLVE:  "POST /escrow/:id/resolve",  // 오너(중재자)만
  REFUND:   "POST /escrow/:id/refund",   // 데드라인 후 누구나
  LIST:     "GET /escrows",              // 무료
  HEALTH:   "GET /health",              // 무료
} as const;

// ============================================
// Contract Events (for indexing)
// ============================================

export interface EscrowCreatedEvent {
  escrowId: string;
  buyer: string;
  seller: string;
  amount: string;
  taskHash: string;
  deadline: number;
}

export interface ResultSubmittedEvent {
  escrowId: string;
  resultHash: string;
}

export interface EscrowReleasedEvent {
  escrowId: string;
  sellerAmount: string;
  feeAmount: string;
}

export interface EscrowRefundedEvent {
  escrowId: string;
  buyerAmount: string;
}

export interface DisputeRaisedEvent {
  escrowId: string;
  raisedBy: string;
  reason: string;
}

export interface DisputeResolvedEvent {
  escrowId: string;
  buyerAmount: string;
  sellerAmount: string;
}
