# 🚀 TrustLayer 바이브코딩 시작 가이드

## 선생님이 할 일 (순서대로)

### Step 0: 프로젝트 폴더 복사
이 trustlayer 폴더 전체를 `D:\01_Project\trustlayer`에 복사하세요.

### Step 1: WSL에서 프로젝트 열기
```bash
cd /mnt/d/01_Project/trustlayer
```

### Step 2: Git 초기화
```bash
git init
git add .
git commit -m "feat: initial monorepo structure with shared types and agent configs"
```

---

## 에이전트별 실행 방법

### 🧠 Architect Agent (= 이 Claude 대화)
이미 진행 중. 추가 설계가 필요하면 여기서 대화하면 됩니다.

### ⛓️ Chain Agent (터미널 탭 1)
```bash
# WSL 터미널 새 탭 열기
cd /mnt/d/01_Project/trustlayer/packages/contracts
claude

# Claude Code가 열리면 첫 프롬프트:
```
```
CLAUDE.md를 읽고 TrustLayerEscrow 스마트 컨트랙트를 처음부터 구현해줘.

순서:
1. npm init + Hardhat 설치 + 설정
2. OpenZeppelin 설치
3. ITrustLayerEscrow.sol 인터페이스 작성
4. TrustLayerEscrow.sol 구현
5. MockUSDC.sol (테스트용 ERC-20)
6. 테스트 작성 + 실행
7. 모든 테스트 통과 확인

/shared/types/escrow.ts 와 /shared/constants/index.ts 를 참조해서
인터페이스와 일치하게 만들어.
```

### 🔌 API Agent (터미널 탭 2)
```bash
# ⚠️ Chain Agent가 ABI를 /shared/abi/에 export한 후 시작!
cd /mnt/d/01_Project/trustlayer/packages/api
claude

# Claude Code가 열리면 첫 프롬프트:
```
```
CLAUDE.md를 읽고 Express + x402 에스크로 API 서버를 처음부터 구현해줘.

순서:
1. npm init + 패키지 설치 (express, @x402/express, ethers 등)
2. TypeScript 설정
3. 서버 구조 잡기 (routes, services, middleware)
4. x402 paymentMiddleware 설정
5. escrowService.ts — 컨트랙트 ABI로 on-chain 호출
6. 모든 엔드포인트 구현
7. curl 테스트 명령어 작성

/shared/types/escrow.ts, /shared/constants/index.ts, /shared/abi/TrustLayerEscrow.json을
참조해서 구현해.
```

### 🧪 QA Agent (터미널 탭 3)
```bash
# ⚠️ Chain + API 둘 다 완성된 후 시작!
cd /mnt/d/01_Project/trustlayer/test
claude

# Claude Code가 열리면 첫 프롬프트:
```
```
CLAUDE.md를 읽고 E2E 테스트와 에이전트 시뮬레이터를 만들어줘.

순서:
1. npm init + 패키지 설치 (ethers, dotenv 등)
2. 유틸리티 (지갑 초기화, USDC 잔액 조회)
3. buyerAgent.ts 시뮬레이터
4. sellerAgent.ts 시뮬레이터
5. 3개 시나리오 (happy path, timeout, dispute)
6. 엣지케이스 테스트 10개+
7. 실행 + BUG_REPORT.md 작성

/shared/ 와 /packages/ 코드를 읽되, 수정하지 마.
버그 발견 시 BUG_REPORT.md에만 기록해.
```

### 📝 Marketing Agent (터미널 탭 4 또는 별도 Claude 대화)
```bash
cd /mnt/d/01_Project/trustlayer/marketing
claude

# 첫 프롬프트:
```
```
CLAUDE.md를 읽고 론칭 준비 콘텐츠를 만들어줘.

순서:
1. /docs/README.md — GitHub 메인 (영문)
2. marketing/twitter_launch_thread.md — 론칭 트위터 쓰레드
3. marketing/blog_why_escrow.md — "Why AI Agents Need Escrow" 블로그
4. docs/ARCHITECTURE.md — 아키텍처 문서 (mermaid 다이어그램)
5. docs/SDK_GUIDE.md — SDK 사용 가이드 (3줄 예제 중심)

/shared/types/escrow.ts를 읽어서 SDK 예제를 정확하게 만들어.
```

---

## 실행 타임라인

```
Day 1:
  09:00  Architect (이 대화) — 설계 확인, 추가 조정
  09:30  Chain Agent — 컨트랙트 구현 시작
  10:00  Marketing Agent — 병렬로 콘텐츠 작업 (선택)
  ~저녁  Chain Agent 완료 → ABI export 확인

Day 2:
  09:00  API Agent — ABI 기반으로 백엔드 구현
  ~저녁  API Agent 완료 → curl로 기본 테스트

Day 3:
  09:00  QA Agent — E2E 테스트 + 시뮬레이터
  ~점심  버그 리포트 → Chain/API Agent에서 수정
  ~저녁  모든 시나리오 통과

Day 4:
  09:00  최종 통합 확인
  10:00  Marketing Agent — README + 쓰레드 최종
  11:00  GitHub 퍼블릭 공개
  12:00  Twitter 론칭 쓰레드 발행
```

---

## 주의사항

1. **Chain Agent가 끝나야 API Agent 시작 가능** — ABI가 필요하므로
2. **API Agent가 끝나야 QA Agent 시작 가능** — 엔드포인트 테스트하므로
3. **Marketing Agent는 언제든 병렬 가능** — 코드 의존성 없음
4. Claude Code 세션이 길어지면 컨텍스트 오염 → 새 세션 시작 추천
5. 각 에이전트가 "다른 디렉토리 수정해도 되나요?" 물으면 → **절대 NO**
