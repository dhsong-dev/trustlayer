/**
 * Global error handling middleware
 */

import type { Request, Response, NextFunction } from "express";
import type { ErrorResponse } from "../../../../shared/types/index.js";

/** Known error codes mapped to HTTP status */
const ERROR_STATUS_MAP: Record<string, number> = {
  ESCROW_NOT_FOUND: 404,
  UNAUTHORIZED: 403,
  DEADLINE_PASSED: 400,
  INVALID_STATUS: 400,
  INVALID_INPUT: 400,
  INSUFFICIENT_FUNDS: 400,
  CONTRACT_ERROR: 500,
};

/**
 * Application error with a machine-readable code
 */
export class AppError extends Error {
  constructor(
    message: string,
    public code: string,
    public details?: string
  ) {
    super(message);
    this.name = "AppError";
  }
}

/**
 * Express error handling middleware.
 * Catches AppError and contract revert errors, returns structured JSON.
 */
export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  console.error(`[ERROR] ${err.message}`, err.stack);

  if (err instanceof AppError) {
    const status = ERROR_STATUS_MAP[err.code] ?? 500;
    const body: ErrorResponse = {
      error: err.message,
      code: err.code,
      details: err.details,
    };
    res.status(status).json(body);
    return;
  }

  // ethers contract revert
  if (err.message?.includes("reverted")) {
    const body: ErrorResponse = {
      error: "Contract call reverted",
      code: "CONTRACT_ERROR",
      details: err.message,
    };
    res.status(400).json(body);
    return;
  }

  // Fallback
  const body: ErrorResponse = {
    error: "Internal server error",
    code: "INTERNAL_ERROR",
  };
  res.status(500).json(body);
}
