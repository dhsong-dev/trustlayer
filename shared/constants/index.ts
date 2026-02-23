/**
 * TrustLayer Shared Constants
 * 모든 에이전트가 참조하는 공유 상수
 */

// ============================================
// Network
// ============================================

export const CHAIN_ID_SEPOLIA = 84532;
export const CHAIN_ID_MAINNET = 8453;
export const NETWORK_SEPOLIA = "base-sepolia";
export const NETWORK_MAINNET = "base";

// ============================================
// USDC Addresses
// ============================================

export const USDC_SEPOLIA = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const USDC_MAINNET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const USDC_DECIMALS = 6;

// ============================================
// x402
// ============================================

export const X402_FACILITATOR_TESTNET = "https://www.x402.org/facilitator";
export const X402_FACILITATOR_MAINNET = "https://x402.org/facilitator"; // TBD

// ============================================
// Fee
// ============================================

export const FEE_BASIS_POINTS = 50;              // 0.5% = 50 basis points (matches contract)
export const BASIS_POINTS_DENOMINATOR = 10000;   // 100% = 10000 (matches contract)
export const MIN_FEE_USD = 0.01;
export const MAX_FEE_USD = 50;

// ============================================
// API
// ============================================

export const ESCROW_CREATE_PRICE = "$0.01";
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;

// ============================================
// Escrow
// ============================================

export const MIN_DEADLINE_HOURS = 1;
export const MAX_DEADLINE_HOURS = 720; // 30 days
export const MIN_ESCROW_AMOUNT = 0.01; // $0.01 USDC
