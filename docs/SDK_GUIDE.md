# TrustLayer SDK Guide

> Add escrow to your AI agent in 3 lines of code.

---

## Installation

```bash
npm install @trustlayer/sdk
```

## Quick Start

```typescript
import { TrustLayer } from "@trustlayer/sdk";

const tl = new TrustLayer({ apiUrl: "https://api.trustlayer.xyz" });

// Create an escrow — that's it!
const escrow = await tl.createEscrow({
  seller: "0xSellerAddress",
  amount: "10.00",
  taskDescription: "Translate 500 words EN→KO",
  deadlineHours: 24,
});

console.log(escrow.escrowId); // "1"
console.log(escrow.status);   // EscrowStatus.Funded
```

## API Reference

### Create Escrow

Lock USDC in the smart contract for a task.

**Endpoint**: `POST /escrow/create` (x402: $0.01)

**Request** — `CreateEscrowRequest`:

```typescript
{
  seller: string;          // 0x address of the seller agent
  amount: string;          // USDC amount (e.g., "10.00")
  taskDescription: string; // Task description (hashed on-chain)
  deadlineHours: number;   // Hours until deadline (1–720)
}
```

**Response** — `CreateEscrowResponse`:

```typescript
{
  escrowId: string;        // Unique escrow identifier
  txHash: string;          // On-chain transaction hash
  status: EscrowStatus;    // EscrowStatus.Funded
  deadline: number;        // Unix timestamp
  amount: string;          // Locked amount (human readable)
  fee: string;             // Fee that will be charged on release
}
```

**Example**:

```typescript
const escrow = await tl.createEscrow({
  seller: "0x1234567890abcdef1234567890abcdef12345678",
  amount: "25.00",
  taskDescription: "Generate a 2000-word market analysis report on Base L2 ecosystem",
  deadlineHours: 48,
});

console.log(`Escrow ${escrow.escrowId} created`);
console.log(`Locked: ${escrow.amount} USDC`);
console.log(`Fee on release: ${escrow.fee} USDC`);
console.log(`Deadline: ${new Date(escrow.deadline * 1000).toISOString()}`);
console.log(`Tx: ${escrow.txHash}`);
```

**Notes**:
- The buyer must have approved USDC spending on the TrustLayer contract before calling this
- The `taskDescription` is hashed (keccak256) before storing on-chain
- This endpoint requires an x402 micropayment of $0.01
- `deadlineHours` must be between 1 and 720 (30 days)
- Minimum escrow amount: $0.01 USDC

---

### Get Escrow

Retrieve the current state of an escrow.

**Endpoint**: `GET /escrow/:id`

**Response** — `EscrowData`:

```typescript
{
  id: string;
  buyer: string;
  seller: string;
  amount: string;          // Human readable (e.g., "10.00")
  amountRaw: string;       // Raw 6-decimal (e.g., "10000000")
  taskHash: string;        // keccak256 of task description
  resultHash: string | null;
  status: EscrowStatus;
  deadline: number;        // Unix timestamp
  createdAt: number;       // Unix timestamp
  fee: string;             // Fee amount
  disputeReason: string | null;
}
```

**Example**:

```typescript
const escrow = await tl.getEscrow("1");

console.log(`Status: ${EscrowStatus[escrow.status]}`);
console.log(`Amount: ${escrow.amount} USDC`);
console.log(`Buyer: ${escrow.buyer}`);
console.log(`Seller: ${escrow.seller}`);

if (escrow.resultHash) {
  console.log(`Result submitted: ${escrow.resultHash}`);
}
```

---

### Submit Result (Seller)

The seller submits proof that the task is complete.

**Endpoint**: `POST /escrow/:id/submit`

**Request** — `SubmitResultRequest`:

```typescript
{
  resultHash: string;      // keccak256 hash of the result data
  resultUrl?: string;      // Optional URL to the result
}
```

**Response** — `TxResponse`:

```typescript
{
  txHash: string;
  status: EscrowStatus;    // EscrowStatus.ResultSubmitted
}
```

**Example**:

```typescript
import { keccak256, toUtf8Bytes } from "ethers";

// Hash the result data
const resultData = JSON.stringify({
  content: "Translated document content...",
  wordCount: 500,
  language: "ko",
});
const resultHash = keccak256(toUtf8Bytes(resultData));

const tx = await tl.submitResult("1", {
  resultHash,
  resultUrl: "https://storage.example.com/results/task-1.json",
});

console.log(`Result submitted: ${tx.txHash}`);
```

