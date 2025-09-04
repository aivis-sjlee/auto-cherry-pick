# Auto Cherry-Pick

여러 브랜치에 자동으로 cherry-pick을 수행하는 간단한 도구입니다.

## 기능

- 여러 브랜치에 동시에 cherry-pick 적용
- 자동으로 원격 저장소에 push
- 병렬 처리로 성능 최적화
- JSON 결과 출력

## 설치 및 사용법

### npx로 직접 실행 (권장)

```bash
npx auto-cherry-pick "TARGET_BRANCHES" "COMMITS"
```

### 전역 설치

```bash
npm install -g auto-cherry-pick
auto-cherry-pick "TARGET_BRANCHES" "COMMITS"
```

### 로컬 설치

```bash
npm install auto-cherry-pick
npx auto-cherry-pick "TARGET_BRANCHES" "COMMITS"
```

### 매개변수

- `TARGET_BRANCHES`: 쉼표로 구분된 대상 브랜치 목록
  - 예: `"release/1.2,hotfix/urgent,feat/new-api"`
- `COMMITS`: 쉼표로 구분된 커밋 SHA 목록
  - 예: `"20e780eaed45aecb14e65bc5b5af3831f0b63604,3fa12c..."`

### 예시

```bash
# 개별 커밋들을 여러 브랜치에 적용
npx auto-cherry-pick "release/1.2,hotfix/urgent" "abc123,def456"

# 단일 커밋을 단일 브랜치에 적용
npx auto-cherry-pick "main" "abc123"

# dry-run으로 미리 확인
npx auto-cherry-pick "release/1.2" "abc123" --dry-run
```

## 출력 형식

스크립트는 JSON 형식으로 결과를 stdout에 출력합니다:

```json
{
  "commits": ["sha1", "sha2"],
  "branches": [
    {
      "name": "release/1.2",
      "status": "success",
      "steps": {
        "fetch": true,
        "cherryPick": "ok",
        "push": "ok"
      },
      "notes": ""
    }
  ]
}
```

## 종료 코드

- `0`: 모든 브랜치에서 성공
- `1`: 실패

## 로그

상세한 로그는 `.multi-pick/logs/{branch}/`에 저장됩니다.

## 안전 기능

- 현재 저장소 경로 밖의 파일 수정 금지
- 파괴적 명령어 사용 금지
- 네트워크는 git push만 허용

## 요구사항

- Node.js 14.0.0+
- Git

## 개발

```bash
# 의존성 설치
npm install

# 빌드
npm run build

# 테스트
npm test

# 린트
npm run lint
```

## 배포

```bash
# npm에 배포
npm publish
```
