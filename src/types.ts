export enum StepStatus {
  OK = "ok",
  FAILED = "failed",
  SKIPPED = "skipped",
  CONFLICTS = "conflicts",
  CONFLICT = "conflict",
  N_A = "n/a",
}

export interface BranchResult {
  name: string;
  status: "success" | "failed" | "conflict";
  steps: {
    fetch: boolean;
    cherryPick: StepStatus;
    push: StepStatus;
  };
  notes: string;
}

export interface OutputResult {
  commits: string[];
  branches: BranchResult[];
}

// 단순화: 모든 옵션 제거

export interface PackageManager {
  type: "pnpm" | "yarn" | "npm" | null;
  installCmd: string[];
  buildCmd: string[];
  testCmd: string[];
}

export interface Scripts {
  build: boolean;
  test: boolean;
}
