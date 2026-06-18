import assert from 'node:assert/strict';
import test from 'node:test';
import { EndtestClient, FetchLike } from '../src/client';

function queueFetcher(responses: Array<{ body: string; status?: number }>, urls: string[] = []): FetchLike {
  return async (input) => {
    urls.push(String(input));
    const response = responses.shift();
    if (!response) throw new Error('No queued response');
    return new Response(response.body, { status: response.status || 200 });
  };
}

test('starts one execution and injects service connection credentials', async () => {
  const urls: string[] = [];
  const client = new EndtestClient(queueFetcher([{ body: 'ABC123' }], urls));
  const started = await client.startExecutions(
    'https://app.endtest.io/api.php?action=runWeb&suite=123',
    { appId: 'app-id', appCode: 'app-code' },
  );

  assert.deepEqual(started.hashes, ['ABC123']);
  const url = new URL(urls[0]);
  assert.equal(url.searchParams.get('appId'), 'app-id');
  assert.equal(url.searchParams.get('appCode'), 'app-code');
});

test('supports comma-separated execution hashes', async () => {
  const client = new EndtestClient(queueFetcher([{ body: 'ABC123,XYZ789' }]));
  const started = await client.startExecutions(
    'https://app.endtest.io/api.php?action=runWeb&label=Critical&appId=id&appCode=code',
    { appId: '', appCode: '' },
  );
  assert.deepEqual(started.hashes, ['ABC123', 'XYZ789']);
});

test('recognizes pending statuses', async () => {
  const client = new EndtestClient(queueFetcher([{ body: 'Test is still running.' }]));
  const response = await client.getResults({ appId: 'id', appCode: 'code' }, ['ABC123'], 'json-light');
  assert.deepEqual(response, { complete: false, status: 'Test is still running.' });
});

test('parses and aggregates multiple execution results', async () => {
  const body = JSON.stringify([
    { test_suite_name: 'Suite A', configuration: 'Chrome', test_cases: '10', passed: '9', failed: '1', errors: '0' },
    { test_suite_name: 'Suite B', configuration: 'Firefox', test_cases: 5, passed: 5, failed: 0, errors: 0 },
  ]);
  const client = new EndtestClient(queueFetcher([{ body }]));
  const response = await client.getResults({ appId: 'id', appCode: 'code' }, ['ABC123', 'XYZ789'], 'json-light');
  assert.equal(response.complete, true);
  if (!response.complete) return;
  assert.equal(response.result.executionCount, 2);
  assert.equal(response.result.testCases, 15);
  assert.equal(response.result.passed, 14);
  assert.equal(response.result.failed, 1);
  assert.equal(response.result.errors, 0);
  assert.equal(response.result.executions[1].resultsUrl, 'https://app.endtest.io/results?hash=XYZ789');
});

test('rejects a non-Endtest host', async () => {
  const client = new EndtestClient(queueFetcher([]));
  await assert.rejects(
    client.startExecutions('https://example.com/api.php?action=runWeb', { appId: 'id', appCode: 'code' }),
    /app\.endtest\.io host/,
  );
});
