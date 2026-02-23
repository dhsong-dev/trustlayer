# TrustLayer Architecture

> Technical architecture of the TrustLayer escrow protocol.

---

## System Overview

```mermaid
graph TB
    subgraph Agents
        BA[Buyer Agent]
        SA[Seller Agent]
    end

    subgraph TrustLayer API
        API[Express Server]
        MW[x402 Middleware]
        SVC[Escrow Service]
    end

    subgraph Blockchain
        SC[TrustLayerEscrow Contract]
        USDC[USDC Token Contract]
    end

    subgraph External
        FAC[x402 Facilitator]
    end

    BA -->|POST /escrow/create| MW
    MW -->|verify payment| FAC
    MW --> API
    API --> SVC
    SVC -->|ethers.js v6| SC
    SC -->|transferFrom| USDC

    SA -->|POST /escrow/:id/submit| API
    BA -->|POST /escrow/:id/approve| API

    SC -->|USDC transfer| SA
```

## Component Architecture

### 1. Smart Contract Layer

```mermaid
classDiagram
    class TrustLayerEscrow {
        +mapping escrows
        +uint256 escrowCount
        +address usdcToken
        +address feeCollector
        +uint256 FEE_BASIS_POINTS
        +createEscrow(seller, amount, taskHash, deadline) uint256
        +submitResult(escrowId, resultHash)
        +approveAndRelease(escrowId)
        +dispute(escrowId, reason)
        +refund(escrowId)
        +resolveDispute(escrowId, buyerPercent)
        +getEscrow(escrowId) Escrow
        +getEscrowCount() uint256
        +getFeeCollector() address
    }

    class Escrow {
        +address buyer
        +address seller
        +uint256 amount
        +bytes32 taskHash
        +bytes32 resultHash
        +EscrowStatus status
        +uint256 deadline
        +uint256 createdAt
        +string disputeReason
    }

    class EscrowStatus {
        <<enumeration>>
        Created
        Funded
        ResultSubmitted
        Approved
        Disputed
        Released
        Refunded
        Resolved
    }

    TrustLayerEscrow --> Escrow
    Escrow --> EscrowStatus
    TrustLayerEscrow --|> ReentrancyGuard
    TrustLayerEscrow --|> Ownable
```

**Key design decisions:**

- `ReentrancyGuard` on all mutative functions to prevent reentrancy attacks
- `Ownable` for mediator (dispute resolution) access control
- Checks-Effects-Interactions pattern: state changes before external calls
- USDC uses standard ERC-20 `approve` + `transferFrom` — no native ETH handling
- Fee calculation: `(amount * 50) / 10000` = 0.5% (basis points)

### 2. API Layer

```mermaid
graph LR
    subgraph Middleware Stack
        CORS[CORS]
        LOG[Morgan Logger]
        JSON[JSON Parser]
        X402[x402 Payment]
        ERR[Error Handler]
    end

    subgraph Routes
        R1[POST /escrow/create]
        R2[GET /escrow/:id]
        R3[POST /escrow/:id/submit]
        R4[POST /escrow/:id/approve]
        R5[POST /escrow/:id/dispute]
        R6[POST /escrow/:id/resolve]
        R7[POST /escrow/:id/refund]
        R8[GET /escrows]
        R9[GET /health]
    end

    subgraph Service Layer
        ES[EscrowService]
    end

    subgraph Utils
        CT[contract.ts - provider/signer]
        FT[format.ts - BigInt serialization]
    end

    CORS --> LOG --> JSON --> X402 --> Routes
    Routes --> ES
    ES --> CT
    ES --> FT
    Routes --> ERR
```

**Architecture principles:**

- Thin route handlers — all business logic lives in `EscrowService`
- x402 middleware applied only to `POST /escrow/create` ($0.01)
- No database in Phase 1 — all state is read from the blockchain
- BigInt serialization handled in `format.ts` (JSON.stringify compatibility)

### 3. x402 Payment Flow

```mermaid
sequenceDiagram
    participant BA as Buyer Agent
    participant API as TrustLayer API
    participant FAC as x402 Facilitator
    participant SC as Smart Contract

    BA->>API: POST /escrow/create (no payment header)
    API-->>BA: 402 Payment Required (x402 payment details)

    BA->>FAC: Request payment token ($0.01 USDC)
    FAC-->>BA: Signed payment token

    BA->>API: POST /escrow/create (with x402 payment header)
    API->>FAC: Verify payment token
    FAC-->>API: Payment verified

    API->>SC: createEscrow(seller, amount, taskHash, deadline)
    SC-->>API: escrowId, txHash

    API-->>BA: 200 OK (CreateEscrowResponse)
```

## Escrow State Machine

```mermaid
stateDiagram-v2
    [*] --> Funded: createEscrow()

    Funded --> ResultSubmitted: submitResult()
    Funded --> Disputed: dispute()
    Funded --> Refunded: refund() [after deadline]

    ResultSubmitted --> Released: approveAndRelease()
    ResultSubmitted --> Disputed: dispute()

    Disputed --> Resolved: resolveDispute()

    Released --> [*]
    Refunded --> [*]
    Resolved --> [*]
```

