/**
 * Escrow service — all smart contract interactions
 */

import { ethers } from "ethers";
import { getContract, getSignedContract, getProvider } from "../utils/contract.js";
import { formatUsdc, parseUsdc, formatBytes32, calculateFee } from "../utils/format.js";
import { AppError } from "../middleware/errorHandler.js";
import { USDC_DECIMALS } from "../../../../shared/constants/index.js";
import type {
  EscrowData,
  EscrowStatus,
  CreateEscrowRequest,
  CreateEscrowResponse,
  TxResponse,
  ListEscrowsQuery,
  ListEscrowsResponse,
} from "../../../../shared/types/index.js";
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  MIN_DEADLINE_HOURS,
  MAX_DEADLINE_HOURS,
  MIN_ESCROW_AMOUNT,
} from "../../../../shared/constants/index.js";

/**
 * Create a new escrow on-chain.
 * Server wallet sends the createEscrow transaction.
 */
export async function createEscrow(
  req: CreateEscrowRequest
): Promise<CreateEscrowResponse> {
  validateCreateRequest(req);

  const contract = getSignedContract();
  const amountRaw = parseUsdc(req.amount);
  const taskHash = ethers.keccak256(ethers.toUtf8Bytes(req.taskDescription));
  const deadlineTimestamp = Math.floor(Date.now() / 1000) + req.deadlineHours * 3600;

  const tx = await contract.createEscrow(
    req.seller,
    amountRaw,
    taskHash,
    deadlineTimestamp
  );
  const receipt = await tx.wait();

  // Parse EscrowCreated event to get escrowId
  const event = receipt.logs
    .map((log: ethers.Log) => {
      try {
        return contract.interface.parseLog({ topics: [...log.topics], data: log.data });
      } catch {
        return null;
      }
    })
    .find((e: ethers.LogDescription | null) => e?.name === "EscrowCreated");

  const escrowId = event ? event.args.escrowId.toString() : "0";
  const escrow = await getEscrow(escrowId);

  return {
    escrowId,
    txHash: receipt.hash,
    status: escrow.status,
    deadline: deadlineTimestamp,
    amount: escrow.amount,
    fee: escrow.fee,
  };
}

/**
 * Get escrow data from on-chain
 */
export async function getEscrow(escrowId: string): Promise<EscrowData> {
  const contract = getContract();

  try {
    const data = await contract.getEscrow(BigInt(escrowId));

    return {
      id: escrowId,
      buyer: data.buyer,
      seller: data.seller,
      amount: formatUsdc(data.amount),
      amountRaw: data.amount.toString(),
      taskHash: data.taskHash,
      resultHash: formatBytes32(data.resultHash),
      status: Number(data.status) as EscrowStatus,
      deadline: Number(data.deadline),
      createdAt: Number(data.createdAt),
      fee: formatUsdc(calculateFee(data.amount)),
      disputeReason: data.disputeReason || null,
    };
  } catch (err) {
    if ((err as Error).message?.includes("reverted")) {
      throw new AppError("Escrow not found", "ESCROW_NOT_FOUND", `id: ${escrowId}`);
    }
    throw err;
  }
}

/**
 * Submit result for an escrow (seller action)
 */
export async function submitResult(
  escrowId: string,
  resultHash: string
): Promise<TxResponse> {
  const contract = getSignedContract();
  const tx = await contract.submitResult(BigInt(escrowId), resultHash);
  const receipt = await tx.wait();

  const escrow = await getEscrow(escrowId);
  return { txHash: receipt.hash, status: escrow.status };
}

/**
 * Approve result and release funds (buyer action)
 */
export async function approveResult(escrowId: string): Promise<TxResponse> {
  const contract = getSignedContract();
  const tx = await contract.approveAndRelease(BigInt(escrowId));
  const receipt = await tx.wait();

  const escrow = await getEscrow(escrowId);
  return { txHash: receipt.hash, status: escrow.status };
}

/**
 * Raise a dispute on an escrow
 */
export async function raiseDispute(
  escrowId: string,
  reason: string
): Promise<TxResponse> {
  const contract = getSignedContract();
  const tx = await contract.dispute(BigInt(escrowId), reason);
  const receipt = await tx.wait();

  const escrow = await getEscrow(escrowId);
  return { txHash: receipt.hash, status: escrow.status };
}

