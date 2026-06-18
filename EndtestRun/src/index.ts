import * as os from 'node:os';
import * as tl from 'azure-pipelines-task-lib/task';
import { EndtestClient } from './client';
import { CombinedResult, Credentials } from './models';
import { writeJUnit, writeSummary } from './reporting';

async function run(): Promise<void> {
  try {
    const apiRequest = requiredInput('apiRequest');
    const timeoutMinutes = integerInput('timeoutMinutes', 1, 1440);
    const pollIntervalSeconds = integerInput('pollIntervalSeconds', 5, 300);
    const resultsFormat = requiredInput('resultsFormat');
    const failPipeline = tl.getBoolInput('failPipeline', false);
    const publishSummary = tl.getBoolInput('publishSummary', false);
    const publishTestResults = tl.getBoolInput('publishTestResults', false);
    const testRunTitle = tl.getInput('testRunTitle', false) || 'Endtest automated tests';
    const fallbackCredentials = readServiceConnection();

    const client = new EndtestClient();
    const resolved = client.resolveCredentials(apiRequest, fallbackCredentials);
    if (resolved.appCode) {
      tl.setSecret(resolved.appCode);
    }

    console.log('[Endtest] Starting Endtest execution...');
    const started = await client.startExecutions(apiRequest, fallbackCredentials);
    tl.setSecret(started.credentials.appCode);

    console.log(`[Endtest] Started ${started.hashes.length} execution${started.hashes.length === 1 ? '.' : 's.'}`);
    started.hashes.forEach((hash, index) => {
      console.log(`[Endtest] Execution ${index + 1}/${started.hashes.length} hash: ${hash}`);
      console.log(`[Endtest] Results: https://app.endtest.io/results?hash=${hash}`);
    });

    const deadline = Date.now() + timeoutMinutes * 60_000;
    let lastStatus = '';
    let result: CombinedResult | undefined;

    while (Date.now() < deadline) {
      const response = await client.getResults(started.credentials, started.hashes, resultsFormat);
      if (response.complete) {
        result = response.result;
        break;
      }

      if (response.status !== lastStatus) {
        console.log(`[Endtest] ${response.status}`);
        lastStatus = response.status;
      }

      const elapsed = timeoutMinutes * 60_000 - Math.max(0, deadline - Date.now());
      const percent = Math.min(99, Math.floor((elapsed / (timeoutMinutes * 60_000)) * 100));
      tl.setProgress(percent, response.status);
      await delay(Math.min(pollIntervalSeconds * 1000, Math.max(0, deadline - Date.now())));
    }

    if (!result) {
      throw new Error(`Timed out waiting for Endtest after ${timeoutMinutes} minutes.`);
    }

    printResults(result);
    setOutputs(result);
    const tempDirectory = tl.getVariable('Agent.TempDirectory') || os.tmpdir();

    if (publishSummary) {
      tl.uploadSummary(writeSummary(result, tempDirectory));
    }
    if (publishTestResults) {
      const junitPath = writeJUnit(result, tempDirectory);
      new tl.TestPublisher('JUnit').publish(junitPath, 'false', '', '', testRunTitle, 'true', 'Endtest');
    }

    const hasFailures = result.failed > 0 || result.errors > 0;
    tl.setVariable('status', hasFailures ? 'failed' : 'passed', false, true);
    tl.setProgress(100, 'Endtest execution completed.');

    if (hasFailures && failPipeline) {
      tl.setResult(
        tl.TaskResult.Failed,
        `Endtest reported ${result.failed} failed assertions and ${result.errors} errors across ${result.executionCount} execution(s).`,
      );
    } else if (hasFailures) {
      tl.setResult(
        tl.TaskResult.SucceededWithIssues,
        `Endtest completed with ${result.failed} failures and ${result.errors} errors.`,
      );
    } else {
      tl.setResult(tl.TaskResult.Succeeded, 'Endtest tests passed.');
    }
  } catch (error) {
    tl.setResult(tl.TaskResult.Failed, errorMessage(error));
  }
}

function readServiceConnection(): Credentials {
  const endpointId = (tl.getInput('endtestService', false) || '').trim();
  if (!endpointId) {
    return { appId: '', appCode: '' };
  }

  const authorization = tl.getEndpointAuthorization(endpointId, false);
  const appId = authorization?.parameters?.username || '';
  const appCode = authorization?.parameters?.password || '';
  if (appCode) {
    tl.setSecret(appCode);
  }
  return { appId: appId.trim(), appCode: appCode.trim() };
}

function requiredInput(name: string): string {
  const value = tl.getInput(name, true);
  if (!value) {
    throw new Error(`Input required: ${name}`);
  }
  return value.trim();
}

function integerInput(name: string, minimum: number, maximum: number): number {
  const value = Number.parseInt(requiredInput(name), 10);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be between ${minimum} and ${maximum}.`);
  }
  return value;
}

function setOutputs(result: CombinedResult): void {
  tl.setVariable('executionCount', String(result.executionCount), false, true);
  tl.setVariable('hashes', result.hashes.join(','), false, true);
  tl.setVariable('resultUrls', result.resultsUrls.join(','), false, true);
  tl.setVariable('testCases', String(result.testCases), false, true);
  tl.setVariable('passed', String(result.passed), false, true);
  tl.setVariable('failed', String(result.failed), false, true);
  tl.setVariable('errors', String(result.errors), false, true);
}

function printResults(result: CombinedResult): void {
  console.log(`[Endtest] ${result.executionCount} execution${result.executionCount === 1 ? ' completed.' : 's completed.'}`);
  result.executions.forEach((execution, index) => {
    console.log(`[Endtest] Execution ${index + 1}/${result.executions.length}`);
    console.log(`[Endtest] Test Suite: ${execution.testSuiteName}`);
    console.log(`[Endtest] Configuration: ${execution.configuration}`);
    console.log(`[Endtest] Test Cases: ${execution.testCases}`);
    console.log(`[Endtest] Passed: ${execution.passed}`);
    console.log(`[Endtest] Failed: ${execution.failed}`);
    console.log(`[Endtest] Errors: ${execution.errors}`);
    console.log(`[Endtest] Start Time: ${execution.startTime}`);
    console.log(`[Endtest] End Time: ${execution.endTime}`);
    console.log(`[Endtest] Results: ${execution.resultsUrl}`);
  });

  if (result.executionCount > 1) {
    console.log('[Endtest] Aggregate results');
    console.log(`[Endtest] Test Cases: ${result.testCases}`);
    console.log(`[Endtest] Passed: ${result.passed}`);
    console.log(`[Endtest] Failed: ${result.failed}`);
    console.log(`[Endtest] Errors: ${result.errors}`);
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

void run();