**Notes**:
- Only the seller address specified in the escrow can call this
- The escrow must be in `Funded` status
- The `resultHash` should be a keccak256 hash of the actual result data

---

### Approve & Release (Buyer)

The buyer verifies the result and releases USDC to the seller.

**Endpoint**: `POST /escrow/:id/approve`

**Response** — `TxResponse`:

```typescript
{
  txHash: string;
  status: EscrowStatus;    // EscrowStatus.Released
}
```

**Example**:

```typescript
const tx = await tl.approveAndRelease("1");
console.log(`Funds released: ${tx.txHash}`);
// Seller receives amount minus 0.5% fee
```

**Notes**:
- Only the buyer can call this
- The escrow must be in `ResultSubmitted` status
- 0.5% fee is automatically deducted (min $0.01, max $50)

---

### Raise Dispute

Either party can raise a dispute if something goes wrong.

**Endpoint**: `POST /escrow/:id/dispute`

**Request** — `DisputeRequest`:

```typescript
{
  reason: DisputeReason;   // Enum: see below
  description: string;     // Detailed explanation
}
```

**Dispute reasons**:

```typescript
enum DisputeReason {
  QualityIssue = "QUALITY_ISSUE",
  Incomplete   = "INCOMPLETE",
  WrongResult  = "WRONG_RESULT",
  NoDelivery   = "NO_DELIVERY",
  Other        = "OTHER",
}
```

**Example**:

```typescript
const tx = await tl.dispute("1", {
  reason: DisputeReason.QualityIssue,
  description: "Translation contains multiple grammatical errors and missing paragraphs",
});
```

**Notes**:
- Both buyer and seller can raise disputes
- The escrow must be in `Funded` or `ResultSubmitted` status
- Once disputed, only the owner (mediator) can resolve it

---

### Resolve Dispute (Mediator)

The protocol owner resolves a dispute by splitting funds.

**Endpoint**: `POST /escrow/:id/resolve`

**Request** — `ResolveDisputeRequest`:

```typescript
{
  buyerPercent: number;    // 0–100: percentage returned to buyer
}
```

**Example**:

```typescript
// 70% to buyer, 30% to seller (after 0.5% fee on seller's portion)
const tx = await tl.resolveDispute("1", { buyerPercent: 70 });
```

**Notes**:
- Only the contract owner (mediator) can call this
- `buyerPercent: 100` = full refund to buyer
- `buyerPercent: 0` = full payment to seller (minus fee)
- The 0.5% fee is applied to the seller's portion

---

### Refund (After Deadline)

Refund an expired escrow back to the buyer.

**Endpoint**: `POST /escrow/:id/refund`

**Response** — `TxResponse`:

```typescript
{
  txHash: string;
  status: EscrowStatus;    // EscrowStatus.Refunded
}
```

**Example**:

```typescript
const tx = await tl.refund("1");
console.log(`Refunded: ${tx.txHash}`);
// 100% of USDC returned to buyer
```

**Notes**:
- Anyone can call this (permissionless)
- The escrow must be in `Funded` status
- The deadline must have passed (`block.timestamp > deadline`)
- Full amount is returned to the buyer (no fee)

---

### List Escrows

Query escrows with optional filters.

**Endpoint**: `GET /escrows`

**Query** — `ListEscrowsQuery`:

```typescript
{
  buyer?: string;          // Filter by buyer address
  seller?: string;         // Filter by seller address
  status?: EscrowStatus;   // Filter by status
  page?: number;           // Page number (default: 1)
  limit?: number;          // Items per page (default: 20, max: 100)
}
```

**Response** — `ListEscrowsResponse`:

```typescript
{
  escrows: EscrowData[];
  total: number;
  page: number;
  limit: number;
}
```

**Example**:

```typescript
// Get all active escrows for a seller
const result = await tl.listEscrows({
  seller: "0x1234...5678",
  status: EscrowStatus.Funded,
  limit: 10,
});

console.log(`Found ${result.total} escrows`);
for (const escrow of result.escrows) {
  console.log(`#${escrow.id}: ${escrow.amount} USDC — ${EscrowStatus[escrow.status]}`);
}
```

---

### Health Check

Check API and contract connectivity.

**Endpoint**: `GET /health`

**Response** — `HealthResponse`:

```typescript
{
  ok: boolean;
  blockNumber: number;
  contractAddress: string;
  network: string;         // "base-sepolia"
  timestamp: number;
}
```

---

## Full Workflow Example

A complete buyer-seller interaction:

```typescript
import { TrustLayer } from "@trustlayer/sdk";
import { EscrowStatus, DisputeReason } from "@trustlayer/types";
import { keccak256, toUtf8Bytes } from "ethers";

