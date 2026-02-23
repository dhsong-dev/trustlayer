/**
 * TrustLayer QA — Simulator Utilities
 *
 * 지갑 초기화, USDC 잔액 조회, 컨트랙트 헬퍼, 로깅 등
 * 모든 시뮬레이터/E2E 테스트가 공유합니다.
 */

import { ethers, Contract, Wallet, JsonRpcProvider, formatUnits, parseUnits } from "ethers";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

// .env 로딩 (test/ 디렉토리 기준)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// ============================================
// Constants (shared에서 직접 값 사용 — ABI 미생성 상태 대비)
// ============================================

export const USDC_DECIMALS = 6;
export const USDC_ADDRESS = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const FEE_BASIS_POINTS = 50;
export const BASIS_POINTS_DENOMINATOR = 10_000;
export const RPC_URL = process.env.RPC_URL || "https://sepolia.base.org";
export const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS || "";
export const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";

// ============================================
// ERC-20 Minimal ABI (USDC)
// ============================================

export const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
] as const;

// ============================================
// TrustLayerEscrow ABI
// Chain Agent가 /shared/abi/ 에 내보내기 전까지 인라인 정의
// ============================================

export const ESCROW_ABI = [
  // --- Write functions ---
  "function createEscrow(address seller, uint256 amount, bytes32 taskHash, uint256 deadline) external returns (uint256)",
  "function submitResult(uint256 escrowId, bytes32 resultHash) external",
  "function approveAndRelease(uint256 escrowId) external",
  "function dispute(uint256 escrowId, string calldata reason) external",
  "function refund(uint256 escrowId) external",
  "function resolveDispute(uint256 escrowId, uint256 buyerPercent) external",

  // --- Read functions ---
  "function getEscrow(uint256 escrowId) external view returns (tuple(address buyer, address seller, uint256 amount, bytes32 taskHash, bytes32 resultHash, uint8 status, uint256 deadline, uint256 createdAt, string disputeReason))",
  "function getEscrowCount() external view returns (uint256)",
  "function getFeeCollector() external view returns (address)",
  "function FEE_BASIS_POINTS() external view returns (uint256)",
  "function BASIS_POINTS_DENOMINATOR() external view returns (uint256)",
  "function owner() external view returns (address)",

  // --- Events ---
  "event EscrowCreated(uint256 indexed escrowId, address indexed buyer, address indexed seller, uint256 amount, bytes32 taskHash, uint256 deadline)",
  "event ResultSubmitted(uint256 indexed escrowId, bytes32 resultHash)",
  "event EscrowReleased(uint256 indexed escrowId, uint256 sellerAmount, uint256 feeAmount)",
  "event EscrowRefunded(uint256 indexed escrowId, uint256 buyerAmount)",
  "event DisputeRaised(uint256 indexed escrowId, address indexed raisedBy, string reason)",
  "event DisputeResolved(uint256 indexed escrowId, uint256 buyerAmount, uint256 sellerAmount)",
] as const;

// ============================================
// Escrow Status enum (on-chain 값과 동일)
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

export const STATUS_LABELS: Record<number, string> = {
  0: "Created",
  1: "Funded",
  2: "ResultSubmitted",
  3: "Approved",
  4: "Disputed",
  5: "Released",
  6: "Refunded",
  7: "Resolved",
};

// ============================================
// Provider & Wallet
// ============================================

let _provider: JsonRpcProvider | null = null;

/** JSON-RPC provider (Base Sepolia) */
export function getProvider(): JsonRpcProvider {
  if (!_provider) {
    _provider = new JsonRpcProvider(RPC_URL);
  }
  return _provider;
}

/** 프라이빗 키로 Wallet 생성 */
export function createWallet(privateKey: string): Wallet {
  return new Wallet(privateKey, getProvider());
}

/** Buyer 지갑 (환경변수) */
export function getBuyerWallet(): Wallet {
  const key = process.env.BUYER_PRIVATE_KEY;
  if (!key) throw new Error("BUYER_PRIVATE_KEY not set in .env");
  return createWallet(key);
}

