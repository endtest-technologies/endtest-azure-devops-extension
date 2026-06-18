import { CombinedResult, Credentials, ExecutionResult, PollResponse } from './models';

const ENDTEST_API_HOST = 'app.endtest.io';
const REQUEST_TIMEOUT_MS = 60_000;

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export class EndtestClient {
  constructor(private readonly fetcher: FetchLike = globalThis.fetch.bind(globalThis)) {}

  resolveCredentials(apiRequest: string, fallback: Credentials): Credentials {
    const url = this.validateApiRequest(apiRequest);
    return {
      appId: (url.searchParams.get('appId') || fallback.appId || '').trim(),
      appCode: (url.searchParams.get('appCode') || fallback.appCode || '').trim(),
    };
  }

  async startExecutions(apiRequest: string, fallback: Credentials): Promise<{ hashes: string[]; credentials: Credentials }> {
    const url = this.validateApiRequest(apiRequest);
    const credentials = this.resolveCredentials(apiRequest, fallback);
    this.validateCredentials(credentials);

    if (!url.searchParams.get('appId')) {
      url.searchParams.set('appId', credentials.appId);
    }
    if (!url.searchParams.get('appCode')) {
      url.searchParams.set('appCode', credentials.appCode);
    }

    const responseBody = cleanResponse(await this.sendGet(url));
    if (!responseBody) {
      throw new Error('Endtest returned an empty execution hash.');
    }
    if (looksLikeHtml(responseBody)) {
      throw new Error('Endtest returned an HTML page instead of execution hashes.');
    }

    const hashes = responseBody
      .split(',')
      .map((hash) => hash.trim())
      .filter(Boolean);

    if (!hashes.length) {
      throw new Error('Endtest did not return any execution hashes.');
    }
    if (hashes.some((hash) => !/^[A-Za-z0-9]+$/.test(hash))) {
      throw new Error('Endtest returned an invalid execution hash.');
    }

    return { hashes, credentials };
  }

  async getResults(credentials: Credentials, hashes: string[], resultsFormat: string): Promise<PollResponse> {
    this.validateCredentials(credentials);
    validateHashes(hashes);
    validateResultsFormat(resultsFormat);

    const url = new URL('https://app.endtest.io/api.php');
    url.searchParams.set('action', 'getResults');
    url.searchParams.set('appId', credentials.appId);
    url.searchParams.set('appCode', credentials.appCode);
    url.searchParams.set('hash', hashes.join(','));
    url.searchParams.set('format', resultsFormat);

    const responseBody = cleanResponse(await this.sendGet(url));
    if (!responseBody) {
      return { complete: false, status: 'Waiting for Endtest results.' };
    }

    if (['Test is still running.', 'Processing video recording.', 'Stopping.'].includes(responseBody)) {
      return { complete: false, status: responseBody };
    }
    if (responseBody === 'Erred.') {
      throw new Error('One or more Endtest executions ended with status: Erred.');
    }
    if (looksLikeHtml(responseBody)) {
      throw new Error('Endtest returned an HTML page instead of test results.');
    }

    const jsonResults = parseResultsResponse(responseBody);
    if (jsonResults.length !== hashes.length) {
      throw new Error(`Endtest returned ${jsonResults.length} result objects for ${hashes.length} execution hashes.`);
    }

    const executions = jsonResults.map((json, index) => parseExecutionResult(json, hashes[index]));
    return { complete: true, result: buildCombinedResult(hashes, executions) };
  }

  private validateApiRequest(apiRequest: string): URL {
    if (!apiRequest || !apiRequest.trim()) {
      throw new Error('The Endtest API request cannot be empty.');
    }

    let url: URL;
    try {
      url = new URL(apiRequest.trim());
    } catch (error) {
      throw new Error('The Endtest API request is not a valid URL.', { cause: error });
    }

    if (url.protocol.toLowerCase() !== 'https:') {
      throw new Error('The Endtest API request must use HTTPS.');
    }
    if (url.hostname.toLowerCase() !== ENDTEST_API_HOST) {
      throw new Error('The Endtest API request must use the app.endtest.io host.');
    }
    if (url.hash) {
      throw new Error('The Endtest API request must not contain a URL fragment.');
    }

    return url;
  }

  private validateCredentials(credentials: Credentials): void {
    if (!credentials.appId) {
      throw new Error('The Endtest App ID cannot be empty.');
    }
    if (!credentials.appCode) {
      throw new Error('The Endtest App Code cannot be empty.');
    }
  }

  private async sendGet(url: URL): Promise<string> {
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: 'GET',
        headers: { Accept: '*/*' },
        redirect: 'follow',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new Error(`Could not connect to Endtest: ${errorMessage(error)}`, { cause: error });
    }

    if (!response.ok) {
      throw new Error(`Endtest returned HTTP ${response.status}.`);
    }
    return response.text();
  }
}