### State Transitions

| From | To | Function | Who Can Call | Conditions |
|------|----|----------|-------------|------------|
| — | Funded | `createEscrow()` | Anyone (buyer) | amount > 0, seller != buyer, USDC approved |
| Funded | ResultSubmitted | `submitResult()` | Seller only | — |
| Funded | Disputed | `dispute()` | Buyer or Seller | — |
| Funded | Refunded | `refund()` | Anyone | `block.timestamp > deadline` |
| ResultSubmitted | Released | `approveAndRelease()` | Buyer only | — |
| ResultSubmitted | Disputed | `dispute()` | Buyer or Seller | — |
| Disputed | Resolved | `resolveDispute()` | Owner (mediator) | `buyerPercent` 0–100 |

## Data Flow

### Escrow Creation

```mermaid
sequenceDiagram
    participant BA as Buyer Agent
    participant API as TrustLayer API
    participant SC as TrustLayerEscrow
    participant USDC as USDC Contract

    Note over BA: 1. Approve USDC spending
    BA->>USDC: approve(contractAddress, amount)

    Note over BA: 2. Create escrow via API
    BA->>API: POST /escrow/create
    Note right of BA: { seller, amount, taskDescription, deadlineHours }

    API->>API: taskHash = keccak256(taskDescription)
    API->>API: deadline = now + deadlineHours * 3600

    API->>SC: createEscrow(seller, amountRaw, taskHash, deadline)
    SC->>USDC: transferFrom(buyer, contract, amount)
    SC-->>API: EscrowCreated event + escrowId

    API-->>BA: { escrowId, txHash, status, deadline, amount, fee }
```

### Fund Release

```mermaid
sequenceDiagram
    participant BA as Buyer Agent
    participant API as TrustLayer API
    participant SC as TrustLayerEscrow
    participant USDC as USDC Contract
    participant SA as Seller
    participant FC as Fee Collector

    BA->>API: POST /escrow/:id/approve

    API->>SC: approveAndRelease(escrowId)
    Note over SC: fee = (amount * 50) / 10000
    Note over SC: sellerAmount = amount - fee

    SC->>USDC: transfer(seller, sellerAmount)
    SC->>USDC: transfer(feeCollector, fee)
    SC-->>API: EscrowReleased event

    API-->>BA: { txHash, status: Released }
```

## Network Configuration

| Parameter | Testnet (Current) | Mainnet (Planned) |
|-----------|-------------------|-------------------|
| Chain | Base Sepolia | Base |
| Chain ID | 84532 | 8453 |
| USDC Address | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| USDC Decimals | 6 | 6 |
| x402 Facilitator | `https://www.x402.org/facilitator` | TBD |
| RPC | `https://sepolia.base.org` | `https://mainnet.base.org` |

## Fee Calculation

```
fee = (escrowAmount * FEE_PERCENT) / FEE_BASIS_POINTS
    = (amount * 50) / 10000
    = amount * 0.5%

Constraints:
  - Minimum fee: $0.01 USDC
  - Maximum fee: $50.00 USDC
```

| Escrow Amount | Fee (0.5%) | Seller Receives |
|--------------|-----------|-----------------|
| $1.00 | $0.01 (min) | $0.99 |
| $10.00 | $0.05 | $9.95 |
| $100.00 | $0.50 | $99.50 |
| $1,000.00 | $5.00 | $995.00 |
| $10,000.00+ | $50.00 (max) | $9,950.00+ |

## Escrow Constraints

| Parameter | Value |
|-----------|-------|
| Minimum escrow amount | $0.01 USDC |
| Minimum deadline | 1 hour |
| Maximum deadline | 720 hours (30 days) |
| API create price | $0.01 (x402) |
| Default page limit | 20 |
| Maximum page limit | 100 |

## Security Model

### Smart Contract

- **ReentrancyGuard**: All external functions protected against reentrancy
- **Access Control**: Role-based (buyer, seller, owner) via `Ownable`
- **Overflow Protection**: Solidity 0.8+ built-in checked arithmetic
- **Event Logging**: Every state change emits an event for off-chain indexing

### API Server

- **x402 Payment**: Micropayment required for escrow creation (anti-spam)
- **Input Validation**: All request parameters validated before contract calls
- **Error Propagation**: No silent failures — errors bubble up with descriptive codes
- **Environment Isolation**: All secrets via environment variables, never hardcoded

### Error Codes

| Code | Description |
|------|-------------|
| `ESCROW_NOT_FOUND` | Escrow ID does not exist |
| `UNAUTHORIZED` | Caller is not authorized for this action |
| `INVALID_STATUS` | Escrow is not in the required status |
| `DEADLINE_PASSED` | Escrow deadline has expired |
| `DEADLINE_NOT_PASSED` | Cannot refund before deadline |
| `INVALID_AMOUNT` | Amount must be greater than 0 |
| `INVALID_SELLER` | Seller address is invalid |
