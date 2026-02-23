# TrustLayer — QA Bug Report

> QA Agent가 코드 리뷰 및 스펙 분석 중 발견한 이슈를 기록합니다.
> 컨트랙트/API 구현 전 단계이므로, 현재는 **스펙 리뷰 기반** 리포트입니다.
> 실제 E2E 테스트 실행 후 추가 발견 사항을 업데이트합니다.

---

## [BUG-001] shared/abi/ 디렉토리가 비어 있음 — ABI 미생성

**위치:** /shared/abi/
**심각도:** Critical
**상태:** Blocker — Chain Agent 미실행

**재현 절차:**
1. /shared/abi/ 디렉토리 확인
2. TrustLayerEscrow.json 파일 없음

**기대 결과:** Chain Agent가 컨트랙트 컴파일 후 ABI를 /shared/abi/TrustLayerEscrow.json에 내보내야 함
**실제 결과:** 파일 없음
**영향:** QA 테스트 코드가 인라인 ABI를 사용 중. Chain Agent가 ABI를 내보내면 utils.ts의 ESCROW_ABI를 shared ABI로 교체 필요.

---

## [BUG-002] 스펙 불일치 — EscrowStatus 흐름에 "Approved" 상태 불명확

**위치:** /shared/types/escrow.ts:L13-L22
**심각도:** Medium

**설명:**
EscrowStatus enum에 `Approved = 3`이 정의되어 있으나, `approveAndRelease()`가 호출되면 바로 `Released = 5`로 전이되는지, `Approved`를 거쳤다가 `Released`로 가는지 스펙이 불명확.

**기대 결과:** 상태 전이 다이어그램이 명확해야 함
- Created(0) → Funded(1) → ResultSubmitted(2) → ???Approved(3)??? → Released(5)
- 또는: Created → Funded → ResultSubmitted → Released (Approved 스킵)

**추가 정보:** Chain Agent의 CLAUDE.md에서는 `approveAndRelease`로 한 번에 처리라고 기술. Approved 상태가 실제로 사용되는지 확인 필요.

---

## [BUG-003] 스펙 불일치 — createEscrow 흐름에 "Created" vs "Funded" 불명확

**위치:** /shared/types/escrow.ts:L13-14
**심각도:** Medium

**설명:**
EscrowStatus에 `Created = 0`과 `Funded = 1`이 있다.
- 시나리오 1: createEscrow가 USDC transferFrom을 포함하면 → 바로 Funded
- 시나리오 2: create → approve → fund 2단계라면 → Created 후 Funded

Chain Agent CLAUDE.md 스펙: "createEscrow(seller, amount, taskHash, deadline)" — 단일 호출에 ERC-20 approve + transferFrom이 포함되어야 함.
만약 컨트랙트가 Created 상태로 만들고 별도 fund 호출이 필요하면, 현재 시뮬레이터의 가정(create 후 바로 Funded)이 깨짐.

**기대 결과:** createEscrow 호출 시 바로 Funded 상태
**영향:** E2E 테스트에서 create 직후 status == Funded를 기대 중

---

## [BUG-004] deadline 검증 범위 — 초 단위 deadline 허용 여부

**위치:** /shared/constants/index.ts:L51-52
**심각도:** Low

**설명:**
스펙: `MIN_DEADLINE_HOURS = 1`, `MAX_DEADLINE_HOURS = 720`
컨트랙트가 deadline을 unix timestamp로 받는다면, 1시간 미만의 deadline도 기술적으로 가능.
QA 시뮬레이터의 timeout 테스트에서 5초 deadline을 사용하는데, 컨트랙트가 최소 1시간을 강제하면 이 테스트가 실패함.

**기대 결과:** 컨트랙트가 deadline을 raw unix timestamp로 받고 최소값 검증을 하지 않거나, 테스트넷에서는 짧은 deadline 허용
**영향:** timeout.test.ts의 짧은 deadline 테스트가 실패할 수 있음. 필요 시 deadline 검증을 우회하는 테스트 전략 변경 필요.

---

## [BUG-005] resolveDispute 수수료 처리 모호

**위치:** Chain Agent CLAUDE.md 스펙
**심각도:** Medium

**설명:**
dispute 해결 시 수수료 처리가 불명확:
- 옵션 A: 수수료를 먼저 차감한 후 나머지를 buyer/seller에게 분배
- 옵션 B: 전체 금액을 분배하고 수수료는 별도

현재 QA 코드는 옵션 A를 가정:
```
fee = amount * 0.5%
net = amount - fee
buyerReturn = net * buyerPercent / 100
sellerReturn = net - buyerReturn
```

컨트랙트 구현이 다르면 dispute 테스트의 잔액 검증이 실패함.

---

## [BUG-006] refund 시 수수료 여부 미확정

**위치:** Chain Agent CLAUDE.md 스펙
**심각도:** Medium

**설명:**
타임아웃 환불 시 수수료가 차감되는지 여부가 명시되지 않음.
- 일반적 기대: 환불은 수수료 없이 전액 반환
- 가능한 구현: 환불에도 0.5% 수수료 차감

현재 QA 코드는 **수수료 없는 전액 환불**을 가정.
`buyerAfter - buyerBefore == 0` (차이 없음 = 전액 복구)

---

## [BUG-007] 잠재적 이슈 — dispute 호출 권한

**위치:** /shared/types/escrow.ts:L133 (`DISPUTE: "POST /escrow/:id/dispute"`)
**심각도:** Low

**설명:**
API 라우트 주석에 "양쪽 다"라고 표기. 컨트랙트에서도 buyer와 seller 모두 dispute를 호출할 수 있어야 함.
하지만 Chain Agent CLAUDE.md에서는 `dispute(escrowId, reason)` — 호출 권한에 대한 명시적 언급 없음.

**기대 결과:** buyer 또는 seller만 dispute 가능 (제3자는 불가)
**영향:** edgeCases 테스트에 제3자 dispute 테스트 추가 고려

---

## [BUG-008] getEscrowCount()와 escrowId의 관계 불명확

**위치:** Chain Agent CLAUDE.md
**심각도:** Low

**설명:**
escrowId가 0부터 순차 증가하는지, 1부터인지 명시되지 않음.
- `getEscrowCount() = 0` → 첫 생성 시 id = 0인지 1인지
- 이에 따라 "존재하지 않는 escrowId" 엣지케이스 테스트의 기대값이 달라짐.

---

## 테스트 실행 전 확인사항 (Pre-requisites)

| 항목 | 상태 | 비고 |
|------|------|------|
| Chain Agent 완료 | ❌ | 컨트랙트 미배포 |
| ABI 내보내기 | ❌ | /shared/abi/ 비어있음 |
| API Agent 완료 | ❌ | 엔드포인트 미구현 |
| Base Sepolia ETH | ⏳ | Faucet에서 수령 필요 |
| Base Sepolia USDC | ⏳ | 테스트용 USDC 필요 |
| .env 설정 | ⏳ | .env.example → .env 복사 후 키 입력 |

---

> 마지막 업데이트: 2026-02-22
> QA Agent — 코드 리뷰 기반 초기 보고서
