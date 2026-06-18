import * as fs from 'node:fs';
import * as path from 'node:path';
import { CombinedResult, ExecutionResult } from './models';

export function writeSummary(result: CombinedResult, directory: string): string {
  fs.mkdirSync(directory, { recursive: true });
  const summaryPath = path.join(directory, 'endtest-summary.md');
  const status = result.failed > 0 || result.errors > 0 ? 'Failed' : 'Passed';

  const lines = [
    '# Endtest Test Results',
    '',
    `**Status:** ${status}`,
    '',
    '| Metric | Value |',
    '|---|---:|',
    `| Executions | ${result.executionCount} |`,
    `| Test cases | ${result.testCases} |`,
    `| Passed | ${result.passed} |`,
    `| Failed | ${result.failed} |`,
    `| Errors | ${result.errors} |`,
    '',
    '## Executions',
    '',
  ];

  result.executions.forEach((execution, index) => {
    lines.push(
      `### ${index + 1}. ${markdownText(execution.testSuiteName || 'Endtest execution')}`,
      '',
      `- Configuration: ${markdownText(execution.configuration || 'Not provided')}`,
      `- Test cases: ${execution.testCases}`,
      `- Passed: ${execution.passed}`,
      `- Failed: ${execution.failed}`,
      `- Errors: ${execution.errors}`,
      `- [View results in Endtest](${execution.resultsUrl})`,
      '',
    );
  });

  fs.writeFileSync(summaryPath, `${lines.join('\n')}\n`, 'utf8');
  return summaryPath;
}

export function writeJUnit(result: CombinedResult, directory: string): string {
  fs.mkdirSync(directory, { recursive: true });
  const junitPath = path.join(directory, 'endtest-results.xml');
  const tests = result.executions.length;
  const failures = result.executions.filter((execution) => execution.failed > 0).length;
  const errors = result.executions.filter((execution) => execution.errors > 0).length;

  const cases = result.executions.map(junitCase).join('\n');
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuite name="Endtest" tests="${tests}" failures="${failures}" errors="${errors}">`,
    cases,
    '</testsuite>',
    '',
  ].join('\n');

  fs.writeFileSync(junitPath, xml, 'utf8');
  return junitPath;
}

function junitCase(execution: ExecutionResult): string {
  const name = xmlText(execution.testSuiteName || execution.hash);
  const className = xmlText(execution.configuration || 'Endtest');
  const details = `Test cases: ${execution.testCases}; Passed: ${execution.passed}; Failed: ${execution.failed}; Errors: ${execution.errors}; Results: ${execution.resultsUrl}`;
  const lines = [`  <testcase classname="${className}" name="${name}">`];

  if (execution.errors > 0) {
    lines.push(`    <error message="Endtest reported ${execution.errors} error(s)">${xmlText(details)}</error>`);
  } else if (execution.failed > 0) {
    lines.push(`    <failure message="Endtest reported ${execution.failed} failure(s)">${xmlText(details)}</failure>`);
  }
  lines.push(`    <system-out>${xmlText(details)}</system-out>`, '  </testcase>');
  return lines.join('\n');
}

function xmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function markdownText(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').trim();
}
