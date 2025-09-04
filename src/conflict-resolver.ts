import { exec } from "child_process";
import { promisify } from "util";
import chalk from "chalk";

const execAsync = promisify(exec);

export interface ConflictInfo {
  file: string;
  line: number;
  content: string;
}

export class ConflictResolver {
  private worktreePath: string;

  constructor(worktreePath: string) {
    this.worktreePath = worktreePath;
  }

  /**
   * 컨플릭트가 있는 파일들을 찾습니다
   */
  async findConflictFiles(): Promise<string[]> {
    try {
      const { stdout } = await execAsync("git diff --name-only --diff-filter=U", {
        cwd: this.worktreePath,
      });
      
      return stdout
        .split("\n")
        .filter(Boolean)
        .map(file => file.trim());
    } catch (error) {
      console.error("컨플릭트 파일 찾기 실패:", error);
      return [];
    }
  }

  /**
   * 컨플릭트 정보를 분석합니다
   */
  async analyzeConflicts(): Promise<ConflictInfo[]> {
    const conflictFiles = await this.findConflictFiles();
    const conflicts: ConflictInfo[] = [];

    for (const file of conflictFiles) {
      try {
        // 현재 작업 디렉토리의 파일 내용을 직접 읽기
        const { stdout } = await execAsync(`cat "${file}"`, {
          cwd: this.worktreePath,
        });
        
        const lines = stdout.split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].includes("<<<<<<<") || lines[i].includes("=======") || lines[i].includes(">>>>>>>")) {
            conflicts.push({
              file,
              line: i + 1,
              content: lines[i]
            });
          }
        }
      } catch (error) {
        console.error(`파일 ${file} 분석 실패:`, error);
      }
    }

    return conflicts;
  }

  /**
   * Codex CLI를 사용하여 컨플릭트를 자동으로 해결합니다
   */
  async resolveConflictsWithCodex(): Promise<boolean> {
    try {
      console.log(chalk.blue("Codex CLI로 컨플릭트 해결 중..."));

      // Codex CLI가 설치되어 있는지 확인
      try {
        await execAsync("codex --version", { cwd: this.worktreePath });
      } catch (error) {
        console.log(chalk.yellow("Codex CLI가 설치되어 있지 않습니다. 자동 해결을 건너뜁니다."));
        return false;
      }

      const conflictFiles = await this.findConflictFiles();
      
      if (conflictFiles.length === 0) {
        console.log(chalk.green("해결할 컨플릭트가 없습니다."));
        return true;
      }

      // Codex CLI로 모든 컨플릭트 해결
      console.log(chalk.yellow("Codex CLI로 컨플릭트 해결 중..."));
      
      try {
        // Codex CLI로 컨플릭트 해결
        const { stdout, stderr } = await execAsync(
          `codex exec "Resolve all merge conflicts in the following files: ${conflictFiles.join(', ')}. Remove conflict markers and keep both changes where appropriate." --full-auto`,
          { cwd: this.worktreePath }
        );

        if (stderr && !stderr.includes("warning")) {
          console.error(chalk.red("Codex CLI 오류:"), stderr);
          return false;
        }

        console.log(chalk.green("Codex CLI 컨플릭트 해결 완료"));
        console.log(chalk.blue("Codex CLI 출력:"), stdout);
      } catch (error) {
        console.error(chalk.red("Codex CLI 컨플릭트 해결 실패:"), error);
        return false;
      }

      // Codex CLI가 컨플릭트를 해결했으므로 바로 진행

      // git add 실행 (해결된 파일들을 스테이징)
      try {
        console.log(chalk.yellow("git add 실행 중..."));
        const { stdout, stderr } = await execAsync("git add .", {
          cwd: this.worktreePath,
        });

        if (stderr && !stderr.includes("warning")) {
          console.error(chalk.red("git add 실패:"), stderr);
          return false;
        }

        console.log(chalk.green("git add 완료"));
      } catch (error) {
        console.error(chalk.red("git add 실패:"), error);
        return false;
      }

      // cherry-pick 계속 진행
      try {
        console.log(chalk.yellow("cherry-pick 계속 진행 중..."));
        const { stdout, stderr } = await execAsync("git cherry-pick --continue", {
          cwd: this.worktreePath,
        });

        if (stderr && !stderr.includes("warning")) {
          console.error(chalk.red("git cherry-pick --continue 실패:"), stderr);
          return false;
        }

        console.log(chalk.green("cherry-pick 계속 진행 완료"));
      } catch (error) {
        console.error(chalk.red("git cherry-pick --continue 실패:"), error);
        return false;
      }

      console.log(chalk.green("모든 컨플릭트가 성공적으로 해결되었습니다."));
      return true;

    } catch (error) {
      console.error(chalk.red("Codex CLI 컨플릭트 해결 실패:"), error);
      return false;
    }
  }

  /**
   * 컨플릭트가 있는지 확인합니다
   */
  async hasConflicts(): Promise<boolean> {
    const conflictFiles = await this.findConflictFiles();
    return conflictFiles.length > 0;
  }

  /**
   * 컨플릭트 정보를 출력합니다
   */
  async reportConflicts(): Promise<void> {
    const conflicts = await this.analyzeConflicts();
    const conflictFiles = await this.findConflictFiles();

    if (conflictFiles.length === 0) {
      console.log(chalk.green("컨플릭트가 없습니다."));
      return;
    }

    console.log(chalk.red(`\n=== 컨플릭트 감지 ===`));
    console.log(chalk.yellow(`컨플릭트 파일 수: ${conflictFiles.length}`));
    console.log(chalk.yellow(`컨플릭트 파일 목록:`));
    
    for (const file of conflictFiles) {
      console.log(chalk.red(`  - ${file}`));
    }

    console.log(chalk.yellow(`\n컨플릭트 상세 정보:`));
    for (const conflict of conflicts) {
      console.log(chalk.red(`  파일: ${conflict.file}, 라인: ${conflict.line}`));
      console.log(chalk.gray(`    내용: ${conflict.content}`));
    }
  }
}