function parseResultsResponse(responseBody: string): Record<string, unknown>[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(responseBody);
  } catch (error) {
    throw new Error('Endtest returned invalid JSON results.', { cause: error });
  }

  if (Array.isArray(parsed)) {
    if (!parsed.every(isRecord)) {
      throw new Error('Endtest returned an invalid JSON result array.');
    }
    return parsed;
  }
  if (isRecord(parsed)) {
    return [parsed];
  }
  throw new Error(`Unexpected response from Endtest: ${responseBody}`);
}

function parseExecutionResult(json: Record<string, unknown>, hash: string): ExecutionResult {
  return {
    testSuiteName: readString(json, 'test_suite_name'),
    configuration: readString(json, 'configuration'),
    testCases: readInt(json, 'test_cases'),
    passed: readInt(json, 'passed'),
    failed: readInt(json, 'failed'),
    errors: readInt(json, 'errors'),
    startTime: readString(json, 'start_time'),
    endTime: readString(json, 'end_time'),
    detailedLogs: json.detailed_logs,
    screenshotsAndVideo: json.screenshots_and_video,
    testCaseManagement: json.test_case_management,
    hash,
    resultsUrl: `https://app.endtest.io/results?hash=${hash}`,
  };
}

function buildCombinedResult(hashes: string[], executions: ExecutionResult[]): CombinedResult {
  const totals = executions.reduce(
    (sum, execution) => ({
      testCases: sum.testCases + execution.testCases,
      passed: sum.passed + execution.passed,
      failed: sum.failed + execution.failed,
      errors: sum.errors + execution.errors,
    }),
    { testCases: 0, passed: 0, failed: 0, errors: 0 },
  );

  const base: CombinedResult = {
    executionCount: executions.length,
    hashes: [...hashes],
    executions,
    resultsUrls: executions.map((execution) => execution.resultsUrl),
    ...totals,
    multipleExecutions: executions.length > 1,
    testSuiteName: executions.length === 1 ? executions[0].testSuiteName : 'Multiple Endtest executions',
    configuration: executions.length === 1 ? executions[0].configuration : 'Multiple configurations',
    hash: executions.length === 1 ? executions[0].hash : hashes.join(','),
    resultsUrl: executions.length === 1 ? executions[0].resultsUrl : '',
  };

  if (executions.length === 1) {
    base.startTime = executions[0].startTime;
    base.endTime = executions[0].endTime;
  }
  return base;
}

function validateHashes(hashes: string[]): void {
  if (!hashes.length || hashes.some((hash) => !/^[A-Za-z0-9]+$/.test(hash))) {
    throw new Error('At least one valid Endtest execution hash is required.');
  }
}

function validateResultsFormat(resultsFormat: string): void {
  if (!['json', 'json-light'].includes(resultsFormat)) {
    throw new Error('resultsFormat must be json or json-light.');
  }
}

function readString(json: Record<string, unknown>, key: string): string {
  const value = json[key];
  return value == null ? '' : String(value);
}

function readInt(json: Record<string, unknown>, key: string): number {
  const parsed = Number.parseInt(readString(json, key).trim(), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function cleanResponse(responseBody: string | null | undefined): string {
  let value = (responseBody || '').trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function looksLikeHtml(value: string): boolean {
  const lowercase = value.toLowerCase();
  return lowercase.includes('<html') || lowercase.includes('<!doctype');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
