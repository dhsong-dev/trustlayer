/**
 * TrustLayer E2E — Edge Cases
 *
 * 컨트랙트의 모든 revert 조건과 경계값을 테스트합니다.
 * 10+ 엣지케이스를 커버합니다.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { ethers } from "ethers";
import {
  setupAgents,
  BuyerAgent,
  SellerAgent,
  Wallet,
  toUsdcRaw,
  fromUsdcRaw,
  calculateFee,
  calculateSellerAmount,
  hashTask,
  hashResult,
  deadlineFromNow,
  deadlineFromNowSeconds,
  sleep,
  createWallet,
  getEscrowContract,
  EscrowStatus,
  CONTRACT_ADDRESS,
} from "./setup.js";

describe("Edge Cases — Revert conditions & boundary values", () => {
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

  // ============================================
  // 1. amount = 0으로 생성 → revert
  // ============================================
  it("should revert when creating escrow with amount = 0", async () => {
    await expect(
      buyer.createEscrow({
        seller: sellerWallet.address,
        amount: "0",
        taskDescription: "Zero amount test",
        deadlineHours: 24,
      }),
    ).rejects.toThrow();
  });

  // ============================================
  // 2. seller = buyer로 생성 → revert
  // ============================================
  it("should revert when seller equals buyer", async () => {
    await expect(
      buyer.createEscrow({
        seller: buyerWallet.address, // buyer == seller
        amount: "1.0",
        taskDescription: "Self-escrow test",
        deadlineHours: 24,
      }),
    ).rejects.toThrow();
  });

  // ============================================
  // 3. seller = address(0)로 생성 → revert
  // ============================================
  it("should revert when seller is address(0)", async () => {
    await expect(
      buyer.createEscrow({
        seller: ethers.ZeroAddress,
        amount: "1.0",
        taskDescription: "Zero address seller test",
        deadlineHours: 24,
      }),
    ).rejects.toThrow();
  });

  // ============================================
  // 4. 존재하지 않는 escrowId 조회 → 적절한 에러
  // ============================================
  it("should fail when querying non-existent escrowId", async () => {
    const nonExistentId = 999999n;
    await expect(buyer.getEscrow(nonExistentId)).rejects.toThrow();
  });

  // ============================================
  // 5. buyer가 아닌 주소가 approve 시도 → revert
  // ============================================
  it("should revert when non-buyer tries to approve", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Unauthorized approve test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));

    // Seller tries to approve (should fail — only buyer can)
    await expect(
      seller.escrowContract.approveAndRelease(escrowId).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 6. seller가 아닌 주소가 submit 시도 → revert
  // ============================================
  it("should revert when non-seller tries to submit result", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Unauthorized submit test",
      deadlineHours: 24,
    });

    const fakeResultHash = hashResult("fake result");

    // Buyer tries to submit (should fail — only seller can)
    await expect(
      buyer.escrowContract.submitResult(escrowId, fakeResultHash).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 7. 이미 Released인 에스크로에 approve → revert
  // ============================================
  it("should revert when approving an already released escrow", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Double approve test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));
    await buyer.approveAndRelease(escrowId);

    // Verify it's released
    const released = await buyer.getEscrow(escrowId);
    expect(released.status).toBe(EscrowStatus.Released);

    // Try to approve again
    await expect(
      buyer.escrowContract.approveAndRelease(escrowId).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 8. 이미 Released인 에스크로에 refund → revert
  // ============================================
  it("should revert when refunding an already released escrow", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Refund after release test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));
    await buyer.approveAndRelease(escrowId);

    // Try to refund a released escrow
    await expect(
      buyer.escrowContract.refund(escrowId).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 9. deadline 전에 refund 시도 → revert
  // ============================================
  it("should revert when refunding before deadline", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Early refund test",
      deadlineHours: 24, // 24시간 후 — 아직 안 지남
    });

    // Immediately try to refund
    await expect(
      buyer.escrowContract.refund(escrowId).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 10. Disputed 상태에서 approve 시도 → revert
  // ============================================
  it("should revert when approving a disputed escrow", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Approve after dispute test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));
    await buyer.dispute(escrowId, "QUALITY_ISSUE");

    const disputed = await buyer.getEscrow(escrowId);
    expect(disputed.status).toBe(EscrowStatus.Disputed);

    // Try to approve — should revert because status is Disputed
    await expect(
      buyer.escrowContract.approveAndRelease(escrowId).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 11. resolveDispute에 buyerPercent > 100 → revert
  // ============================================
  it("should revert when resolveDispute buyerPercent > 100", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Invalid percent test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));
    await buyer.dispute(escrowId, "WRONG_RESULT");

    const ownerKey = process.env.OWNER_PRIVATE_KEY || process.env.BUYER_PRIVATE_KEY!;
    const ownerWallet = createWallet(ownerKey);
    const ownerContract = getEscrowContract(ownerWallet);

    // buyerPercent = 101 → should revert
    await expect(
      ownerContract.resolveDispute(escrowId, 101).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 12. 매우 작은 금액 ($0.01) 수수료 계산
  // ============================================
  it("should handle minimum escrow amount ($0.01) fee correctly", async () => {
    const buyerBefore = await buyer.getUsdcBalanceRaw();
    const sellerBefore = await seller.getUsdcBalanceRaw();

    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.01",
      taskDescription: "Minimum amount fee test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));
    await buyer.approveAndRelease(escrowId);

    const buyerAfter = await buyer.getUsdcBalanceRaw();
    const sellerAfter = await seller.getUsdcBalanceRaw();

    const amountRaw = toUsdcRaw("0.01"); // 10000 (raw)
    const fee = calculateFee(amountRaw);   // (10000 * 50) / 10000 = 50 (raw) = $0.00005
    const sellerGain = sellerAfter - sellerBefore;

    console.log(`  Amount raw: ${amountRaw}`);
    console.log(`  Fee raw:    ${fee}`);
    console.log(`  Seller got: ${sellerGain}`);
    console.log(`  Expected:   ${amountRaw - fee}`);

    // 수수료가 매우 작을 때도 정확하게 계산되는지 확인
    expect(sellerGain).toBe(amountRaw - fee);
  });

  // ============================================
  // 13. 큰 금액 ($100) 수수료 계산
  // ============================================
  it("should handle large escrow amount ($100) fee correctly", async () => {
    // NOTE: Buyer needs 100 USDC for this test.
    // Skip if insufficient balance.
    const buyerBalance = await buyer.getUsdcBalanceRaw();
    const required = toUsdcRaw("100");

    if (buyerBalance < required) {
      console.log(
        `  SKIPPED: Buyer has ${fromUsdcRaw(buyerBalance)} USDC, needs 100 USDC`,
      );
      return;
    }

    const sellerBefore = await seller.getUsdcBalanceRaw();

    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "100.0",
      taskDescription: "Large amount fee test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));
    await buyer.approveAndRelease(escrowId);

    const sellerAfter = await seller.getUsdcBalanceRaw();

    const amountRaw = toUsdcRaw("100.0");
    const fee = calculateFee(amountRaw); // $0.50
    const expectedSellerGain = amountRaw - fee;

    expect(sellerAfter - sellerBefore).toBe(expectedSellerGain);

    console.log(`  Fee for $100: ${fromUsdcRaw(fee)} USDC ($0.50)`);
  });

  // ============================================
  // 14. 결과 미제출 상태에서 approve → revert
  // ============================================
  it("should revert when approving without result submitted", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Approve without result test",
      deadlineHours: 24,
    });

    // No submit — directly try approve
    await expect(
      buyer.escrowContract.approveAndRelease(escrowId).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 15. 이미 Refunded인 에스크로에 submit → revert
  // ============================================
  it("should revert when submitting to a refunded escrow", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Submit after refund test",
      deadlineSeconds: 5,
    });

    await sleep(10_000);
    await buyer.refund(escrowId);

    const refunded = await buyer.getEscrow(escrowId);
    expect(refunded.status).toBe(EscrowStatus.Refunded);

    // Try to submit to refunded escrow
    const fakeHash = hashResult("too late");
    await expect(
      seller.escrowContract.submitResult(escrowId, fakeHash).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 16. 중복 결과 제출 → revert
  // ============================================
  it("should revert when seller submits result twice", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Double submit test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    const resultHash = seller.performWork(escrow.taskHash);
    await seller.submitResult(escrowId, resultHash);

    // Second submit should revert
    const secondHash = hashResult("second attempt");
    await expect(
      seller.escrowContract.submitResult(escrowId, secondHash).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });

  // ============================================
  // 17. owner가 아닌 주소가 resolveDispute → revert
  // ============================================
  it("should revert when non-owner tries to resolve dispute", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.10",
      taskDescription: "Non-owner resolve test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));
    await buyer.dispute(escrowId, "QUALITY_ISSUE");

    // Seller (non-owner) tries to resolve
    await expect(
      seller.escrowContract.resolveDispute(escrowId, 50).then((tx: { wait: () => Promise<unknown> }) => tx.wait()),
    ).rejects.toThrow();
  });
});