/**
 * Resolve a dispute (owner/arbiter only)
 */
export async function resolveDispute(
  escrowId: string,
  buyerPercent: number
): Promise<TxResponse> {
  if (buyerPercent < 0 || buyerPercent > 100) {
    throw new AppError(
      "buyerPercent must be between 0 and 100",
      "INVALID_INPUT"
    );
  }

  const contract = getSignedContract();
  const tx = await contract.resolveDispute(BigInt(escrowId), buyerPercent);
  const receipt = await tx.wait();

  const escrow = await getEscrow(escrowId);
  return { txHash: receipt.hash, status: escrow.status };
}

/**
 * Refund escrow after deadline (anyone can call)
 */
export async function refund(escrowId: string): Promise<TxResponse> {
  const contract = getSignedContract();
  const tx = await contract.refund(BigInt(escrowId));
  const receipt = await tx.wait();

  const escrow = await getEscrow(escrowId);
  return { txHash: receipt.hash, status: escrow.status };
}

/**
 * List escrows with filtering and pagination.
 * Iterates on-chain escrows (Phase 1 — no indexer).
 */
export async function listEscrows(
  query: ListEscrowsQuery
): Promise<ListEscrowsResponse> {
  const contract = getContract();
  const totalCount = Number(await contract.getEscrowCount());
  const page = query.page ?? 1;
  const limit = Math.min(query.limit ?? DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);

  const escrows: EscrowData[] = [];

  // Iterate all escrows and filter (Phase 1 — no indexer)
  for (let i = 0; i < totalCount; i++) {
    const data = await contract.getEscrow(BigInt(i));
    const matchesBuyer = !query.buyer || data.buyer.toLowerCase() === query.buyer.toLowerCase();
    const matchesSeller = !query.seller || data.seller.toLowerCase() === query.seller.toLowerCase();
    const matchesStatus = query.status === undefined || Number(data.status) === query.status;

    if (matchesBuyer && matchesSeller && matchesStatus) {
      escrows.push({
        id: i.toString(),
        buyer: data.buyer,
        seller: data.seller,
        amount: formatUsdc(data.amount),
        amountRaw: data.amount.toString(),
        taskHash: data.taskHash,
        resultHash: formatBytes32(data.resultHash),
        status: Number(data.status) as EscrowStatus,
        deadline: Number(data.deadline),
        createdAt: Number(data.createdAt),
        fee: formatUsdc(calculateFee(data.amount)),
        disputeReason: data.disputeReason || null,
      });
    }
  }

  const total = escrows.length;
  const start = (page - 1) * limit;
  const paged = escrows.slice(start, start + limit);

  return { escrows: paged, total, page, limit };
}

/**
 * Get current block number and provider status (for health check)
 */
export async function getHealthData(): Promise<{
  blockNumber: number;
  network: string;
}> {
  const provider = getProvider();
  const blockNumber = await provider.getBlockNumber();
  const network = await provider.getNetwork();
  return { blockNumber, network: network.name };
}

// ---- internal helpers ----

function validateCreateRequest(req: CreateEscrowRequest): void {
  if (!ethers.isAddress(req.seller)) {
    throw new AppError("Invalid seller address", "INVALID_INPUT");
  }

  const cleaned = req.amount.replace(/^\$/, "").trim();
  const numericAmount = parseFloat(cleaned);
  if (isNaN(numericAmount) || numericAmount < MIN_ESCROW_AMOUNT) {
    throw new AppError(
      `Amount must be at least $${MIN_ESCROW_AMOUNT}`,
      "INVALID_INPUT"
    );
  }

  if (
    req.deadlineHours < MIN_DEADLINE_HOURS ||
    req.deadlineHours > MAX_DEADLINE_HOURS
  ) {
    throw new AppError(
      `Deadline must be between ${MIN_DEADLINE_HOURS} and ${MAX_DEADLINE_HOURS} hours`,
      "INVALID_INPUT"
    );
  }

  if (!req.taskDescription || req.taskDescription.trim().length === 0) {
    throw new AppError("Task description is required", "INVALID_INPUT");
  }
}
