import { promises as fs } from 'fs';
import path from 'path';
import { PackageManager, Scripts } from './types';

export class PackageManagerDetector {
  async detectPackageManager(worktreePath: string): Promise<PackageManager> {
    const pnpmLock = path.join(worktreePath, 'pnpm-lock.yaml');
    const yarnLock = path.join(worktreePath, 'yarn.lock');
    const npmLock = path.join(worktreePath, 'package-lock.json');
    
    try {
      if (await this.fileExists(pnpmLock)) {
        return {
          type: 'pnpm',
          installCmd: ['pnpm', 'install', '--frozen-lockfile'],
          buildCmd: ['pnpm', 'run', 'build'],
          testCmd: ['pnpm', 'run', 'test']
        };
      } else if (await this.fileExists(yarnLock)) {
        return {
          type: 'yarn',
          installCmd: ['yarn', 'install', '--frozen-lockfile'],
          buildCmd: ['yarn', 'build'],
          testCmd: ['yarn', 'test']
        };
      } else if (await this.fileExists(npmLock)) {
        return {
          type: 'npm',
          installCmd: ['npm', 'ci'],
          buildCmd: ['npm', 'run', 'build'],
          testCmd: ['npm', 'run', 'test']
        };
      }
    } catch (error) {
      console.warn(`패키지 매니저 감지 중 오류: ${error}`);
    }
    
    return {
      type: null,
      installCmd: [],
      buildCmd: [],
      testCmd: []
    };
  }

  async detectScripts(worktreePath: string): Promise<Scripts> {
    const packageJsonPath = path.join(worktreePath, 'package.json');
    const turboJsonPath = path.join(worktreePath, 'turbo.json');
    
    const scripts: Scripts = { build: false, test: false };
    
    // turbo 감지
    if (await this.fileExists(turboJsonPath)) {
      scripts.build = true;
      scripts.test = true;
      return scripts;
    }
    
    // package.json 스크립트 감지
    try {
      if (await this.fileExists(packageJsonPath)) {
        const packageJsonContent = await fs.readFile(packageJsonPath, 'utf-8');
        const packageJson = JSON.parse(packageJsonContent);
        const scriptsSection = packageJson.scripts || {};
        
        scripts.build = 'build' in scriptsSection;
        scripts.test = 'test' in scriptsSection;
      }
    } catch (error) {
      console.warn(`package.json 파싱 중 오류: ${error}`);
    }
    
    return scripts;
  }

  private async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }
}

export class PackageManagerRunner {
  constructor(private gitUtils: any) {}

  async installDependencies(worktreePath: string, packageManager: PackageManager): Promise<boolean> {
    if (!packageManager.type) {
      console.log('패키지 매니저를 찾을 수 없어 설치를 스킵합니다');
      return true;
    }

    try {
      console.log(`의존성 설치 중 (${packageManager.type})...`);
      const result = await this.gitUtils.runCommand(packageManager.installCmd, worktreePath);
      
      if (!result.success) {
        console.error(`의존성 설치 실패: ${result.stderr}`);
        return false;
      }
      
      console.log('의존성 설치 완료');
      return true;
    } catch (error) {
      console.error(`의존성 설치 중 오류: ${error}`);
      return false;
    }
  }

  async runBuild(worktreePath: string, packageManager: PackageManager, scripts: Scripts): Promise<boolean> {
    if (!scripts.build) {
      return true; // 빌드 스크립트가 없으면 스킵
    }

    try {
      console.log('빌드 실행 중...');
      
      let cmd: string[];
      if (await this.hasTurbo(worktreePath)) {
        cmd = ['npx', 'turbo', 'run', 'build'];
      } else if (packageManager.type) {
        cmd = packageManager.buildCmd;
      } else {
        cmd = ['npm', 'run', 'build'];
      }
      
      const result = await this.gitUtils.runCommand(cmd, worktreePath);
      
      if (!result.success) {
        console.error(`빌드 실패: ${result.stderr}`);
        return false;
      }
      
      console.log('빌드 성공');
      return true;
    } catch (error) {
      console.error(`빌드 실행 중 오류: ${error}`);
      return false;
    }
  }

  async runTest(worktreePath: string, packageManager: PackageManager, scripts: Scripts): Promise<boolean> {
    if (!scripts.test) {
      return true; // 테스트 스크립트가 없으면 스킵
    }

    try {
      console.log('테스트 실행 중...');
      
      let cmd: string[];
      if (await this.hasTurbo(worktreePath)) {
        cmd = ['npx', 'turbo', 'run', 'test'];
      } else if (packageManager.type) {
        cmd = packageManager.testCmd;
      } else {
        cmd = ['npm', 'run', 'test'];
      }
      
      const result = await this.gitUtils.runCommand(cmd, worktreePath);
      
      if (!result.success) {
        console.error(`테스트 실패: ${result.stderr}`);
        return false;
      }
      
      console.log('테스트 성공');
      return true;
    } catch (error) {
      console.error(`테스트 실행 중 오류: ${error}`);
      return false;
    }
  }

  private async hasTurbo(worktreePath: string): Promise<boolean> {
    try {
      const { promises: fs } = await import('fs');
      const path = await import('path');
      const turboJsonPath = path.join(worktreePath, 'turbo.json');
      await fs.access(turboJsonPath);
      return true;
    } catch {
      return false;
    }
  }
}