/** Seller 지갑 (환경변수) */
export function getSellerWallet(): Wallet {
  const key = process.env.SELLER_PRIVATE_KEY;
  if (!key) throw new Error("SELLER_PRIVATE_KEY not set in .env");
  return createWallet(key);
}

// ============================================
// Contract Instances
// ============================================

/** TrustLayerEscrow 컨트랙트 인스턴스 */
export function getEscrowContract(signer: Wallet): Contract {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CONTRACT_ADDRESS not set in .env");
  }
  return new Contract(CONTRACT_ADDRESS, ESCROW_ABI, signer);
}

/** USDC 컨트랙트 인스턴스 */
export function getUsdcContract(signer: Wallet): Contract {
  return new Contract(USDC_ADDRESS, ERC20_ABI, signer);
}

// ============================================
// USDC Helpers
// ============================================

/** USDC 잔액 조회 (human readable) */
export async function getUsdcBalance(address: string): Promise<string> {
  const provider = getProvider();
  const usdc = new Contract(USDC_ADDRESS, ERC20_ABI, provider);
  const balance: bigint = await usdc.balanceOf(address);
  return formatUnits(balance, USDC_DECIMALS);
}

/** USDC 잔액 조회 (raw bigint) */
export async function getUsdcBalanceRaw(address: string): Promise<bigint> {
  const provider = getProvider();
  const usdc = new Contract(USDC_ADDRESS, ERC20_ABI, provider);
  return usdc.balanceOf(address);
}

/** USDC approve (에스크로 컨트랙트에 전송 권한 부여) */
export async function approveUsdc(
  signer: Wallet,
  spender: string,
  amount: string,
): Promise<ethers.TransactionReceipt> {
  const usdc = getUsdcContract(signer);
  const amountRaw = parseUnits(amount, USDC_DECIMALS);
  const tx = await usdc.approve(spender, amountRaw);
  const receipt = await tx.wait();
  return receipt;
}

/** ETH 잔액 조회 */
export async function getEthBalance(address: string): Promise<string> {
  const provider = getProvider();
  const balance = await provider.getBalance(address);
  return ethers.formatEther(balance);
}

// ============================================
// Amount Conversions
// ============================================

/** 사람이 읽는 USDC → raw 단위 (6 decimals) */
export function toUsdcRaw(amount: string): bigint {
  return parseUnits(amount, USDC_DECIMALS);
}

/** Raw USDC → 사람이 읽는 형태 */
export function fromUsdcRaw(amountRaw: bigint): string {
  return formatUnits(amountRaw, USDC_DECIMALS);
}

// ============================================
// Fee Calculations (오프체인 검증용)
// ============================================

/** 수수료 계산 (raw 단위) */
export function calculateFee(amountRaw: bigint): bigint {
  return (amountRaw * BigInt(FEE_BASIS_POINTS)) / BigInt(BASIS_POINTS_DENOMINATOR);
}

/** 판매자 수령액 = amount - fee */
export function calculateSellerAmount(amountRaw: bigint): bigint {
  return amountRaw - calculateFee(amountRaw);
}

// ============================================
// Task Hash
// ============================================

/** 작업 설명을 keccak256 해시로 변환 */
export function hashTask(taskDescription: string): string {
  return ethers.keccak256(ethers.toUtf8Bytes(taskDescription));
}

/** 결과 데이터를 keccak256 해시로 변환 */
export function hashResult(resultData: string): string {
  return ethers.keccak256(ethers.toUtf8Bytes(resultData));
}

// ============================================
// Deadline
// ============================================

/** 현재로부터 N시간 후 Unix timestamp */
export function deadlineFromNow(hours: number): number {
  return Math.floor(Date.now() / 1000) + hours * 3600;
}

/** 현재로부터 N초 후 Unix timestamp (테스트용 짧은 deadline) */
export function deadlineFromNowSeconds(seconds: number): number {
  return Math.floor(Date.now() / 1000) + seconds;
}

