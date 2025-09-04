#!/usr/bin/env node
import { Command } from "commander";
import chalk from "chalk";
import ora from "ora";
import { AutoCherryPick } from "./auto-cherry-pick";

const program = new Command();

program
  .name("auto-cherry-pick")
  .description("여러 브랜치에 자동으로 cherry-pick을 수행합니다")
  .version("1.0.0")
  .argument("<branches>", "대상 브랜치 목록 (쉼표로 구분)")
  .argument("<commits>", "cherry-pick할 커밋 (쉼표로 구분)")
  .option("-d, --dry-run", "실제 실행 없이 계획만 표시")
  .option("--conflict-detect", "컨플릭트가 발생한 브랜치만 감지하고 보고")
  .option("--auto-resolve", "Codex CLI로 컨플릭트를 자동으로 해결")
  .action(async (branches: string, commits: string, options: any) => {
    const branchList = branches.split(",").map((b) => b.trim());

    if (options.dryRun) {
      console.log(chalk.blue("=== Dry Run ==="));
      console.log(`대상 브랜치: ${branchList.join(", ")}`);
      console.log(`커밋: ${commits}`);
      console.log("실제 실행은 하지 않습니다.");
      return;
    }

    const spinner = ora("Auto Cherry-Pick 실행 중...").start();

    try {
      const autoCherryPick = new AutoCherryPick(branchList, commits, process.cwd(), {
        conflictDetect: options.conflictDetect,
        autoResolve: options.autoResolve
      });
      const result = await autoCherryPick.run();

      spinner.succeed("Auto Cherry-Pick 완료");

      console.log("\n=== 결과 ===");
      console.log(JSON.stringify(result, null, 2));

      const successCount = result.branches.filter(
        (b) => b.status === "success"
      ).length;
      const conflictCount = result.branches.filter(
        (b) => b.status === "conflict"
      ).length;
      const totalCount = result.branches.length;

      if (successCount === totalCount) {
        console.log(
          chalk.green(`\n✅ 모든 브랜치에서 성공적으로 완료되었습니다`)
        );
      } else if (conflictCount > 0) {
        console.log(
          chalk.yellow(
            `\n⚠️  ${successCount}/${totalCount} 브랜치에서 성공했습니다`
          )
        );
        console.log(
          chalk.red(
            `🔴 ${conflictCount}개 브랜치에서 컨플릭트가 발생했습니다`
          )
        );
      } else {
        console.log(
          chalk.yellow(
            `\n⚠️  ${successCount}/${totalCount} 브랜치에서 성공했습니다`
          )
        );
      }
    } catch (error) {
      spinner.fail("Auto Cherry-Pick 실패");
      console.error(chalk.red("오류:"), error);
      process.exit(1);
    }
  });

program.parse();
