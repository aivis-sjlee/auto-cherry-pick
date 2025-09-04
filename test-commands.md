# Auto Cherry-Pick 테스트 명령어 모음

## 1. 테스트 환경 준비

```bash
# 현재 브랜치 확인
git branch

# 테스트 브랜치 생성 및 체크아웃
git checkout -b test-source

# 테스트 파일 생성 및 커밋
echo "console.log('source commit');" > test-source.js
git add test-source.js
git commit -m "test: source commit for cherry-pick"

# 다른 브랜치로 이동
git checkout -b test-target

# 다른 테스트 파일 생성
echo "console.log('target commit');" > test-target.js
git add test-target.js
git commit -m "test: target commit"

# 원격에 푸시
git push origin test-source
git push origin test-target
```

## 2. 기본 cherry-pick 테스트

```bash
# 기본 cherry-pick (수동 충돌 해결)
auto-cherry-pick "test-target" "HEAD~1" --skip-install --skip-build --skip-test

# 자동 충돌 해결
auto-cherry-pick "test-target" "HEAD~1" --conflict-strategy auto --skip-install --skip-build --skip-test

# 충돌 시 중단
auto-cherry-pick "test-target" "HEAD~1" --conflict-strategy abort --skip-install --skip-build --skip-test
```

## 3. 충돌 테스트 환경 생성

```bash
# 충돌을 만들기 위한 설정
git checkout test-source
echo "console.log('conflict line 1');" > conflict-test.js
git add conflict-test.js
git commit -m "test: conflict source"

git checkout test-target
echo "console.log('conflict line 2');" > conflict-test.js
git add conflict-test.js
git commit -m "test: conflict target"

# 원격에 푸시
git push origin test-source
git push origin test-target
```

## 4. 충돌 해결 테스트

```bash
# 충돌 발생하는 cherry-pick
auto-cherry-pick "test-target" "HEAD~1" --conflict-strategy manual --skip-install --skip-build --skip-test

# 자동 충돌 해결 (Codex CLI 없이)
auto-cherry-pick "test-target" "HEAD~1" --conflict-strategy auto --skip-install --skip-build --skip-test

# Codex CLI 사용 (설치된 경우)
auto-cherry-pick "test-target" "HEAD~1" --conflict-strategy auto --use-codex --skip-install --skip-build --skip-test
```

## 5. 빌드/테스트 포함 테스트

```bash
# 의존성 설치 포함
auto-cherry-pick "test-target" "HEAD~1"

# 빌드만 스킵
auto-cherry-pick "test-target" "HEAD~1" --skip-build

# 테스트만 스킵
auto-cherry-pick "test-target" "HEAD~1" --skip-test

# 모든 빌드 단계 스킵
auto-cherry-pick "test-target" "HEAD~1" --skip-install --skip-build --skip-test
```

## 6. 여러 브랜치 동시 테스트

```bash
# 여러 브랜치에 동시 적용
auto-cherry-pick "test-target test-target2" "HEAD~1" --skip-install --skip-build --skip-test

# 커밋 범위 테스트
auto-cherry-pick "test-target" "HEAD~3..HEAD~1" --skip-install --skip-build --skip-test
```

## 7. 디버깅 명령어

```bash
# dry-run으로 미리 확인
auto-cherry-pick "test-target" "HEAD~1" --dry-run

# 상세 로그와 함께 실행
auto-cherry-pick "test-target" "HEAD~1" --verbose --skip-install --skip-build --skip-test

# 현재 상태 확인
git log --oneline -5
git branch -a
git status
```

## 8. 정리 명령어

```bash
# 테스트 브랜치 삭제
git branch -D test-source test-target test-target2
git push origin --delete test-source test-target test-target2

# worktree 정리
rm -rf .multi-pick/worktrees/*
```

## 9. 문제 해결 명령어

```bash
# worktree 상태 확인
git worktree list

# 원격 브랜치 확인
git ls-remote origin

# cherry-pick 상태 확인
git status
git cherry-pick --abort  # 필요시

# 로그 확인
ls -la .multi-pick/logs/
cat .multi-pick/logs/test-target/cherry_pick.log
```
