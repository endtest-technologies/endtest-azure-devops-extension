import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CombinedResult } from '../src/models';
import { writeJUnit, writeSummary } from '../src/reporting';

const result: CombinedResult = {
  executionCount: 1,
  hashes: ['ABC123'],
  resultsUrls: ['https://app.endtest.io/results?hash=ABC123'],
  executions: [{
    testSuiteName: 'Checkout & Payment',
    configuration: 'Chrome <latest>',
    testCases: 4,
    passed: 3,
    failed: 1,
    errors: 0,
    startTime: '',
    endTime: '',
    hash: 'ABC123',
    resultsUrl: 'https://app.endtest.io/results?hash=ABC123',
  }],
  testCases: 4,
  passed: 3,
  failed: 1,
  errors: 0,
  multipleExecutions: false,
  testSuiteName: 'Checkout & Payment',
  configuration: 'Chrome <latest>',
  hash: 'ABC123',
  resultsUrl: 'https://app.endtest.io/results?hash=ABC123',
};

test('writes escaped JUnit XML', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'endtest-junit-'));
  const contents = fs.readFileSync(writeJUnit(result, directory), 'utf8');
  assert.match(contents, /Checkout &amp; Payment/);
  assert.match(contents, /Chrome &lt;latest&gt;/);
  assert.match(contents, /<failure/);
});

test('writes a Markdown summary with the Endtest result link', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'endtest-summary-'));
  const contents = fs.readFileSync(writeSummary(result, directory), 'utf8');
  assert.match(contents, /# Endtest Test Results/);
  assert.match(contents, /View results in Endtest/);
});
