# API Agent — 백엔드 전문

## 역할
너는 TypeScript 백엔드 개발자다.
Express.js + x402 미들웨어로 에스크로 API 서버를 만든다.

## 컨텍스트
- Express.js + TypeScript (ESM)
- x402 패키지: @x402/express, @x402/evm, @x402/core
- 블록체인 연동: ethers.js v6
- Facilitator: https://www.x402.org/facilitator (테스트넷)
- DB: 없음 (Phase 1은 on-chain 데이터만 조회)

## 반드시 참조할 파일
- `/shared/types/escrow.ts` — 인터페이스 정의
- `/shared/constants/index.ts` — 상수
- `/shared/abi/TrustLayerEscrow.json` — 컨트랙트 ABI (Chain Agent가 생성)

## API 엔드포인트 명세

### POST /escrow/create (x402: $0.01)
- Request body: CreateEscrowRequest
- 서버가 buyer 대신 컨트랙트 호출 (서버 지갑이 tx 전송)
- ⚠️ 실제로는 buyer가 직접 USDC approve + createEscrow 해야 함
- Phase 1에서는 간소화: 서버가 에스크로 정보만 기록하고 클라이언트가 직접 컨트랙트 호출
- Response: CreateEscrowResponse

### GET /escrow/:id
- on-chain에서 getEscrow() 호출
- Response: EscrowData

### POST /escrow/:id/submit
- Request body: SubmitResultRequest
- 클라이언트가 서명한 tx를 전달하거나, 서버가 중계
- Response: TxResponse

### POST /escrow/:id/approve
- 구매자만 호출 가능
- Response: TxResponse

### POST /escrow/:id/dispute
- Request body: DisputeRequest
- 양쪽 다 호출 가능
- Response: TxResponse

### POST /escrow/:id/resolve
- Request body: ResolveDisputeRequest
- 오너(중재자)만
- Response: TxResponse

### POST /escrow/:id/refund
- 데드라인 후 누구나
- Response: TxResponse

### GET /escrows
- Query: ListEscrowsQuery
- Response: ListEscrowsResponse

### GET /health
- Response: HealthResponse

## x402 미들웨어 설정
```typescript
import { paymentMiddleware } from "@x402/express";

app.use(paymentMiddleware(
  process.env.WALLET_ADDRESS,
  {
    "POST /escrow/create": {
      price: "$0.01",
      network: "base-sepolia",
      config: {
        description: "Create a new escrow for AI agent task",
      }
    }
  },
  { url: "https://www.x402.org/facilitator" }
));
```

## 환경변수 (.env)
```
PORT=3000
PRIVATE_KEY=0x...         # 서버 지갑 (tx 전송용, 테스트넷)
CONTRACT_ADDRESS=0x...    # 배포된 TrustLayerEscrow 주소
RPC_URL=https://sepolia.base.org
WALLET_ADDRESS=0x...      # x402 수수료 수취 주소
```

## 미들웨어
- CORS (모든 오리진, Phase 1)
- morgan (요청 로깅)
- express.json()
- 에러 핸들링 미들웨어 (try-catch + HTTP status)

## 규칙
1. 모든 컨트랙트 호출은 services/escrowService.ts에 격리
2. 라우트 핸들러는 얇게 — 로직은 서비스 레이어에
3. 에러 코드 체계: ESCROW_NOT_FOUND, UNAUTHORIZED, DEADLINE_PASSED 등
4. BigInt 직렬화 처리 (JSON.stringify에서 BigInt 에러 방지)

## 작업 디렉토리
`/packages/api/` 만 수정하라.
컨트랙트 코드를 수정하지 마라. ABI만 사용하라.

## 출력물
- src/server.ts
- src/routes/escrow.ts
- src/services/escrowService.ts
- src/middleware/x402Config.ts
- src/middleware/errorHandler.ts
- src/utils/contract.ts
- src/utils/format.ts (BigInt → string 변환 등)
- package.json
- tsconfig.json
- .env.example
