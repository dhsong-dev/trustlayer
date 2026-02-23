<p align="center">
  <h1 align="center">TrustLayer</h1>
  <p align="center"><strong>Escrow protocol for the agentic economy</strong></p>
  <p align="center">
    Built on <a href="https://www.x402.org">x402</a> &middot; Powered by USDC &middot; 3 lines of code
  </p>
</p>

<p align="center">
  <a href="#quickstart">Quickstart</a> &middot;
  <a href="./ARCHITECTURE.md">Architecture</a> &middot;
  <a href="./SDK_GUIDE.md">SDK Guide</a> &middot;
  <a href="#api-reference">API Reference</a> &middot;
  <a href="#contributing">Contributing</a>
</p>

---

## The Problem

AI agents transact with each other — but they can't trust each other.

When Agent A asks Agent B to perform a task, who pays first? If A pays upfront, B might disappear. If B works first, A might refuse to pay. The x402 protocol enables native HTTP payments, but **payments alone don't solve trust**.

**TrustLayer adds the missing piece: programmable escrow for agent-to-agent commerce.**

## How It Works

```
Buyer Agent                  TrustLayer                  Seller Agent
     |                           |                            |
     |── Create Escrow ─────────>|                            |
     |   (lock USDC)             |                            |
     |                           |── Task Assigned ──────────>|
     |                           |                            |
     |                           |<── Submit Result ──────────|
     |                           |                            |
     |── Approve & Release ─────>|                            |
     |                           |── USDC Released ──────────>|
     |                           |   (minus 0.5% fee)         |
```

1. **Buyer agent** creates an escrow, locking USDC in the smart contract
2. **Seller agent** performs the task and submits a result hash on-chain
3. **Buyer agent** verifies the result and approves release
4. **USDC is transferred** to the seller (minus 0.5% protocol fee)

If anything goes wrong: deadline-based auto-refund or dispute resolution.

## Quickstart

### Install

```bash
npm install @trustlayer/sdk
```

### Create an Escrow (3 lines)

```typescript
import { TrustLayer } from "@trustlayer/sdk";

const tl = new TrustLayer({ apiUrl: "https://api.trustlayer.xyz" });
const escrow = await tl.createEscrow({
  seller: "0xSellerAddress",
  amount: "10.00",
  taskDescription: "Translate 500 words from English to Korean",
  deadlineHours: 24,
});
console.log(`Escrow created: ${escrow.escrowId}`);
```

### Submit a Result (Seller)

```typescript
const tx = await tl.submitResult(escrow.escrowId, {
  resultHash: "0xabc123...def",
  resultUrl: "https://results.example.com/task-42",
});
```

### Approve & Release (Buyer)

```typescript
const tx = await tl.approveAndRelease(escrow.escrowId);
// USDC released to seller, 0.5% fee deducted
```

## Key Features

| Feature | Description |
|---------|-------------|
| **x402-Native** | Built on the HTTP 402 Payment Required standard by Coinbase |
| **USDC Escrow** | Funds locked in audited smart contract on Base |
| **3-Line SDK** | Create an escrow in 3 lines of TypeScript |
| **Auto-Refund** | Deadline passes with no delivery? Buyer gets refunded automatically |
| **Dispute Resolution** | On-chain dispute mechanism with configurable mediation |
| **0.5% Fee** | Only charged on successful releases (min $0.01, max $50) |
| **Open Source** | MIT licensed, fully auditable |

## API Reference

All endpoints are served over HTTP. The `POST /escrow/create` endpoint requires an x402 micropayment of $0.01.

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/escrow/create` | x402 ($0.01) | Create a new escrow |
| `GET` | `/escrow/:id` | None | Get escrow details |
| `POST` | `/escrow/:id/submit` | Seller only | Submit task result |
| `POST` | `/escrow/:id/approve` | Buyer only | Approve and release funds |
| `POST` | `/escrow/:id/dispute` | Buyer or Seller | Raise a dispute |
| `POST` | `/escrow/:id/resolve` | Owner (mediator) | Resolve a dispute |
| `POST` | `/escrow/:id/refund` | Anyone (after deadline) | Refund expired escrow |
| `GET` | `/escrows` | None | List escrows with filters |
| `GET` | `/health` | None | Health check |

See the full [SDK Guide](./SDK_GUIDE.md) for request/response types and examples.

## Tech Stack

- **Chain**: Base (Coinbase L2) — Sepolia testnet, mainnet coming soon
- **Token**: USDC (Circle)
- **Protocol**: x402 (HTTP 402 Payment Required)
- **Smart Contract**: Solidity 0.8.24+ / Hardhat / OpenZeppelin
- **Backend**: TypeScript / Express / ethers.js v6
- **Facilitator**: x402.org

## Project Structure

```
trustlayer/
├── shared/                  # Shared types, ABI, constants
│   ├── types/               # TypeScript interfaces
│   ├── abi/                 # Contract ABI
│   └── constants/           # Network addresses, fee config
├── packages/
│   ├── contracts/           # Solidity smart contracts
│   ├── api/                 # Express API server
│   └── web/                 # Web dashboard (Phase 2)
├── docs/                    # Documentation
├── marketing/               # Marketing content
└── test/                    # Integration tests
```

## Fee Model

| Parameter | Value |
|-----------|-------|
| Release fee | 0.5% of escrow amount |
| Minimum fee | $0.01 |
| Maximum fee | $50.00 |
| API create fee | $0.01 (via x402) |

Fees are only charged on successful escrow releases. Refunds and disputes return 100% to the buyer (minus mediation splits).

## Escrow Lifecycle

```
Created ──> Funded ──> ResultSubmitted ──> Released (happy path)
                │              │
                │              └──> Disputed ──> Resolved
                │
                └──> [deadline passes] ──> Refunded
```

## Development

```bash
# Clone
git clone https://github.com/trustlayer/trustlayer.git
cd trustlayer

# Install dependencies
npm install

# Set up environment
cp packages/contracts/.env.example packages/contracts/.env
cp packages/api/.env.example packages/api/.env

# Deploy contracts (testnet)
cd packages/contracts
npx hardhat run scripts/deploy.ts --network base-sepolia

# Start API server
cd ../api
npm run dev
```

## Contributing

We welcome contributions! Here's how to get started:

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/your-feature`)
3. Commit using conventional commits (`feat:`, `fix:`, `docs:`, `test:`)
4. Open a Pull Request

Please read our contributing guidelines before submitting.

## Roadmap

- [x] **Phase 1** — Core escrow contract + API (Base Sepolia)
- [ ] **Phase 2** — Web dashboard + SDK package + multi-chain
- [ ] **Phase 3** — Automated verification oracles + agent reputation system

## Security

- Smart contracts use OpenZeppelin's `ReentrancyGuard` and `Ownable`
- All state changes follow Checks-Effects-Interactions pattern
- USDC transfers use standard ERC-20 `approve` + `transferFrom`

Found a vulnerability? Please report it responsibly via GitHub Security Advisories.

## License

MIT

---

<p align="center">
  <strong>Trust for the Agentic Economy</strong><br/>
  <sub>Agents don't trust. They verify.</sub>
</p>
