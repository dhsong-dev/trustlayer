/**
 * TrustLayer QA — Scenario Orchestrator
 *
 * 3가지 핵심 시나리오를 자동 실행합니다:
 * 1. Happy Path — 생성 → 제출 → 승인 → 릴리즈
 * 2. Timeout Refund — 생성 → 데드라인 경과 → 환불
 * 3. Dispute → Resolve — 생성 → 제출 → 분쟁 → 중재
 *
 * Usage:
 *   npx tsx simulator/scenarios.ts               # 전체 실행
 *   npx tsx simulator/scenarios.ts --scenario happy
 *   npx tsx simulator/scenarios.ts --scenario timeout
 *   npx tsx simulator/scenarios.ts --scenario dispute
 */

import { BuyerAgent } from "./buyerAgent.js";
import { SellerAgent } from "./sellerAgent.js";
import {
  preflight,
  log,
  sleep,
  getUsdcBalanceRaw,
  fromUsdcRaw,
  calculateFee,
  calculateSellerAmount,
  assertEq,
  assertTrue,
  EscrowStatus,
  getEscrowContract,
  createWallet,
} from "./utils.js";

// ============================================
// Scenario 1: Happy Path
// ============================================

async function scenarioHappyPath(): Promise<void> {
  log("SCENARIO", "========================================");
  log("SCENARIO", "1. HAPPY PATH");
  log("SCENARIO", "========================================\n");

  const { buyer: buyerWallet, seller: sellerWallet } = await preflight();
  const buyer = new BuyerAgent(buyerWallet);
  const seller = new SellerAgent(sellerWallet);

  // 잔액 스냅샷 (before)
  const buyerBefore = await buyer.getUsdcBalanceRaw();
  const sellerBefore = await seller.getUsdcBalanceRaw();
  log("SCENARIO", `Buyer USDC before:  ${fromUsdcRaw(buyerBefore)}`);
  log("SCENARIO", `Seller USDC before: ${fromUsdcRaw(sellerBefore)}`);

  // Step 1: Buyer creates escrow ($1)
  const escrowId = await buyer.createEscrow({
    seller: sellerWallet.address,
    amount: "1.0",
    taskDescription: "Write a haiku about blockchain",
    deadlineHours: 24,
  });

  // Step 2: Verify escrow created
  const escrowInfo = await buyer.getEscrow(escrowId);
  assertEq(escrowInfo.status, EscrowStatus.Funded, "Escrow status should be Funded");
  assertEq(escrowInfo.buyer.toLowerCase(), buyerWallet.address.toLowerCase(), "Buyer address");
  assertEq(escrowInfo.seller.toLowerCase(), sellerWallet.address.toLowerCase(), "Seller address");

  // Step 3: Seller submits result
  const resultHash = seller.performWork(escrowInfo.taskHash);
  await seller.submitResult(escrowId, resultHash);

  // Verify status changed
  const afterSubmit = await buyer.getEscrow(escrowId);
  assertEq(afterSubmit.status, EscrowStatus.ResultSubmitted, "Status after submit");

  // Step 4: Buyer approves → release
  await buyer.approveAndRelease(escrowId);

  // Verify final status
  const afterRelease = await buyer.getEscrow(escrowId);
  assertEq(afterRelease.status, EscrowStatus.Released, "Status after release");

  // Step 5: Verify balances
  const buyerAfter = await buyer.getUsdcBalanceRaw();
  const sellerAfter = await seller.getUsdcBalanceRaw();

  const amountRaw = escrowInfo.amount;
  const expectedFee = calculateFee(amountRaw);
  const expectedSellerGain = calculateSellerAmount(amountRaw);

  log("SCENARIO", `\nBalance verification:`);
  log("SCENARIO", `  Escrow amount:     ${fromUsdcRaw(amountRaw)} USDC`);
  log("SCENARIO", `  Fee (0.5%):        ${fromUsdcRaw(expectedFee)} USDC`);
  log("SCENARIO", `  Seller should get: ${fromUsdcRaw(expectedSellerGain)} USDC`);

  const actualSellerGain = sellerAfter - sellerBefore;
  assertEq(actualSellerGain, expectedSellerGain, "Seller gained correct amount");

  const actualBuyerLoss = buyerBefore - buyerAfter;
  assertEq(actualBuyerLoss, amountRaw, "Buyer lost exact escrow amount");

  log("SCENARIO", "\n✓ HAPPY PATH — PASSED\n");
}

