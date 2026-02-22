# TrustLayer — AI Agent Escrow Protocol

## 프로젝트 개요
x402 프로토콜 위에 구축된 AI 에이전트 간 에스크로 플랫폼.
구매자 에이전트가 작업을 요청하고 USDC를 에스크로에 락업 → 판매자 에이전트가 작업 수행 후 결과 제출 → 검증 후 자동 릴리즈.

## 기술 스택
- Chain: Base Sepolia (chainId: 84532) → 추후 Base Mainnet
- Token: USDC (0x036CbD53842c5426634e7929541eC2318f3dCF7e)
- Protocol: x402 (HTTP 402 Payment Required)
- Backend: TypeScript + Express + @x402/express
- Smart Contract: Solidity + Hardhat + OpenZeppelin
- Blockchain: ethers.js v6
- Facilitator: https://www.x402.org/facilitator

## 모노레포 구조
```
trustlayer/
├── CLAUDE.md                 ← 이 파일 (전체 컨텍스트)
├── shared/                   ← 에이전트 간 공유 인터페이스 (수정: Architect만)
│   ├── types/                ← TypeScript 타입 정의
│   ├── abi/                  ← 컨트랙트 ABI (Chain Agent가 생성)
│   └── constants/            ← 공유 상수
├── packages/
│   ├── contracts/            ← Chain Agent 영역
│   ├── api/                  ← API Agent 영역
│   └── web/                  ← Front Agent 영역 (Phase 2)
├── test/                     ← QA Agent 영역
├── docs/                     ← Docs Agent 영역
└── marketing/                ← Marketing Agent 영역
```

## 핵심 규칙
1. 모든 에이전트는 /shared/types/의 타입을 import해서 사용
2. 각 에이전트는 자기 디렉토리만 수정 (다른 디렉토리 수정 금지)
3. 환경변수는 .env 파일로 관리 (하드코딩 절대 금지)
4. TypeScript strict mode 필수
5. git commit은 conventional commits (feat:, fix:, test:, docs:)
6. 모든 public 함수에 JSDoc 주석
7. 에러는 삼키지 말고 상위로 전파

## 수수료 모델
- 에스크로 릴리즈 시 0.5% 수수료 자동 차감
- 최소 수수료: $0.01
- 최대 수수료: $50
- API 에스크로 생성: x402로 $0.01 과금
