/**
 * x402 payment middleware configuration
 * Charges $0.01 for POST /escrow/create via HTTP 402
 */

import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import {
  ESCROW_CREATE_PRICE,
  X402_FACILITATOR_TESTNET,
} from "../../../../shared/constants/index.js";

/** Base Sepolia CAIP-2 chain identifier */
const BASE_SEPOLIA_CAIP2 = "eip155:84532";

/**
 * Create x402 payment middleware for escrow API.
 * Set SKIP_X402=true for local development (no payment required).
 * Requires WALLET_ADDRESS env variable for fee collection in production.
 */
export function createX402Middleware() {
  if (process.env.SKIP_X402 === "true") {
    console.log("[x402] Skipped — local development mode");
    return (_req: import("express").Request, _res: import("express").Response, next: import("express").NextFunction) => next();
  }

  const walletAddress = process.env.WALLET_ADDRESS;
  if (!walletAddress) {
    throw new Error("WALLET_ADDRESS environment variable is not set");
  }

  const facilitatorClient = new HTTPFacilitatorClient({
    url: X402_FACILITATOR_TESTNET,
  });

  const resourceServer = new x402ResourceServer(facilitatorClient)
    .register(BASE_SEPOLIA_CAIP2, new ExactEvmScheme());

  return paymentMiddleware(
    {
      "POST /escrow/create": {
        accepts: {
          scheme: "exact",
          price: ESCROW_CREATE_PRICE,
          network: BASE_SEPOLIA_CAIP2,
          payTo: walletAddress as `0x${string}`,
        },
        description: "Create a new escrow for AI agent task",
      },
    },
    resourceServer
  );
}
