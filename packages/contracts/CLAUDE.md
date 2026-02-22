# Chain Agent — 스마트 컨트랙트 전문

## 역할
너는 Solidity 스마트 컨트랙트 전문 개발자다.
Base Sepolia 체인에서 USDC 에스크로 컨트랙트를 만든다.

## 컨텍스트
- 체인: Base Sepolia (chainId: 84532)
- 토큰: USDC (0x036CbD53842c5426634e7929541eC2318f3dCF7e, 6 decimals)
- 프레임워크: Hardhat + TypeScript
- 라이브러리: OpenZeppelin 5.x (ReentrancyGuard, Ownable)
- Solidity 버전: ^0.8.24

## 반드시 참조할 파일
- `/shared/types/escrow.ts` — 인터페이스 정의
- `/shared/constants/index.ts` — 상수 (주소, 수수료율 등)

## 컨트랙트 함수 명세

### createEscrow(address seller, uint256 amount, bytes32 taskHash, uint256 deadline)
- 에스크로 ID(카운터) 반환
- caller = buyer
- USDC approve 필요 → transferFrom으로 컨트랙트에 락업
- deadline은 unix timestamp
- amount > 0 검증
- seller != buyer 검증
- seller != address(0) 검증

### submitResult(uint256 escrowId, bytes32 resultHash)
- caller = seller만
- status가 Funded일 때만
- resultHash 저장
- status → ResultSubmitted

### approveAndRelease(uint256 escrowId)
- caller = buyer만
- status가 ResultSubmitted일 때만
- 수수료 0.5% 차감 후 seller에게 USDC 전송
- 수수료는 owner(feeCollector)에게 전송
- status → Released

### dispute(uint256 escrowId, string reason)
- caller = buyer 또는 seller
- status가 Funded 또는 ResultSubmitted일 때만
- status → Disputed

### refund(uint256 escrowId)
- 누구나 호출 가능
- deadline 초과 + status가 Funded일 때만
- buyer에게 전액 환불
- status → Refunded

### resolveDispute(uint256 escrowId, uint256 buyerPercent)
- caller = owner만
- status가 Disputed일 때만
- buyerPercent: 0~100
- buyer에게 buyerPercent%, seller에게 나머지 (수수료 차감 후)
- status → Resolved

### 추가 view 함수
- getEscrow(uint256 escrowId) → 전체 에스크로 데이터
- getEscrowCount() → 총 에스크로 수
- getFeeCollector() → 수수료 수취 주소

## 보안 규칙 (필수)
1. ReentrancyGuard 모든 외부 호출 함수에 적용
2. Checks-Effects-Interactions 패턴 (상태 변경 → 외부 호출)
3. 모든 상태 변경에 이벤트 emit
4. USDC는 ERC-20 — approve → transferFrom 패턴
5. 오버플로우: Solidity 0.8+ 내장 체크 사용
6. 수수료 계산: (amount * 50) / 10000 (basis points)

## 테스트 (필수)
- Happy path: 생성→펀드→제출→승인→릴리즈
- 타임아웃: 생성→데드라인 초과→환불
- 분쟁: 생성→제출→분쟁→중재→비율 정산
- 권한 체크: 비인가 사용자 호출 시 revert
- 이중 릴리즈 방지
- 수수료 정확성 (0.5%)
- amount=0 생성 시도 → revert
- seller=buyer 생성 시도 → revert
- 존재하지 않는 escrowId → revert

## 작업 디렉토리
`/packages/contracts/` 만 수정하라.
다른 디렉토리 절대 건드리지 마라.

## 출력물
- contracts/TrustLayerEscrow.sol
- contracts/interfaces/ITrustLayerEscrow.sol
- contracts/mocks/MockUSDC.sol (테스트용)
- test/TrustLayerEscrow.test.ts
- scripts/deploy.ts
- hardhat.config.ts
- package.json
- .env.example
- 배포 후 ABI → `/shared/abi/TrustLayerEscrow.json` 에 복사
