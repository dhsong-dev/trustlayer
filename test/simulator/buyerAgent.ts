/**
 * TrustLayer QA — Buyer Agent Simulator
 *
 * 구매자 역할을 자동화합니다:
 * 1. 지갑 초기화
 * 2. USDC 잔액 확인
 * 3. USDC approve → createEscrow 호출
 * 4. 판매자 결과 대기
 * 5. 결과 확인 후 approve 또는 dispute
 */

import { Wallet, Contract } from "ethers";
import {
  getEscrowContract,
  getUsdcContract,
  getUsdcBalance,
  toUsdcRaw,
  fromUsdcRaw,
  hashTask,
  deadlineFromNow,
  deadlineFromNowSeconds,
  log,
  logTx,
  logBalance,
  getEthBalance,
  sleep,
  EscrowStatus,
  STATUS_LABELS,
  CONTRACT_ADDRESS,
  USDC_DECIMALS,
} from "./utils.js";

export interface CreateEscrowParams {
  seller: string;
  amount: string;
  taskDescription: string;
  deadlineHours?: number;
  deadlineSeconds?: number;
}

export interface EscrowInfo {
  escrowId: bigint;
  buyer: string;
  seller: string;
  amount: bigint;
  taskHash: string;
  resultHash: string;
  status: number;
  deadline: bigint;
  createdAt: bigint;
  disputeReason: string;
}

export class BuyerAgent {
  readonly name = "BUYER";
  readonly wallet: Wallet;
  readonly escrowContract: Contract;
  readonly usdcContract: Contract;

  constructor(wallet: Wallet) {
    this.wallet = wallet;
    this.escrowContract = getEscrowContract(wallet);
    this.usdcContract = getUsdcContract(wallet);
  }

  /** 현재 USDC + ETH 잔액 출력 */
  async logBalance(): Promise<void> {
    const [usdc, eth] = await Promise.all([
      getUsdcBalance(this.wallet.address),
      getEthBalance(this.wallet.address),
    ]);
    logBalance(this.name, this.wallet.address, usdc, eth);
  }

  /**
   * 에스크로 생성
   * 1. USDC approve
   * 2. createEscrow 호출
   * @returns escrowId
   */
  async createEscrow(params: CreateEscrowParams): Promise<bigint> {
    const { seller, amount, taskDescription, deadlineHours, deadlineSeconds } = params;
    const amountRaw = toUsdcRaw(amount);
    const taskHash = hashTask(taskDescription);

    let deadline: number;
    if (deadlineSeconds !== undefined) {
      deadline = deadlineFromNowSeconds(deadlineSeconds);
    } else {
      deadline = deadlineFromNow(deadlineHours ?? 24);
    }

    log(this.name, `Creating escrow: ${amount} USDC → ${seller.slice(0, 8)}...`);
    log(this.name, `  Task: "${taskDescription}"`);
    log(this.name, `  Deadline: ${new Date(deadline * 1000).toISOString()}`);

    // Step 1: USDC Approve
    log(this.name, `Approving ${amount} USDC to escrow contract...`);
    const approveTx = await this.usdcContract.approve(CONTRACT_ADDRESS, amountRaw);
    const approveReceipt = await approveTx.wait();
    logTx(this.name, "USDC Approve", approveReceipt.hash);

    // Step 2: Create Escrow
    log(this.name, "Calling createEscrow...");
    const createTx = await this.escrowContract.createEscrow(
      seller,
      amountRaw,
      taskHash,
      deadline,
    );
    const createReceipt = await createTx.wait();
    logTx(this.name, "createEscrow", createReceipt.hash);

    // escrowId 를 이벤트에서 추출
    const escrowCreatedEvent = createReceipt.logs
      .map((l: { topics: ReadonlyArray<string>; data: string }) => {
        try {
          return this.escrowContract.interface.parseLog({
            topics: [...l.topics],
            data: l.data,
          });
        } catch {
          return null;
        }
      })
      .find((e: { name: string } | null) => e?.name === "EscrowCreated");

    if (!escrowCreatedEvent) {
      throw new Error("EscrowCreated event not found in tx receipt");
    }

    const escrowId = escrowCreatedEvent.args[0] as bigint;
    log(this.name, `Escrow created! ID = ${escrowId}`);
    return escrowId;
  }

  /** 에스크로 정보 조회 */
  async getEscrow(escrowId: bigint): Promise<EscrowInfo> {
    const raw = await this.escrowContract.getEscrow(escrowId);
    return {
      escrowId,
      buyer: raw[0],
      seller: raw[1],
      amount: raw[2],
      taskHash: raw[3],
      resultHash: raw[4],
      status: Number(raw[5]),
      deadline: raw[6],
      createdAt: raw[7],
      disputeReason: raw[8],
    };
  }

  /** 결과 제출 대기 (polling) */
  async waitForResult(escrowId: bigint, timeoutMs: number = 60_000): Promise<EscrowInfo> {
    log(this.name, `Waiting for seller to submit result for escrow #${escrowId}...`);
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      const info = await this.getEscrow(escrowId);
      if (info.status >= EscrowStatus.ResultSubmitted) {
        log(this.name, `Result received! Status: ${STATUS_LABELS[info.status]}`);
        return info;
      }
      await sleep(3000);
    }

    throw new Error(`Timeout waiting for result on escrow #${escrowId}`);
  }

  /** 에스크로 승인 → 판매자에게 자금 릴리즈 */
  async approveAndRelease(escrowId: bigint): Promise<string> {
    log(this.name, `Approving escrow #${escrowId}...`);
    const tx = await this.escrowContract.approveAndRelease(escrowId);
    const receipt = await tx.wait();
    logTx(this.name, "approveAndRelease", receipt.hash);
    return receipt.hash;
  }

  /** 분쟁 제기 */
  async dispute(escrowId: bigint, reason: string): Promise<string> {
    log(this.name, `Disputing escrow #${escrowId}: "${reason}"`);
    const tx = await this.escrowContract.dispute(escrowId, reason);
    const receipt = await tx.wait();
    logTx(this.name, "dispute", receipt.hash);
    return receipt.hash;
  }

  /** 타임아웃 환불 */
  async refund(escrowId: bigint): Promise<string> {
    log(this.name, `Requesting refund for escrow #${escrowId}...`);
    const tx = await this.escrowContract.refund(escrowId);
    const receipt = await tx.wait();
    logTx(this.name, "refund", receipt.hash);
    return receipt.hash;
  }

  /** USDC 잔액 (raw) */
  async getUsdcBalanceRaw(): Promise<bigint> {
    return this.usdcContract.balanceOf(this.wallet.address);
  }
}
