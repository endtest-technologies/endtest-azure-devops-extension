export interface ExecutionResult {
  testSuiteName: string;
  configuration: string;
  testCases: number;
  passed: number;
  failed: number;
  errors: number;
  startTime: string;
  endTime: string;
  detailedLogs?: unknown;
  screenshotsAndVideo?: unknown;
  testCaseManagement?: unknown;
  hash: string;
  resultsUrl: string;
}

export interface CombinedResult {
  executionCount: number;
  hashes: string[];
  executions: ExecutionResult[];
  resultsUrls: string[];
  testCases: number;
  passed: number;
  failed: number;
  errors: number;
  multipleExecutions: boolean;
  testSuiteName: string;
  configuration: string;
  hash: string;
  resultsUrl: string;
  startTime?: string;
  endTime?: string;
}

export type PollResponse =
  | { complete: false; status: string }
  | { complete: true; result: CombinedResult };

export interface Credentials {
  appId: string;
  appCode: string;
}