// ============================================
// Scenario 2: Timeout Refund
// ============================================

async function scenarioTimeoutRefund(): Promise<void> {
  log("SCENARIO", "========================================");
  log("SCENARIO", "2. TIMEOUT REFUND");
  log("SCENARIO", "========================================\n");

  const { buyer: buyerWallet, seller: sellerWallet } = await preflight();
  const buyer = new BuyerAgent(buyerWallet);

  // 잔액 스냅샷 (before)
  const buyerBefore = await buyer.getUsdcBalanceRaw();
  log("SCENARIO", `Buyer USDC before: ${fromUsdcRaw(buyerBefore)}`);

  // Step 1: Create escrow with very short deadline (5초)
  const escrowId = await buyer.createEscrow({
    seller: sellerWallet.address,
    amount: "0.50",
    taskDescription: "Time-sensitive task that will expire",
    deadlineSeconds: 5,
  });

  // Step 2: Wait for deadline to pass
  log("SCENARIO", "Waiting for deadline to pass (10 seconds)...");
  await sleep(10_000);

  // Step 3: Call refund
  await buyer.refund(escrowId);

  // Step 4: Verify status
  const afterRefund = await buyer.getEscrow(escrowId);
  assertEq(afterRefund.status, EscrowStatus.Refunded, "Status after refund");

  // Step 5: Verify buyer got full refund
  const buyerAfter = await buyer.getUsdcBalanceRaw();
  const diff = buyerAfter - buyerBefore;

  // 환불 시 수수료 없음 → 차이 = 0 (가스비 제외하면 정확히 돌려받음)
  assertEq(diff, 0n, "Buyer USDC balance restored (no fee on refund)");

  log("SCENARIO", "\n✓ TIMEOUT REFUND — PASSED\n");
}

// ============================================
// Scenario 3: Dispute → Resolve
// ============================================

async function scenarioDisputeResolve(): Promise<void> {
  log("SCENARIO", "========================================");
  log("SCENARIO", "3. DISPUTE → RESOLVE");
  log("SCENARIO", "========================================\n");

  const { buyer: buyerWallet, seller: sellerWallet } = await preflight();
  const buyer = new BuyerAgent(buyerWallet);
  const seller = new SellerAgent(sellerWallet);

  // 잔액 스냅샷 (before)
  const buyerBefore = await buyer.getUsdcBalanceRaw();
  const sellerBefore = await seller.getUsdcBalanceRaw();

  // Step 1: Buyer creates escrow ($2)
  const escrowId = await buyer.createEscrow({
    seller: sellerWallet.address,
    amount: "2.0",
    taskDescription: "Complex task that will be disputed",
    deadlineHours: 24,
  });

  // Step 2: Seller submits result
  const escrowInfo = await buyer.getEscrow(escrowId);
  const resultHash = seller.performWork(escrowInfo.taskHash);
  await seller.submitResult(escrowId, resultHash);

  // Step 3: Buyer disputes
  await buyer.dispute(escrowId, "QUALITY_ISSUE");

  const afterDispute = await buyer.getEscrow(escrowId);
  assertEq(afterDispute.status, EscrowStatus.Disputed, "Status after dispute");

  // Step 4: Owner resolves — 70% buyer, 30% seller
  // resolveDispute는 owner만 호출 가능.
  // 테스트에서는 owner 계정이 별도로 필요할 수 있음.
  // 만약 deployer == buyer라면 buyer가 호출.
  // 일반적으로는 별도 owner 키가 필요하지만, 테스트에서는 buyer가 owner인 경우를 가정.
  log("SCENARIO", "Calling resolveDispute(70) as contract owner...");
  log("SCENARIO", "NOTE: If buyer is not the owner, this will fail. Set OWNER_PRIVATE_KEY in .env.");

  // owner 지갑 — OWNER_PRIVATE_KEY가 없으면 buyer로 시도
  const ownerKey = process.env.OWNER_PRIVATE_KEY || process.env.BUYER_PRIVATE_KEY!;
  const ownerWallet = createWallet(ownerKey);
  const ownerContract = getEscrowContract(ownerWallet);

  const resolveTx = await ownerContract.resolveDispute(escrowId, 70);
  const resolveReceipt = await resolveTx.wait();
  log("SCENARIO", `resolveDispute tx: ${resolveReceipt.hash}`);

  // Step 5: Verify final status
  const afterResolve = await buyer.getEscrow(escrowId);
  assertEq(afterResolve.status, EscrowStatus.Resolved, "Status after resolve");

  // Step 6: Verify balances
  const buyerAfter = await buyer.getUsdcBalanceRaw();
  const sellerAfter = await seller.getUsdcBalanceRaw();

  const amountRaw = escrowInfo.amount;
  const fee = calculateFee(amountRaw);
  const netAmount = amountRaw - fee;

  // 70% buyer, 30% seller (수수료 차감 후)
  const expectedBuyerReturn = (netAmount * 70n) / 100n;
  const expectedSellerReturn = netAmount - expectedBuyerReturn;

  log("SCENARIO", `\nDispute resolution verification:`);
  log("SCENARIO", `  Total amount:    ${fromUsdcRaw(amountRaw)} USDC`);
  log("SCENARIO", `  Fee (0.5%):      ${fromUsdcRaw(fee)} USDC`);
  log("SCENARIO", `  Net:             ${fromUsdcRaw(netAmount)} USDC`);
  log("SCENARIO", `  Buyer (70%):     ${fromUsdcRaw(expectedBuyerReturn)} USDC`);
  log("SCENARIO", `  Seller (30%):    ${fromUsdcRaw(expectedSellerReturn)} USDC`);

  // Buyer: 원금 손실 - 돌려받은 금액
  const buyerNetChange = buyerAfter - buyerBefore;
  // Buyer가 amount를 넣고 buyerReturn을 돌려받으므로:
  // net = buyerReturn - amount = expectedBuyerReturn - amountRaw
  const expectedBuyerNetChange = expectedBuyerReturn - amountRaw;
  assertEq(buyerNetChange, expectedBuyerNetChange, "Buyer net change");

  const sellerGain = sellerAfter - sellerBefore;
  assertEq(sellerGain, expectedSellerReturn, "Seller gained 30% of net");

  log("SCENARIO", "\n✓ DISPUTE RESOLVE — PASSED\n");
}