// ============================================
// Logging
// ============================================

export function log(agent: string, message: string): void {
  const ts = new Date().toISOString().slice(11, 23);
  console.log(`[${ts}] [${agent}] ${message}`);
}

export function logTx(agent: string, action: string, txHash: string): void {
  log(agent, `${action} — tx: ${txHash}`);
  log(agent, `  ↳ https://sepolia.basescan.org/tx/${txHash}`);
}

export function logBalance(agent: string, address: string, usdc: string, eth: string): void {
  log(agent, `Balance of ${address.slice(0, 8)}...${address.slice(-4)}: ${usdc} USDC | ${eth} ETH`);
}

// ============================================
// Wait / Sleep
// ============================================

/** ms 단위 대기 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 블록이 컨펌될 때까지 대기 */
export async function waitForBlock(blockCount: number = 1): Promise<void> {
  const provider = getProvider();
  const start = await provider.getBlockNumber();
  log("UTIL", `Waiting for ${blockCount} block(s) from #${start}...`);

  return new Promise((resolve) => {
    const check = async () => {
      const current = await provider.getBlockNumber();
      if (current >= start + blockCount) {
        resolve();
      } else {
        setTimeout(check, 2000);
      }
    };
    check();
  });
}

// ============================================
// Assertions (시뮬레이터용 간단 검증)
// ============================================

/** 두 값이 같은지 확인 (bigint friendly) */
export function assertEq(actual: unknown, expected: unknown, label: string): void {
  const a = typeof actual === "bigint" ? actual.toString() : actual;
  const e = typeof expected === "bigint" ? expected.toString() : expected;
  if (a !== e) {
    throw new Error(`ASSERT FAILED [${label}]: expected ${e}, got ${a}`);
  }
  log("ASSERT", `✓ ${label}`);
}

/** 값이 truthy인지 확인 */
export function assertTrue(value: unknown, label: string): void {
  if (!value) {
    throw new Error(`ASSERT FAILED [${label}]: expected truthy, got ${value}`);
  }
  log("ASSERT", `✓ ${label}`);
}

// ============================================
// Environment Validation
// ============================================

/** 필수 환경변수가 설정되었는지 검증 */
export function validateEnv(): void {
  const required = ["BUYER_PRIVATE_KEY", "SELLER_PRIVATE_KEY", "CONTRACT_ADDRESS"];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}\n` +
        `Copy .env.example to .env and fill in the values.`,
    );
  }
}

/** 지갑 잔액 프리플라이트 체크 */
export async function preflight(): Promise<{
  buyer: Wallet;
  seller: Wallet;
  contract: string;
}> {
  validateEnv();

  const buyer = getBuyerWallet();
  const seller = getSellerWallet();

  log("PREFLIGHT", "=== TrustLayer QA Preflight Check ===");
  log("PREFLIGHT", `RPC:      ${RPC_URL}`);
  log("PREFLIGHT", `Contract: ${CONTRACT_ADDRESS}`);
  log("PREFLIGHT", `Buyer:    ${buyer.address}`);
  log("PREFLIGHT", `Seller:   ${seller.address}`);

  const [buyerUsdc, buyerEth, sellerUsdc, sellerEth] = await Promise.all([
    getUsdcBalance(buyer.address),
    getEthBalance(buyer.address),
    getUsdcBalance(seller.address),
    getEthBalance(seller.address),
  ]);

  logBalance("BUYER", buyer.address, buyerUsdc, buyerEth);
  logBalance("SELLER", seller.address, sellerUsdc, sellerEth);

  if (parseFloat(buyerEth) < 0.001) {
    throw new Error("Buyer has insufficient ETH for gas. Use Base Sepolia faucet.");
  }
  if (parseFloat(buyerUsdc) < 1) {
    throw new Error("Buyer has insufficient USDC for testing. Need at least 1 USDC.");
  }

  log("PREFLIGHT", "=== Preflight OK ===\n");

  return { buyer, seller, contract: CONTRACT_ADDRESS };
}