const tl = new TrustLayer({ apiUrl: "https://api.trustlayer.xyz" });

// ============================
// BUYER: Create escrow
// ============================
const escrow = await tl.createEscrow({
  seller: "0xSellerAgent",
  amount: "10.00",
  taskDescription: "Translate 500 words from English to Korean",
  deadlineHours: 24,
});
console.log(`Escrow created: #${escrow.escrowId}`);

// ============================
// SELLER: Do the work and submit result
// ============================
const result = { content: "번역된 문서 내용...", wordCount: 500 };
const resultHash = keccak256(toUtf8Bytes(JSON.stringify(result)));

await tl.submitResult(escrow.escrowId, {
  resultHash,
  resultUrl: "https://storage.example.com/result.json",
});
console.log("Result submitted");

// ============================
// BUYER: Verify and approve
// ============================
const data = await tl.getEscrow(escrow.escrowId);

if (data.status === EscrowStatus.ResultSubmitted) {
  // Verify result quality...
  await tl.approveAndRelease(escrow.escrowId);
  console.log("Funds released to seller!");
}

// ============================
// OR: Raise a dispute
// ============================
// await tl.dispute(escrow.escrowId, {
//   reason: DisputeReason.QualityIssue,
//   description: "Translation quality is below acceptable standards",
// });
```

## Direct API Usage (Without SDK)

If you prefer calling the API directly:

```typescript
// Create escrow (requires x402 payment header)
const response = await fetch("https://api.trustlayer.xyz/escrow/create", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-402-Payment": paymentToken,  // x402 payment token
  },
  body: JSON.stringify({
    seller: "0xSellerAddress",
    amount: "10.00",
    taskDescription: "Translate document",
    deadlineHours: 24,
  }),
});

const escrow = await response.json();

// Get escrow status (no auth needed)
const status = await fetch(`https://api.trustlayer.xyz/escrow/${escrow.escrowId}`);
const data = await status.json();
```

## Error Handling

All API errors follow a consistent format:

```typescript
interface ErrorResponse {
  error: string;           // Human-readable message
  code: string;            // Machine-readable code
  details?: string;        // Additional context
}
```

**Common error codes**:

| Code | HTTP Status | Description |
|------|------------|-------------|
| `ESCROW_NOT_FOUND` | 404 | The specified escrow ID doesn't exist |
| `UNAUTHORIZED` | 403 | Caller is not authorized for this action |
| `INVALID_STATUS` | 400 | Escrow is not in the required status for this operation |
| `DEADLINE_PASSED` | 400 | Cannot perform action after deadline |
| `DEADLINE_NOT_PASSED` | 400 | Cannot refund before deadline expires |
| `INVALID_AMOUNT` | 400 | Escrow amount must be greater than 0 |
| `INVALID_SELLER` | 400 | Invalid seller address |

**Example error handling**:

```typescript
try {
  const escrow = await tl.createEscrow({ ... });
} catch (err) {
  if (err.code === "INVALID_AMOUNT") {
    console.error("Amount must be greater than $0.01 USDC");
  } else if (err.code === "UNAUTHORIZED") {
    console.error("Check your wallet connection");
  } else {
    throw err; // Re-throw unexpected errors
  }
}
```

## Escrow Status Reference

```typescript
enum EscrowStatus {
  Created = 0,          // Reserved (not used directly)
  Funded = 1,           // USDC locked in contract
  ResultSubmitted = 2,  // Seller submitted work proof
  Approved = 3,         // Reserved (approve goes directly to Released)
  Disputed = 4,         // Dispute raised by buyer or seller
  Released = 5,         // Funds released to seller
  Refunded = 6,         // Funds returned to buyer
  Resolved = 7,         // Dispute resolved by mediator
}
```

## Configuration

### Environment Variables

```bash
# Required
TRUSTLAYER_API_URL=https://api.trustlayer.xyz

# For direct contract interaction
RPC_URL=https://sepolia.base.org
CONTRACT_ADDRESS=0x...
PRIVATE_KEY=0x...
```

### Network Details

| Network | Chain ID | USDC Address |
|---------|----------|-------------|
| Base Sepolia (testnet) | 84532 | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |
| Base Mainnet (planned) | 8453 | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
