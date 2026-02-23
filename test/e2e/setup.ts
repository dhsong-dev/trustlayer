/**
 * TrustLayer E2E — Shared test setup
 *
 * 모든 E2E 테스트 파일이 import하는 공유 설정.
 * 지갑 초기화, 컨트랙트 인스턴스, 유틸리티를 제공합니다.
 */

import { Wallet, Contract } from "ethers";
import { BuyerAgent } from "../simulator/buyerAgent.js";
import { SellerAgent } from "../simulator/sellerAgent.js";
import {
  preflight,
  getBuyerWallet,
  getSellerWallet,
  getEscrowContract,
  getUsdcContract,
  getUsdcBalanceRaw,
  fromUsdcRaw,
  toUsdcRaw,
  calculateFee,
  calculateSellerAmount,
  hashTask,
  hashResult,
  deadlineFromNow,
  deadlineFromNowSeconds,
  sleep,
  createWallet,
  EscrowStatus,
  CONTRACT_ADDRESS,
  USDC_ADDRESS,
} from "../simulator/utils.js";

export {
  BuyerAgent,
  SellerAgent,
  Wallet,
  Contract,
  preflight,
  getBuyerWallet,
  getSellerWallet,
  getEscrowContract,
  getUsdcContract,
  getUsdcBalanceRaw,
  fromUsdcRaw,
  toUsdcRaw,
  calculateFee,
  calculateSellerAmount,
  hashTask,
  hashResult,
  deadlineFromNow,
  deadlineFromNowSeconds,
  sleep,
  createWallet,
  EscrowStatus,
  CONTRACT_ADDRESS,
  USDC_ADDRESS,
};

/** 테스트 전 환경 검증 + 에이전트 생성 */
export async function setupAgents(): Promise<{
  buyer: BuyerAgent;
  seller: SellerAgent;
  buyerWallet: Wallet;
  sellerWallet: Wallet;
}> {
  const { buyer: buyerWallet, seller: sellerWallet } = await preflight();
  const buyer = new BuyerAgent(buyerWallet);
  const seller = new SellerAgent(sellerWallet);
  return { buyer, seller, buyerWallet, sellerWallet };
}