// ============================================
// Main
// ============================================

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const scenarioArg = args.find((a) => a.startsWith("--scenario"));
  const scenario = scenarioArg
    ? args[args.indexOf(scenarioArg) + 1]
    : args.find((_, i) => args[i - 1] === "--scenario");

  // --scenario 값이 키=값 형태가 아니면 인자 순서로 결정
  const selectedScenario = scenario || (args.includes("--scenario") ? args[args.indexOf("--scenario") + 1] : null);

  log("MAIN", "╔══════════════════════════════════════╗");
  log("MAIN", "║  TrustLayer — Scenario Simulator     ║");
  log("MAIN", "╚══════════════════════════════════════╝\n");

  const results: { name: string; status: "PASS" | "FAIL"; error?: string }[] = [];

  const scenarios: Record<string, () => Promise<void>> = {
    happy: scenarioHappyPath,
    timeout: scenarioTimeoutRefund,
    dispute: scenarioDisputeResolve,
  };

  const toRun = selectedScenario
    ? { [selectedScenario]: scenarios[selectedScenario] }
    : scenarios;

  if (selectedScenario && !scenarios[selectedScenario]) {
    log("MAIN", `Unknown scenario: ${selectedScenario}`);
    log("MAIN", `Available: ${Object.keys(scenarios).join(", ")}`);
    process.exit(1);
  }

  for (const [name, fn] of Object.entries(toRun)) {
    try {
      await fn();
      results.push({ name, status: "PASS" });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log("MAIN", `✗ SCENARIO "${name}" FAILED: ${msg}`);
      results.push({ name, status: "FAIL", error: msg });
    }
  }

  // Summary
  log("MAIN", "\n╔══════════════════════════════════════╗");
  log("MAIN", "║  RESULTS SUMMARY                     ║");
  log("MAIN", "╠══════════════════════════════════════╣");
  for (const r of results) {
    const icon = r.status === "PASS" ? "✓" : "✗";
    log("MAIN", `║  ${icon} ${r.name.padEnd(20)} ${r.status.padEnd(6)} ║`);
  }
  log("MAIN", "╚══════════════════════════════════════╝");

  const failed = results.filter((r) => r.status === "FAIL");
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
