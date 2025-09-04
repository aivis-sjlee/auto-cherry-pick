import { promises as fs } from "fs";
import path from "path";
import { GitUtils } from "./git-utils";
import { BranchResult, OutputResult, StepStatus } from "./types";
import { ConflictResolver } from "./conflict-resolver";

export interface AutoCherryPickOptions {
  conflictDetect?: boolean;
  autoResolve?: boolean;
}

export class AutoCherryPick {
  private gitUtils: GitUtils;
  private logDir: string;
  private worktreeDir: string;
  private results: BranchResult[] = [];

  constructor(
    private targetBranches: string[],
    private commitsInput: string,
    private repoPath: string = process.cwd(),
    private options: AutoCherryPickOptions = {}
  ) {
    this.gitUtils = new GitUtils(repoPath);
    this.logDir = path.join(repoPath, ".multi-pick", "logs");
    this.worktreeDir = path.join(repoPath, ".multi-pick", "worktrees");
  }

  async run(): Promise<OutputResult> {
    console.log("Auto Cherry-Pick 시작");

    // 로그 디렉토리 생성
    await fs.mkdir(this.logDir, { recursive: true });
    await fs.mkdir(this.worktreeDir, { recursive: true });

    // 원격 저장소에서 최신 정보 가져오기
    console.log("원격 저장소에서 최신 정보를 가져오는 중...");
    await this.gitUtils.fetchAll();

    // 커밋 목록 정규화
    console.log("커밋 목록을 정규화하는 중...");
    const commits = await this.gitUtils.normalizeCommits(this.commitsInput);
    console.log(`정규화된 커밋: ${commits.join(", ")}`);

    // 각 브랜치에 대해 병렬 처리
    const promises = this.targetBranches.map((branch) =>
      this.processBranch(branch, commits)
    );

    await Promise.all(promises);

    console.log("Auto Cherry-Pick 완료");
    return {
      commits,
      branches: this.results,
    };
  }

  private async processBranch(
    branchName: string,
    commits: string[]
  ): Promise<void> {
    console.log(`\n브랜치 처리 시작: ${branchName}`);
    const worktreePath = path.join(this.worktreeDir, branchName);

    const result: BranchResult = {
      name: branchName,
      status: "success",
      steps: {
        fetch: true,
        cherryPick: StepStatus.OK,
        push: StepStatus.OK,
      },
      notes: "",
    };

    try {
      // 1. worktree 생성
      console.log("  - worktree 생성 중...");
      const worktreeCreated = await this.gitUtils.createWorktree(
        branchName,
        worktreePath
      );

      // worktree 생성 실패 시 메인 저장소에서 작업
      const actualWorkPath = worktreeCreated ? worktreePath : this.repoPath;

      // 2. 브랜치 업데이트
      console.log("  - 브랜치 업데이트 중...");
      // 브랜치 업데이트는 생략 (단순화)

      // 3. cherry-pick 실행
      console.log("  - cherry-pick 실행 중...");
      const cherryPickResult = await this.gitUtils.cherryPick(
        actualWorkPath,
        commits
      );

      if (!cherryPickResult.success) {
        // 컨플릭트 처리 로직
        const conflictResolver = new ConflictResolver(actualWorkPath);
        const hasConflicts = await conflictResolver.hasConflicts();

        if (hasConflicts) {
          if (this.options.conflictDetect) {
            // 컨플릭트 감지 모드: 컨플릭트 정보만 보고
            console.log(`  - 컨플릭트 감지됨 (${branchName})`);
            await conflictResolver.reportConflicts();
            result.status = "conflict";
            result.steps.cherryPick = StepStatus.CONFLICT;
            result.notes = "컨플릭트 감지됨";
            this.results.push(result);
            return;
          } else if (this.options.autoResolve) {
            // 자동 해결 모드: Codex CLI로 컨플릭트 해결
            console.log(`  - 컨플릭트 자동 해결 시도 중 (${branchName})`);
            const resolveSuccess = await conflictResolver.resolveConflictsWithCodex();
            
            if (resolveSuccess) {
              // 컨플릭트 해결 성공, 커밋 계속 진행
              console.log(`  - 컨플릭트 해결 완료, 커밋 진행 중...`);
              await this.gitUtils.addAll(actualWorkPath);
              await this.gitUtils.commit(
                actualWorkPath,
                `cherry-pick: ${commits.join(", ")} (conflict resolved)`
              );
              
              // 푸시 진행
              console.log("  - 원격 브랜치로 직접 푸시 중...");
              const directPushResult = await this.gitUtils.runCommand(
                ["git", "push", "origin", `HEAD:${branchName}`],
                actualWorkPath
              );

              if (directPushResult.success) {
                console.log("  - 직접 푸시 성공");
                result.status = "success";
                result.steps.cherryPick = StepStatus.OK;
                result.steps.push = StepStatus.OK;
                result.notes = "컨플릭트 자동 해결 후 성공";
              } else {
                result.status = "failed";
                result.steps.cherryPick = StepStatus.OK;
                result.steps.push = StepStatus.FAILED;
                result.notes = "컨플릭트 해결됨, 푸시 실패";
              }
            } else {
              // 컨플릭트 해결 실패
              result.status = "failed";
              result.steps.cherryPick = StepStatus.FAILED;
              result.notes = "컨플릭트 자동 해결 실패";
            }
            this.results.push(result);
            return;
          }
        }

        // 기본 실패 처리
        result.status = "failed";
        result.steps.cherryPick = StepStatus.FAILED;
        result.notes = `cherry-pick 실패: ${cherryPickResult.stderr}`;
        this.results.push(result);
        return;
      }

      // 4. 변경사항이 있으면 커밋하고 푸시
      if (cherryPickResult.actuallyPicked) {
        console.log("  - 변경사항 커밋 중...");
        await this.gitUtils.addAll(actualWorkPath);
        await this.gitUtils.commit(
          actualWorkPath,
          `cherry-pick: ${commits.join(", ")}`
        );

        // detached HEAD에서 직접 원격 브랜치로 push
        console.log("  - 원격 브랜치로 직접 푸시 중...");
        const directPushResult = await this.gitUtils.runCommand(
          ["git", "push", "origin", `HEAD:${branchName}`],
          actualWorkPath
        );

        let pushSuccess = false;

        if (directPushResult.success) {
          console.log("  - 직접 푸시 성공");
          pushSuccess = true;
        } else {
          console.error("  - 직접 푸시 실패");
          result.status = "failed";
          result.steps.push = StepStatus.FAILED;
          result.notes = "직접 푸시 실패";
          this.results.push(result);
          return;
        }

        if (!pushSuccess) {
          result.status = "failed";
          result.steps.push = StepStatus.FAILED;
          result.notes = "푸시 실패";
        }
      } else {
        console.log("  - cherry-pick이 실제로 되지 않았으므로 푸시 스킵");
        result.steps.push = StepStatus.SKIPPED;
        result.notes = "이미 존재하는 커밋으로 스킵됨";
      }

      console.log(`브랜치 ${branchName} 처리 완료: ${result.status}`);
    } catch (error) {
      console.error(`브랜치 ${branchName} 처리 중 오류:`, error);
      result.status = "failed";
      result.notes = `오류: ${error}`;
    } finally {
      this.results.push(result);
    }
  }
}
