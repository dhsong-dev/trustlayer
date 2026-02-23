/**
 * TrustLayer E2E — Dispute → Resolve
 *
 * 시나리오:
 * 1. Buyer가 에스크로 생성
 * 2. Seller가 결과 제출
 * 3. Buyer가 dispute 제기
 * 4. Owner가 resolveDispute(70) — buyer 70%, seller 30%
 * 5. 검증: 양쪽 정확한 금액 수령
 */

import { describe, it, expect, beforeAll } from "vitest";
import {
  setupAgents,
  BuyerAgent,
  SellerAgent,
  Wallet,
  fromUsdcRaw,
  toUsdcRaw,
  calculateFee,
  createWallet,
  getEscrowContract,
  EscrowStatus,
} from "./setup.js";

describe("Dispute → Resolve — Split resolution with fee", () => {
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

  it("should resolve dispute with 70/30 split", async () => {
    const buyerBefore = await buyer.getUsdcBalanceRaw();
    const sellerBefore = await seller.getUsdcBalanceRaw();

    // Step 1: Create escrow
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "2.0",
      taskDescription: "Dispute resolution test",
      deadlineHours: 24,
    });

    // Step 2: Seller submits
    const escrow = await buyer.getEscrow(escrowId);
    const resultHash = seller.performWork(escrow.taskHash);
    await seller.submitResult(escrowId, resultHash);

    // Step 3: Buyer disputes
    await buyer.dispute(escrowId, "QUALITY_ISSUE");

    const disputed = await buyer.getEscrow(escrowId);
    expect(disputed.status).toBe(EscrowStatus.Disputed);

    // Step 4: Owner resolves (70% buyer, 30% seller)
    const ownerKey = process.env.OWNER_PRIVATE_KEY || process.env.BUYER_PRIVATE_KEY!;
    const ownerWallet = createWallet(ownerKey);
    const ownerContract = getEscrowContract(ownerWallet);

    const tx = await ownerContract.resolveDispute(escrowId, 70);
    await tx.wait();

    const resolved = await buyer.getEscrow(escrowId);
    expect(resolved.status).toBe(EscrowStatus.Resolved);

    // Step 5: Balance verification
    const buyerAfter = await buyer.getUsdcBalanceRaw();
    const sellerAfter = await seller.getUsdcBalanceRaw();

    const amountRaw = escrow.amount;
    const fee = calculateFee(amountRaw);
    const netAmount = amountRaw - fee;
    const expectedBuyerReturn = (netAmount * 70n) / 100n;
    const expectedSellerReturn = netAmount - expectedBuyerReturn;

    // Buyer net = returned - spent
    const buyerNet = buyerAfter - buyerBefore;
    const expectedBuyerNet = expectedBuyerReturn - amountRaw;
    expect(buyerNet).toBe(expectedBuyerNet);

    // Seller gain
    const sellerGain = sellerAfter - sellerBefore;
    expect(sellerGain).toBe(expectedSellerReturn);

    console.log(`  Amount:      ${fromUsdcRaw(amountRaw)} USDC`);
    console.log(`  Fee:         ${fromUsdcRaw(fee)} USDC`);
    console.log(`  Buyer (70%): ${fromUsdcRaw(expectedBuyerReturn)} USDC`);
    console.log(`  Seller (30%):${fromUsdcRaw(expectedSellerReturn)} USDC`);
  });

  it("should resolve dispute with 100/0 (full buyer refund)", async () => {
    const sellerBefore = await seller.getUsdcBalanceRaw();

    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.50",
      taskDescription: "Full buyer refund dispute",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    const resultHash = seller.performWork(escrow.taskHash);
    await seller.submitResult(escrowId, resultHash);
    await buyer.dispute(escrowId, "NO_DELIVERY");

    const ownerKey = process.env.OWNER_PRIVATE_KEY || process.env.BUYER_PRIVATE_KEY!;
    const ownerWallet = createWallet(ownerKey);
    const ownerContract = getEscrowContract(ownerWallet);

    await (await ownerContract.resolveDispute(escrowId, 100)).wait();

    const resolved = await buyer.getEscrow(escrowId);
    expect(resolved.status).toBe(EscrowStatus.Resolved);

    // Seller should gain 0
    const sellerAfter = await seller.getUsdcBalanceRaw();
    expect(sellerAfter - sellerBefore).toBe(0n);
  });

  it("should resolve dispute with 0/100 (full seller payment)", async () => {
    const buyerBefore = await buyer.getUsdcBalanceRaw();
    const sellerBefore = await seller.getUsdcBalanceRaw();

    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.50",
      taskDescription: "Full seller payment dispute",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    const resultHash = seller.performWork(escrow.taskHash);
    await seller.submitResult(escrowId, resultHash);
    await buyer.dispute(escrowId, "OTHER");

    const ownerKey = process.env.OWNER_PRIVATE_KEY || process.env.BUYER_PRIVATE_KEY!;
    const ownerWallet = createWallet(ownerKey);
    const ownerContract = getEscrowContract(ownerWallet);

    await (await ownerContract.resolveDispute(escrowId, 0)).wait();

    const resolved = await buyer.getEscrow(escrowId);
    expect(resolved.status).toBe(EscrowStatus.Resolved);

    const buyerAfter = await buyer.getUsdcBalanceRaw();
    const sellerAfter = await seller.getUsdcBalanceRaw();

    // Buyer lost entire amount (got back 0%)
    expect(buyerBefore - buyerAfter).toBe(escrow.amount);

    // Seller gained amount - fee
    const fee = calculateFee(escrow.amount);
    expect(sellerAfter - sellerBefore).toBe(escrow.amount - fee);
  });

  it("should emit DisputeRaised and DisputeResolved events", async () => {
    const escrowId = await buyer.createEscrow({
      seller: sellerWallet.address,
      amount: "0.25",
      taskDescription: "Dispute event test",
      deadlineHours: 24,
    });

    const escrow = await buyer.getEscrow(escrowId);
    await seller.submitResult(escrowId, seller.performWork(escrow.taskHash));

    // Dispute event
    const disputeTx = await buyer.escrowContract.dispute(escrowId, "INCOMPLETE");
    const disputeReceipt = await disputeTx.wait();

    const disputeEvent = disputeReceipt.logs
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
      .find((e: { name: string } | null) => e?.name === "DisputeRaised");

    expect(disputeEvent).toBeDefined();
    expect(disputeEvent!.args[0]).toBe(escrowId);

    // Resolve event
    const ownerKey = process.env.OWNER_PRIVATE_KEY || process.env.BUYER_PRIVATE_KEY!;
    const ownerWallet = createWallet(ownerKey);
    const ownerContract = getEscrowContract(ownerWallet);

    const resolveTx = await ownerContract.resolveDispute(escrowId, 50);
    const resolveReceipt = await resolveTx.wait();

    const resolveEvent = resolveReceipt.logs
      .map((l: { topics: ReadonlyArray<string>; data: string }) => {
        try {
          return ownerContract.interface.parseLog({
            topics: [...l.topics],
            data: l.data,
          });
        } catch {
          return null;
        }
      })
      .find((e: { name: string } | null) => e?.name === "DisputeResolved");

    expect(resolveEvent).toBeDefined();

    // buyerAmount + sellerAmount should equal amount - fee
    const buyerAmount = resolveEvent!.args[1] as bigint;
    const sellerAmount = resolveEvent!.args[2] as bigint;
    const fee = calculateFee(escrow.amount);
    expect(buyerAmount + sellerAmount).toBe(escrow.amount - fee);
  });
});
