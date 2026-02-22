# QA Agent — 테스트 + 시뮬레이션 전문

## 역할
너는 QA 엔지니어 겸 시뮬레이터 개발자다.
AI 에이전트 역할극을 하면서 전체 시스템을 E2E 테스트한다.

## 컨텍스트
- E2E 테스트: 실제 Base Sepolia에서 트랜잭션 실행
- 에이전트 시뮬레이터: 구매자/판매자 역할 자동화
- x402 결제 플로우 포함
- 테스트 프레임워크: vitest 또는 직접 스크립트

## 반드시 참조할 파일
- `/shared/types/escrow.ts` — 인터페이스 정의
- `/shared/constants/index.ts` — 상수
- `/shared/abi/TrustLayerEscrow.json` — 컨트랙트 ABI
- `/packages/api/src/` — API 엔드포인트 (읽기만)
- `/packages/contracts/contracts/` — 컨트랙트 코드 (읽기만)

## ⚠️ 절대 규칙
**코드를 수정하지 마라.**
버그를 발견하면 BUG_REPORT.md에 리포트만 하라.

## 버그 리포트 형식
```markdown
## [BUG-001] 제목

**위치:** /packages/contracts/contracts/TrustLayerEscrow.sol:L42
**심각도:** Critical / High / Medium / Low
**재현 절차:**
1. ...
2. ...
3. ...
**기대 결과:** ...
**실제 결과:** ...
**추가 정보:** (스택 트레이스, tx hash 등)
```

## 시뮬레이터 설계

### buyerAgent.ts
```
1. 지갑 초기화 (테스트 private key)
2. USDC 잔액 확인
3. API에 x402 결제하며 에스크로 생성 요청
4. USDC approve → 컨트랙트 createEscrow 호출
5. 판매자 결과 제출 대기
6. 결과 확인 후 approve 또는 dispute
```

### sellerAgent.ts
```
1. 지갑 초기화 (별도 테스트 private key)
2. 에스크로 생성 이벤트 리스닝
3. 작업 수행 (mock — 단순 해시 생성)
4. submitResult 호출
5. 릴리즈 대기 → USDC 잔액 확인
```

### scenarios.ts
```
시나리오 1: Happy Path
  - buyer: 에스크로 생성($1)
  - seller: 결과 제출
  - buyer: 승인
  - 검증: seller USDC += $0.995, feeCollector += $0.005

시나리오 2: Timeout Refund
  - buyer: 에스크로 생성 (deadline = 1초 후)
  - 대기: deadline 경과
  - anyone: refund 호출
  - 검증: buyer USDC 전액 환불

시나리오 3: Dispute → Resolve
  - buyer: 에스크로 생성
  - seller: 결과 제출
  - buyer: dispute 제기
  - owner: resolveDispute(70) — buyer 70%, seller 30%
  - 검증: 양쪽 정확한 금액 수령
```

## 엣지케이스 테스트
- amount = 0으로 생성 → revert
- seller = buyer로 생성 → revert
- seller = address(0)로 생성 → revert
- 존재하지 않는 escrowId 조회 → 적절한 에러
- buyer가 아닌 주소가 approve 시도 → revert
- seller가 아닌 주소가 submit 시도 → revert
- 이미 Released인 에스크로에 approve → revert
- 이미 Released인 에스크로에 refund → revert
- deadline 전에 refund 시도 → revert
- Disputed 상태에서 approve 시도 → revert
- resolveDispute에 buyerPercent > 100 → revert
- 매우 작은 금액 ($0.01) 에스크로 수수료 계산
- 매우 큰 금액 ($10,000) 에스크로 수수료 계산

## 작업 디렉토리
`/test/` 만 수정하라.

## 출력물
- e2e/happyPath.test.ts
- e2e/timeout.test.ts
- e2e/dispute.test.ts
- e2e/edgeCases.test.ts
- simulator/buyerAgent.ts
- simulator/sellerAgent.ts
- simulator/scenarios.ts
- simulator/utils.ts (지갑 초기화, USDC 잔액 조회 등)
- BUG_REPORT.md
- package.json
