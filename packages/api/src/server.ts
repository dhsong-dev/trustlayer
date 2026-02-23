/**
 * TrustLayer API Server — Express + x402
 */

import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import { router } from "./routes/escrow.js";
import { createX402Middleware } from "./middleware/x402Config.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();
const PORT = process.env.PORT ?? 3000;

// ---- Middleware ----
app.use(cors());
app.use(morgan("dev"));
app.use(express.json());

// x402 payment middleware (charges $0.01 for POST /escrow/create)
app.use(createX402Middleware());

// ---- Routes ----
app.use(router);

// ---- Error handler (must be last) ----
app.use(errorHandler);

// ---- Start ----
app.listen(PORT, () => {
  console.log(`TrustLayer API listening on port ${PORT}`);
  console.log(`Contract: ${process.env.CONTRACT_ADDRESS}`);
  console.log(`Network:  Base Sepolia`);
});

export default app;
