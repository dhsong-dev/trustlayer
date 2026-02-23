/**
 * TrustLayer E2E — Happy Path
 *
 * 시나리오:
 * 1. Buyer가 에스크로 생성 ($1 USDC)
 * 2. Seller가 결과 제출
 * 3. Buyer가 승인 → 자동 릴리즈
 * 4. Seller USDC += $0.995, feeCollector += $0.005
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  setupAgents,
  BuyerAgent,
  SellerAgent,
  Wallet,
  fromUsdcRaw,
  calculateFee,
  calculateSellerAmount,
  EscrowStatus,
} from "./setup.js";

describe("Happy Path — Create → Submit → Approve → Release", () => {
  let buyer: BuyerAgent;
  let seller: SellerAgent;
  let buyerWallet: Wallet;
  let sellerWallet: Wallet;

  beforeAll(async () => {
    const agents = await setupAgents();
    buyer = agents.buyer;
    seller = agents.seller;
    buyerWallet = agents.buyerWallet;
    sellerWallet = agents.sellerWallet;
  });

  it("should complete full escrow lifecycle", async () => {
    // 잔액 스냅샷
    const buyerBefore = await buyer.getUsdcBalanceRaw();
    const sellerBefore = await seller.getUsdcBalanceRaw();

    // Step 1: Create escrow
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "1.0",
      taskDescription: "E2E happy path test task",
      deadlineHours: 24,
    });

    expect(escrowId).toBeGreaterThanOrEqual(0n);

    // Step 2: Verify escrow data
    const escrow = await buyer.getEscrow(escrowId);
    expect(escrow.buyer.toLowerCase()).toBe(buyerWallet.address.toLowerCase());
    expect(escrow.seller.toLowerCase()).toBe(sellerWallet.address.toLowerCase());
    expect(escrow.status).toBe(EscrowStatus.Funded);

    // Step 3: Seller submits result
    const resultHash = seller.performWork(escrow.taskHash);
    await seller.submitResult(escrowId, resultHash);

    const afterSubmit = await buyer.getEscrow(escrowId);
    expect(afterSubmit.status).toBe(EscrowStatus.ResultSubmitted);
    expect(afterSubmit.resultHash).toBe(resultHash);

    // Step 4: Buyer approves
    await buyer.approveAndRelease(escrowId);

    const afterRelease = await buyer.getEscrow(escrowId);
    expect(afterRelease.status).toBe(EscrowStatus.Released);

    // Step 5: Balance verification
    const buyerAfter = await buyer.getUsdcBalanceRaw();
    const sellerAfter = await seller.getUsdcBalanceRaw();

    const amountRaw = escrow.amount;
    const expectedFee = calculateFee(amountRaw);
    const expectedSellerGain = calculateSellerAmount(amountRaw);

    // Buyer lost exactly the escrow amount
    expect(buyerBefore - buyerAfter).toBe(amountRaw);

    // Seller gained amount - fee
    expect(sellerAfter - sellerBefore).toBe(expectedSellerGain);

    console.log(`  Fee collected: ${fromUsdcRaw(expectedFee)} USDC`);
    console.log(`  Seller received: ${fromUsdcRaw(expectedSellerGain)} USDC`);
  });

  it("should emit correct events", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.50",
      taskDescription: "Event emission test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    const resultHash = seller.performWork(escrow.taskHash);
    await seller.submitResult(escrowId, resultHash);

    // approveAndRelease 의 tx receipt에서 이벤트 확인
    const tx = await buyer.escrowContract.approveAndRelease(escrowId);
    const receipt = await tx.wait();

    // EscrowReleased 이벤트가 발생했는지 확인
    const releaseEvent = receipt.logs
      .map((l: { topics: ReadonlyArray<string>; data: string }) => {
        try {
          return buyer.escrowContract.interface.parseLog({
            topics: [...l.topics],
            data: l.data,
          });
        } catch {
          return null;
        }
      })
      .find((e: { name: string } | null) => e?.name === "EscrowReleased");

    expect(releaseEvent).toBeDefined();
    expect(releaseEvent!.args[0]).toBe(escrowId); // escrowId
    // sellerAmount + feeAmount 합이 원금과 동일
    const sellerAmount = releaseEvent!.args[1] as bigint;
    const feeAmount = releaseEvent!.args[2] as bigint;
    expect(sellerAmount + feeAmount).toBe(escrow.amount);
  });
});
