/**
 * TrustLayer QA — Seller Agent Simulator
 *
 * 판매자 역할을 자동화합니다:
 * 1. 지갑 초기화
 * 2. 에스크로 생성 이벤트 리스닝
 * 3. 작업 수행 (mock — 해시 생성)
 * 4. submitResult 호출
 * 5. 릴리즈 대기 → USDC 잔액 확인
 */

import { Wallet, Contract } from "ethers";
import {
  getEscrowContract,
  getUsdcContract,
  getUsdcBalance,
  getEthBalance,
  hashResult,
  log,
  logTx,
  logBalance,
  sleep,
  EscrowStatus,
  STATUS_LABELS,
} from "./utils.js";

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

export class SellerAgent {
  readonly name = "SELLER";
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

  /**
   * 작업 수행 (mock)
   * 실제 AI 에이전트라면 여기서 LLM 호출, 코드 생성 등을 수행
   * 테스트에서는 단순 해시를 리턴합니다.
   */
  performWork(taskHash: string): string {
    log(this.name, `Performing work for task ${taskHash.slice(0, 16)}...`);

    // Mock 결과: taskHash 기반으로 결정론적 결과 생성
    const resultData = `result_for_${taskHash}_at_${Date.now()}`;
    const resultHash = hashResult(resultData);

    log(this.name, `Work complete! Result hash: ${resultHash.slice(0, 16)}...`);
    return resultHash;
  }

  /** 결과 제출 */
  async submitResult(escrowId: bigint, resultHash: string): Promise<string> {
    log(this.name, `Submitting result for escrow #${escrowId}...`);
    const tx = await this.escrowContract.submitResult(escrowId, resultHash);
    const receipt = await tx.wait();
    logTx(this.name, "submitResult", receipt.hash);
    return receipt.hash;
  }

  /** 에스크로 상태가 특정 값이 될 때까지 대기 */
  async waitForStatus(
    escrowId: bigint,
    targetStatus: EscrowStatus,
    timeoutMs: number = 60_000,
  ): Promise<EscrowInfo> {
    log(
      this.name,
      `Waiting for escrow #${escrowId} to reach status "${STATUS_LABELS[targetStatus]}"...`,
    );
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      const info = await this.getEscrow(escrowId);
      if (info.status === targetStatus) {
        log(this.name, `Status reached: ${STATUS_LABELS[info.status]}`);
        return info;
      }
      // Terminal states — stop polling if escrow reached a final state
      const terminalStatuses = [
        EscrowStatus.Released,
        EscrowStatus.Refunded,
        EscrowStatus.Resolved,
      ];
      if (info.status !== targetStatus && terminalStatuses.includes(info.status)) {
        log(
          this.name,
          `Escrow reached terminal status: ${STATUS_LABELS[info.status]} (target was ${STATUS_LABELS[targetStatus]})`,
        );
        return info;
      }
      await sleep(3000);
    }

    throw new Error(
      `Timeout: escrow #${escrowId} did not reach status "${STATUS_LABELS[targetStatus]}"`,
    );
  }

  /** 분쟁 제기 (판매자도 가능) */
  async dispute(escrowId: bigint, reason: string): Promise<string> {
    log(this.name, `Disputing escrow #${escrowId}: "${reason}"`);
    const tx = await this.escrowContract.dispute(escrowId, reason);
    const receipt = await tx.wait();
    logTx(this.name, "dispute", receipt.hash);
    return receipt.hash;
  }

  /** USDC 잔액 (raw) */
  async getUsdcBalanceRaw(): Promise<bigint> {
    return this.usdcContract.balanceOf(this.wallet.address);
  }

  /**
   * EscrowCreated 이벤트 리스닝 (one-shot)
   * 특정 에스크로가 생성될 때까지 대기합니다.
   */
  async listenForEscrow(timeoutMs: number = 60_000): Promise<bigint> {
    log(this.name, "Listening for EscrowCreated events...");

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.escrowContract.off("EscrowCreated");
        reject(new Error("Timeout waiting for EscrowCreated event"));
      }, timeoutMs);

      this.escrowContract.on(
        "EscrowCreated",
        (
          escrowId: bigint,
          buyer: string,
          seller: string,
        ) => {
          if (seller.toLowerCase() === this.wallet.address.toLowerCase()) {
            clearTimeout(timer);
            this.escrowContract.off("EscrowCreated");
            log(this.name, `Detected escrow #${escrowId} assigned to me!`);
            resolve(escrowId);
          }
        },
      );
    });
  }

  /** 이벤트 리스너 정리 */
  cleanup(): void {
    this.escrowContract.removeAllListeners();
    log(this.name, "Event listeners cleaned up");
  }
}
