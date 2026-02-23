/**
 * Escrow route handlers — thin layer delegating to escrowService
 */

import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import * as escrowService from "../services/escrowService.js";
import { getContractAddress } from "../utils/contract.js";
import { NETWORK_SEPOLIA } from "../../../../shared/constants/index.js";
import type {
  CreateEscrowRequest,
  SubmitResultRequest,
  DisputeRequest,
  ResolveDisputeRequest,
  ListEscrowsQuery,
  HealthResponse,
} from "../../../../shared/types/index.js";

export const router = Router();

/** POST /escrow/create — x402 protected ($0.01) */
router.post(
  "/escrow/create",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as CreateEscrowRequest;
      const result = await escrowService.createEscrow(body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** GET /escrow/:id */
router.get(
  "/escrow/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const escrow = await escrowService.getEscrow(id);
      res.json(escrow);
    } catch (err) {
      next(err);
    }
  }
);

/** POST /escrow/:id/submit */
router.post(
  "/escrow/:id/submit",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { resultHash } = req.body as SubmitResultRequest;
      const result = await escrowService.submitResult(id, resultHash);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** POST /escrow/:id/approve */
router.post(
  "/escrow/:id/approve",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const result = await escrowService.approveResult(id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** POST /escrow/:id/dispute */
router.post(
  "/escrow/:id/dispute",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { reason, description } = req.body as DisputeRequest;
      const result = await escrowService.raiseDispute(
        id,
        `${reason}: ${description}`
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** POST /escrow/:id/resolve */
router.post(
  "/escrow/:id/resolve",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { buyerPercent } = req.body as ResolveDisputeRequest;
      const result = await escrowService.resolveDispute(id, buyerPercent);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** POST /escrow/:id/refund */
router.post(
  "/escrow/:id/refund",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const result = await escrowService.refund(id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** GET /escrows */
router.get(
  "/escrows",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query: ListEscrowsQuery = {
        buyer: req.query.buyer as string | undefined,
        seller: req.query.seller as string | undefined,
        status: req.query.status !== undefined
          ? Number(req.query.status)
          : undefined,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      };
      const result = await escrowService.listEscrows(query);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** GET /health */
router.get(
  "/health",
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const { blockNumber, network } = await escrowService.getHealthData();
      const response: HealthResponse = {
        ok: true,
        blockNumber,
        contractAddress: getContractAddress(),
        network,
        timestamp: Math.floor(Date.now() / 1000),
      };
      res.json(response);
    } catch (err) {
      next(err);
    }
  }
);
