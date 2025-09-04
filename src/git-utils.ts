import { execSync, spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";

export class GitUtils {
  constructor(private cwd: string) {}

  async runCommand(
    cmd: string[],
    cwd?: string
  ): Promise<{ success: boolean; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      const child = spawn(cmd[0], cmd.slice(1), {
        cwd: cwd || this.cwd,
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";

      child.stdout?.on("data", (data) => {
        stdout += data.toString();
      });

      child.stderr?.on("data", (data) => {
        stderr += data.toString();
      });

      child.on("close", (code) => {
        resolve({
          success: code === 0,
          stdout: stdout.trim(),
          stderr: stderr.trim(),
        });
      });

      child.on("error", (error) => {
        resolve({
          success: false,
          stdout: "",
          stderr: error.message,
        });
      });
    });
  }

  async fetchAll(): Promise<boolean> {
    const result = await this.runCommand(["git", "fetch", "--all", "--prune"]);
    return result.success;
  }

  async normalizeCommits(commitsInput: string): Promise<string[]> {
    try {
      if (commitsInput.includes("..")) {
        // 범위 형식 (A..B)
        const result = await this.runCommand([
          "git",
          "rev-list",
          "--reverse",
          commitsInput,
        ]);
        if (!result.success) {
          throw new Error(`커밋 범위 파싱 실패: ${result.stderr}`);
        }
        return result.stdout.split("\n").filter(Boolean);
      } else {
        // 개별 SHA들 (쉼표 또는 공백으로 구분)
        const commits = commitsInput.split(/[,\s]+/).filter(Boolean);
        const validCommits: string[] = [];

        for (const commit of commits) {
          const result = await this.runCommand([
            "git",
            "cat-file",
            "-e",
            commit,
          ]);
          if (result.success) {
            validCommits.push(commit);
          } else {
            console.error(`유효하지 않은 커밋 SHA: ${commit}`);
          }
        }

        if (validCommits.length === 0) {
          throw new Error("유효한 커밋이 없습니다");
        }

        // 중복 제거
        return [...new Set(validCommits)];
      }
    } catch (error) {
      throw new Error(`커밋 정규화 실패: ${error}`);
    }
  }

  async createWorktree(
    branchName: string,
    worktreePath: string
  ): Promise<boolean> {
    try {
      // 기존 worktree가 있으면 제거
      await this.removeWorktree(worktreePath);

      // 기존 cherry-pick 상태 정리
      await this.cleanupCherryPickState(worktreePath);

      // worktree 생성 시도
      let result = await this.runCommand([
        "git",
        "worktree",
        "add",
        worktreePath,
        `origin/${branchName}`,
      ]);

      if (!result.success) {
        // 원격 브랜치가 없으면 로컬에서 생성
        result = await this.runCommand([
          "git",
          "worktree",
          "add",
          "-b",
          branchName,
          worktreePath,
        ]);
      }

      if (result.success) {
        // worktree에서 해당 브랜치로 체크아웃
        const checkoutResult = await this.runCommand(
          ["git", "checkout", branchName],
          worktreePath
        );
        if (!checkoutResult.success) {
          console.warn(`브랜치 체크아웃 실패: ${checkoutResult.stderr}`);
        }
      } else {
        // worktree 생성 실패 시 메인 저장소에서 직접 작업
        console.log(`  - worktree 생성 실패, 메인 저장소에서 직접 작업`);
        return true; // 메인 저장소에서 작업하도록 허용
      }

      return result.success;
    } catch (error) {
      console.error(`Worktree 생성 실패: ${error}`);
      return true; // 메인 저장소에서 작업하도록 허용
    }
  }

  async removeWorktree(worktreePath: string): Promise<void> {
    try {
      await fs.access(worktreePath);
      await this.runCommand([
        "git",
        "worktree",
        "remove",
        worktreePath,
        "--force",
      ]);
    } catch {
      // worktree가 없으면 무시
    }
  }

  async cleanupCherryPickState(worktreePath: string): Promise<void> {
    try {
      // 메인 저장소에서 cherry-pick 상태 정리
      await this.runCommand(["git", "cherry-pick", "--abort"]);
    } catch {
      // cherry-pick이 진행 중이 아니면 무시
    }

    try {
      // worktree가 있으면 해당 worktree에서도 정리
      await fs.access(worktreePath);
      await this.runCommand(["git", "cherry-pick", "--abort"], worktreePath);
    } catch {
      // worktree가 없거나 cherry-pick이 진행 중이 아니면 무시
    }
  }

  async pullBranch(worktreePath: string, branchName: string): Promise<boolean> {
    const result = await this.runCommand(
      ["git", "pull", "--ff-only", "origin", branchName],
      worktreePath
    );
    return result.success;
  }

  async cherryPick(
    worktreePath: string,
    commits: string[]
  ): Promise<{
    success: boolean;
    hasConflicts: boolean;
    stderr: string;
    actuallyPicked: boolean;
  }> {
    // cherry-pick 전 현재 HEAD 저장
    const beforeResult = await this.runCommand(
      ["git", "rev-parse", "HEAD"],
      worktreePath
    );
    const beforeSHA = beforeResult.success ? beforeResult.stdout.trim() : "";

    const result = await this.runCommand(
      ["git", "cherry-pick", "-x", ...commits],
      worktreePath
    );
    const hasConflicts = result.stderr.toLowerCase().includes("conflict");

    // 빈 커밋인 경우 처리
    if (result.stderr.includes("The previous cherry-pick is now empty")) {
      console.log(`  - 빈 커밋 감지, skip 처리`);
      await this.runCommand(["git", "cherry-pick", "--skip"], worktreePath);
    }

    // cherry-pick 후 현재 HEAD 확인
    const afterResult = await this.runCommand(
      ["git", "rev-parse", "HEAD"],
      worktreePath
    );
    const afterSHA = afterResult.success ? afterResult.stdout.trim() : "";

    // 실제로 커밋이 변경되었는지 확인
    const actuallyPicked = beforeSHA !== afterSHA;

    console.log(`  - cherry-pick 전 SHA: ${beforeSHA}`);
    console.log(`  - cherry-pick 후 SHA: ${afterSHA}`);
    console.log(`  - 실제 변경됨: ${actuallyPicked}`);
    console.log(`  - cherry-pick 출력: ${result.stdout}`);
    if (result.stderr) {
      console.log(`  - cherry-pick 오류: ${result.stderr}`);
    }

    return {
      success: result.success,
      hasConflicts,
      stderr: result.stderr,
      actuallyPicked,
    };
  }

  async abortCherryPick(worktreePath: string): Promise<void> {
    await this.runCommand(["git", "cherry-pick", "--abort"], worktreePath);
  }

  async getConflictFiles(worktreePath: string): Promise<string[]> {
    const result = await this.runCommand(
      ["git", "status", "--porcelain"],
      worktreePath
    );
    if (!result.success) return [];

    return result.stdout
      .split("\n")
      .filter(
        (line) =>
          line.startsWith("UU ") ||
          line.startsWith("AA ") ||
          line.startsWith("DD ")
      )
      .map((line) => line.substring(3));
  }

  async addAll(worktreePath: string): Promise<boolean> {
    const result = await this.runCommand(["git", "add", "-A"], worktreePath);
    return result.success;
  }

  async commit(worktreePath: string, message: string): Promise<boolean> {
    const result = await this.runCommand(
      ["git", "commit", "-m", message],
      worktreePath
    );
    return result.success;
  }

  async push(worktreePath: string, branchName: string): Promise<boolean> {
    // 먼저 upstream 설정으로 푸시 시도
    console.log(
      `  - upstream 설정으로 푸시 시도: git push --set-upstream origin ${branchName}`
    );
    const upstreamResult = await this.runCommand(
      ["git", "push", "--set-upstream", "origin", branchName],
      worktreePath
    );

    if (upstreamResult.success) {
      console.log(`  - upstream 설정 및 푸시 성공`);
      console.log(`  - 푸시 출력: ${upstreamResult.stdout}`);
      // 푸시 후 원격 상태 확인
      await this.verifyRemotePush(worktreePath, branchName);
      return true;
    }

    // upstream 설정이 실패하면 일반 푸시 시도
    console.log(`  - upstream 설정 실패, 일반 푸시 시도 중...`);
    console.log(`  - upstream 오류: ${upstreamResult.stderr}`);
    const result = await this.runCommand(
      ["git", "push", "origin", branchName],
      worktreePath
    );

    if (result.success) {
      console.log(`  - 일반 푸시 성공`);
      console.log(`  - 푸시 출력: ${result.stdout}`);
      // 푸시 후 원격 상태 확인
      await this.verifyRemotePush(worktreePath, branchName);
      return true;
    }

    console.error(`푸시 실패: ${result.stderr}`);
    return false;
  }

  async hasChanges(worktreePath: string): Promise<boolean> {
    const result = await this.runCommand(
      ["git", "status", "--porcelain"],
      worktreePath
    );
    if (!result.success) return false;

    // 변경사항이 있으면 true, 없으면 false
    return result.stdout.trim().length > 0;
  }

  private async verifyRemotePush(
    worktreePath: string,
    branchName: string
  ): Promise<void> {
    try {
      // 원격 저장소 URL 확인
      const remoteResult = await this.runCommand(
        ["git", "remote", "get-url", "origin"],
        worktreePath
      );
      console.log(`  - 원격 저장소: ${remoteResult.stdout.trim()}`);

      // 원격 브랜치 정보 가져오기
      const result = await this.runCommand(
        ["git", "ls-remote", "origin", branchName],
        worktreePath
      );

      if (result.success && result.stdout.trim()) {
        console.log(`  - 원격 브랜치 확인됨: origin/${branchName}`);
        console.log(
          `  - 원격 브랜치 SHA: ${result.stdout.trim().split("\t")[0]}`
        );

        // 로컬 브랜치와 비교
        const localResult = await this.runCommand(
          ["git", "rev-parse", "HEAD"],
          worktreePath
        );
        if (localResult.success) {
          console.log(`  - 로컬 브랜치 SHA: ${localResult.stdout.trim()}`);
        }
      } else {
        console.warn(`  - 원격 브랜치 확인 실패: origin/${branchName}`);
        console.warn(`  - ls-remote 결과: ${result.stdout}`);
        console.warn(`  - ls-remote 오류: ${result.stderr}`);
      }
    } catch (error) {
      console.warn(`  - 원격 브랜치 확인 중 오류: ${error}`);
    }
  }
}
